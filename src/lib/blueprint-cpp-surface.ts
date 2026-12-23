/**
 * Blueprint → C++ member surface
 *
 * The ONE record of which C++ members a Blueprint becomes: the class name and
 * prefix, every UPROPERTY with its specifiers, every UFUNCTION (with where it
 * came from), the engine-event overrides and the replication block.
 *
 * `blueprint-cpp-codegen.ts` renders the header and source FROM this record and
 * `blueprint-semantic-diff.ts` compares a parsed header AGAINST it, so the two
 * are projections of one model rather than two derivations that can disagree.
 * They used to: codegen emitted `BlueprintReadWrite` on every property while
 * the diff read it as editor exposure, and codegen emitted custom events and
 * OnRep handlers the diff never expected — so the transpiler's own output
 * diffed dirty, and a header MISSING those members diffed clean.
 * Standard: ai-registry game-production/visual-script-to-code-transpilation,
 * "declaration-definition parity" + "structural round-trip diff".
 *
 * Pure (no React/I/O), like `replication-scaffolder.ts`.
 */

import { blueprintTypeToCpp, CONSTRUCTION_SCRIPT, cppMemberName, editSpecifier } from '@/lib/blueprint-parser';
import { hasSpecifier } from '@/lib/cpp-semantic-parser';
import { buildReplicationInfo, onRepHandlerName, replicationSpecifier } from '@/lib/replication-scaffolder';
import type {
  BlueprintAsset,
  BlueprintGraph,
  BlueprintNode,
  BlueprintVariable,
  ReplicationInfo,
} from '@/types/blueprint';

/**
 * The specifiers that put a property in the Details panel. `BlueprintReadWrite`
 * / `BlueprintReadOnly` only expose it to graphs, so they are NOT editor
 * exposure — counting them made every transpiled property read as exposed.
 */
export const EDITOR_EXPOSURE_SPECIFIERS = ['EditAnywhere', 'EditDefaultsOnly', 'EditInstanceOnly'] as const;

export function isEditorExposed(specifiers: string[]): boolean {
  return EDITOR_EXPOSURE_SPECIFIERS.some((s) => hasSpecifier(specifiers, s));
}

/**
 * Engine header for each common Blueprint parent class, keyed by the prefixed
 * UE name. Unprefixed Blueprint spellings (`Character`, `Pawn`) resolve by
 * trying both prefixes.
 */
const PARENT_INCLUDES: Readonly<Record<string, string>> = {
  AActor: 'GameFramework/Actor.h',
  APawn: 'GameFramework/Pawn.h',
  ADefaultPawn: 'GameFramework/DefaultPawn.h',
  ACharacter: 'GameFramework/Character.h',
  AController: 'GameFramework/Controller.h',
  APlayerController: 'GameFramework/PlayerController.h',
  AAIController: 'AIController.h',
  AGameModeBase: 'GameFramework/GameModeBase.h',
  AGameMode: 'GameFramework/GameMode.h',
  AGameStateBase: 'GameFramework/GameStateBase.h',
  AGameState: 'GameFramework/GameState.h',
  APlayerState: 'GameFramework/PlayerState.h',
  AHUD: 'GameFramework/HUD.h',
  AInfo: 'GameFramework/Info.h',
  UObject: 'UObject/Object.h',
  UActorComponent: 'Components/ActorComponent.h',
  USceneComponent: 'Components/SceneComponent.h',
  UPrimitiveComponent: 'Components/PrimitiveComponent.h',
  UStaticMeshComponent: 'Components/StaticMeshComponent.h',
  USkeletalMeshComponent: 'Components/SkeletalMeshComponent.h',
  UGameInstance: 'Engine/GameInstance.h',
  UGameInstanceSubsystem: 'Subsystems/GameInstanceSubsystem.h',
  UWorldSubsystem: 'Subsystems/WorldSubsystem.h',
  UDataAsset: 'Engine/DataAsset.h',
  UPrimaryDataAsset: 'Engine/DataAsset.h',
  USaveGame: 'GameFramework/SaveGame.h',
  UUserWidget: 'Blueprint/UserWidget.h',
  UAnimInstance: 'Animation/AnimInstance.h',
};

/**
 * The C++ name of a parent class. An export may say `Character` or
 * `/Script/Engine.Character`; `: public Character` names no type.
 */
export function cppParentName(parent: string): string {
  const bare = parent.replace(/'$/, '').replace(/^.*[./]/, '') || parent;
  return [bare, `A${bare}`, `U${bare}`].find((n) => Object.hasOwn(PARENT_INCLUDES, n)) ?? bare;
}

/**
 * The header a class deriving from `parentClass` must include, or null when the
 * parent is not a known engine class. Any other `*Component` parent falls back
 * to the ActorComponent header (the surface treats it as a component).
 */
export function parentIncludeFor(parentClass: string, isComponent = false): string | null {
  const hit = PARENT_INCLUDES[parentClass] ?? PARENT_INCLUDES[`A${parentClass}`] ?? PARENT_INCLUDES[`U${parentClass}`];
  if (hit) return hit;
  return isComponent ? 'Components/ActorComponent.h' : null;
}

/**
 * A UE engine event this transpiler knows how to override, resolved to the ONE
 * signature used by both the declaration and the definition.
 *
 * The header used to declare `EndPlay` while the source pass only ever defined
 * `BeginPlay`/`Tick` — a declared-but-undefined override is an unresolved
 * external at link time. Both passes now walk the same resolved list, so a
 * declaration without a definition is structurally impossible.
 */
export interface EventOverride {
  /** C++ member name. `Tick` becomes `TickComponent` on a UActorComponent. */
  name: string;
  /** Parameter list, identical in the declaration and the definition. */
  params: string;
  /** Argument list for the `Super::` call in the definition body. */
  args: string;
}

/**
 * Widgets, game instances and anim instances are no actors: the same event name
 * lands on another function there, and BeginPlay or Tick does not exist at all.
 * Signatures read from the UE 5.8 headers.
 */
const OBJECT_OVERRIDES: Readonly<Record<string, Readonly<Record<string, EventOverride>>>> = {
  UUserWidget: {
    PreConstruct: { name: 'NativePreConstruct', params: '', args: '' },
    Construct: { name: 'NativeConstruct', params: '', args: '' },
    Destruct: { name: 'NativeDestruct', params: '', args: '' },
    Tick: { name: 'NativeTick', params: 'const FGeometry& MyGeometry, float InDeltaTime', args: 'MyGeometry, InDeltaTime' },
  },
  UGameInstance: {
    Init: { name: 'Init', params: '', args: '' },
    Shutdown: { name: 'Shutdown', params: '', args: '' },
  },
  UAnimInstance: {
    BlueprintInitializeAnimation: { name: 'NativeInitializeAnimation', params: '', args: '' },
    BlueprintUpdateAnimation: { name: 'NativeUpdateAnimation', params: 'float DeltaSeconds', args: 'DeltaSeconds' },
    BlueprintBeginPlay: { name: 'NativeBeginPlay', params: '', args: '' },
  },
};

/** `objectParent` is the parent of a class that is neither an actor nor a component. */
export function resolveEventOverride(eventName: string, isComponent = false, objectParent?: string): EventOverride | null {
  if (objectParent !== undefined) return OBJECT_OVERRIDES[objectParent]?.[eventName.replace(/^Receive/, '')] ?? null;
  // UE names the Blueprint-side node `ReceiveBeginPlay`; the C++ override is `BeginPlay`.
  switch (eventName.replace(/^Receive/, '')) {
    case 'BeginPlay':
      return { name: 'BeginPlay', params: '', args: '' };
    case 'Tick':
      return isComponent
        ? {
            name: 'TickComponent',
            params: 'float DeltaTime, ELevelTick TickType, FActorComponentTickFunction* ThisTickFunction',
            args: 'DeltaTime, TickType, ThisTickFunction',
          }
        : { name: 'Tick', params: 'float DeltaTime', args: 'DeltaTime' };
    case 'EndPlay':
      return { name: 'EndPlay', params: 'const EEndPlayReason::Type EndPlayReason', args: 'EndPlayReason' };
    default:
      return null;
  }
}

/** The parameters an event or function entry hands to its body (its value output pins). */
export function bodyParameters(entry: BlueprintNode): { id?: string; name: string; cppType: string }[] {
  return entry.pins
    .filter((p) => p.direction === 'output' && p.type !== 'exec' && p.type !== 'delegate')
    .map((p) => ({ id: p.id, name: cppMemberName(p.name), cppType: blueprintTypeToCpp(p.type) }));
}

/**
 * Every output of a function after the first, which is the return value. C++
 * returns one value, so these are reference parameters. An output that shares
 * its name with an input gets an `Out` prefix.
 */
export function cppFunctionOutputs(entry: BlueprintNode | undefined, result: BlueprintNode): { name: string; cppType: string }[] {
  const inputs = new Set(entry ? bodyParameters(entry).map((p) => p.name) : []);
  return result.pins
    .filter((p) => p.direction === 'input' && p.type !== 'exec' && p.name.toLowerCase() !== 'self')
    .slice(1)
    .map((p) => {
      const name = cppMemberName(p.name);
      return { name: inputs.has(name) ? `Out${name}` : name, cppType: blueprintTypeToCpp(p.type) };
    });
}

/**
 * Derive the C++ parameter list and return type for a Blueprint function from
 * its entry/result nodes. Also returns the entry node, which the source pass
 * needs to generate the function body.
 */
export function deriveFunctionSignature(fn: BlueprintGraph): {
  params: string[];
  returnType: string;
  entryNode: BlueprintNode | undefined;
} {
  const entryNode = fn.nodes.find((n) => n.type.includes('FunctionEntry'));
  const resultNode = fn.nodes.find((n) => n.type.includes('FunctionResult'));

  const params: string[] = [];
  if (entryNode) for (const p of bodyParameters(entryNode)) params.push(`${p.cppType} ${p.name}`);

  let returnType = 'void';
  if (resultNode) {
    const returnPin = resultNode.pins.find((p) => p.direction === 'input' && p.type !== 'exec');
    if (returnPin) returnType = blueprintTypeToCpp(returnPin.type);
    for (const o of cppFunctionOutputs(entryNode, resultNode)) params.push(`${o.cppType}& ${o.name}`);
  }

  return { params, returnType, entryNode };
}

export interface CppSurfaceProperty {
  name: string;
  cppType: string;
  /** UPROPERTY specifiers in emission order. */
  specifiers: string[];
  tooltip?: string;
  defaultValue?: string;
  variable: BlueprintVariable;
}

interface CppSurfaceFunctionBase {
  name: string;
  returnType: string;
  /** Rendered `Type Name` parameters. */
  params: string[];
  /** UFUNCTION specifiers in emission order (may be empty: `UFUNCTION()`). */
  specifiers: string[];
}

/** Every UFUNCTION the Blueprint becomes, tagged with where it came from. */
export type CppSurfaceFunction =
  | (CppSurfaceFunctionBase & { origin: 'bp-function'; graph: BlueprintGraph; entryNode: BlueprintNode | undefined })
  | (CppSurfaceFunctionBase & { origin: 'custom-event'; node: BlueprintNode })
  | (CppSurfaceFunctionBase & { origin: 'onrep-handler'; property: string });

export interface CppSurface {
  cppClassName: string;
  /** Prefix UHT requires for this parent: `U` (UObject-rooted) or `A` (AActor-rooted). */
  prefix: 'A' | 'U';
  isComponent: boolean;
  /** The parent as a C++ type name, prefix included. */
  parentClass: string;
  properties: CppSurfaceProperty[];
  /** Emission order: Blueprint functions, then custom events, then OnRep handlers. */
  functions: CppSurfaceFunction[];
  /** `graph` holds the node; the construction script has a graph of its own. */
  overrides: { override: EventOverride; node: BlueprintNode; graph: BlueprintGraph }[];
  unknownEvents: { name: string; node: BlueprintNode }[];
  /** Events collapsed into an override already taken by an earlier node. */
  duplicateEvents: { name: string; overrideName: string; node: BlueprintNode }[];
  replication: ReplicationInfo;
}

/** The C++ name of a Blueprint function graph (Blueprint allows spaces). */
export function cppFunctionName(fn: BlueprintGraph): string {
  return cppMemberName(fn.name);
}

function isCustomEventNode(n: BlueprintNode): boolean {
  return n.type.includes('CustomEvent') || n.type.includes('K2Node_Event_Custom');
}

export function deriveCppSurface(asset: BlueprintAsset): CppSurface {
  const parentClass = cppParentName(asset.parentClass);
  // UHT derives the required class prefix from the parent: UObject-rooted
  // (components included) take `U`, AActor-rooted take `A`.
  const isComponent = parentClass === 'UActorComponent' || parentClass.includes('Component');
  const prefix = isComponent || /^U[A-Z]/.test(parentClass) ? 'U' : 'A';
  // Strip BP_ prefix for the C++ class name.
  const cppClassName = asset.className.startsWith('BP_')
    ? `${prefix}${asset.className.slice(3)}`
    // A prefix is followed by a capital: `ADoor` has one, `AmmoBox` does not.
    : /^[AU][A-Z]/.test(asset.className)
      ? asset.className
      : `${prefix}${asset.className}`;

  const properties: CppSurfaceProperty[] = asset.variables.map((v) => {
    const specifiers: string[] = [];
    // Narrowed by the export's CPF_DisableEditOn* flags — always emitting
    // EditAnywhere widened every default-only variable to per-instance editing.
    if (v.isExposedToEditor) specifiers.push(editSpecifier(v));
    if (v.isReplicated) specifiers.push(replicationSpecifier({ name: cppMemberName(v.name), repNotify: v.isRepNotify }));
    specifiers.push('BlueprintReadWrite');
    if (v.category) specifiers.push(`Category = "${v.category.replace(/[\\"]/g, '\\$&')}"`);
    return { name: cppMemberName(v.name), cppType: blueprintTypeToCpp(v.type), specifiers, tooltip: v.tooltip, defaultValue: v.defaultValue, variable: v };
  });

  const functions: CppSurfaceFunction[] = [];
  const overrides: CppSurface['overrides'] = [];
  for (const graph of asset.functions) {
    const { params, returnType, entryNode } = deriveFunctionSignature(graph);
    // The engine declares UserConstructionScript itself, so C++ overrides what runs it.
    if (graph.name === CONSTRUCTION_SCRIPT && prefix === 'A' && entryNode) {
      overrides.push({ override: { name: 'OnConstruction', params: 'const FTransform& Transform', args: 'Transform' }, node: entryNode, graph });
      continue;
    }
    functions.push({
      origin: 'bp-function', name: cppFunctionName(graph), returnType, params,
      specifiers: ['BlueprintCallable', `Category = "${asset.className}"`], graph, entryNode,
    });
  }
  for (const node of asset.eventGraph.nodes.filter(isCustomEventNode)) {
    functions.push({
      origin: 'custom-event', name: cppMemberName(node.memberName ?? node.name), returnType: 'void',
      params: bodyParameters(node).map((p) => `${p.cppType} ${p.name}`),
      specifiers: ['BlueprintCallable', 'Category = "Events"'], node,
    });
  }
  const replication = buildReplicationInfo(asset);
  for (const p of replication.properties) {
    if (!p.repNotify) continue;
    functions.push({ origin: 'onrep-handler', name: onRepHandlerName(p.name), returnType: 'void', params: [], specifiers: [], property: p.name });
  }

  // Engine events → overrides, resolved ONCE: a repeated event (e.g. both
  // `BeginPlay` and `ReceiveBeginPlay`) collapses to one override, because
  // declaring it twice is a redefinition error.
  const unknownEvents: CppSurface['unknownEvents'] = [];
  const duplicateEvents: CppSurface['duplicateEvents'] = [];
  const seen = new Set<string>();
  for (const node of asset.eventGraph.nodes) {
    if (!node.type.includes('Event') || node.type.includes('Custom')) continue;
    const name = node.memberName ?? node.name;
    const override = resolveEventOverride(name, isComponent, prefix === 'U' && !isComponent ? parentClass : undefined);
    if (!override) unknownEvents.push({ name, node });
    else if (seen.has(override.name)) duplicateEvents.push({ name, overrideName: override.name, node });
    else {
      seen.add(override.name);
      overrides.push({ override, node, graph: asset.eventGraph });
    }
  }

  return { cppClassName, prefix, isComponent, parentClass, properties, functions, overrides, unknownEvents, duplicateEvents, replication };
}
