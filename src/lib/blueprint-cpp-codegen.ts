/**
 * Blueprint → C++ Codegen
 *
 * Turns a parsed `BlueprintAsset` into UE5 C++ header + source code. This is the
 * pure, side-effect-free core behind the `transpile` action of
 * `/api/blueprint-transpiler`: given a Blueprint graph it derives the class
 * declaration (UPROPERTY/UFUNCTION, event overrides, custom events), the
 * matching source definitions, and a best-effort translation of node graphs into
 * C++ statement bodies.
 *
 * Replication scaffolding (GetLifetimeReplicatedProps, ReplicatedUsing,
 * OnRep handlers) is delegated to `replication-scaffolder.ts`. Keeping this
 * module free of React/I/O so it can be unit-tested directly and reused outside
 * the HTTP route — mirroring how `replication-scaffolder.ts` is kept pure.
 */

import { buildEndpointIndex } from '@/lib/blueprint-parser';
import { bodyParameters, cppFunctionOutputs, deriveCppSurface, parentIncludeFor, type CppSurfaceFunction, type EventOverride } from '@/lib/blueprint-cpp-surface';
import {
  REPLICATION_INCLUDE,
  lifetimeReplicatedPropsDeclaration,
  lifetimeReplicatedPropsDefinition,
  onRepDefinitions,
} from '@/lib/replication-scaffolder';
import type {
  TranspileResult,
  TranspileWarning,
  BlueprintAsset,
  BlueprintGraph,
  BlueprintNode,
  BlueprintPin,
  NodeDisposition,
  NodeLedgerEntry,
} from '@/types/blueprint';

/** A C++ identifier — anything else cannot appear as a name, scope, or macro. */
const CPP_IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * Sanitize a project/module name into a UE C++ module identifier.
 *
 * `projectName` is raw user text (Project Setup allows spaces), and it feeds
 * the `<MODULE>_API` macro. `"My Game"` used to emit `class MY GAME_API AFoo` —
 * a header that no compiler accepts. This is the single source of truth for the
 * identifier; the write modal's default module name uses it too, so the macro
 * and the `Source/<Module>/` directory are derived from the same rule.
 */
export function sanitizeModuleName(name: string): string {
  const cleaned = (name || '').replace(/[^A-Za-z0-9_]/g, '');
  return /^[A-Za-z_]/.test(cleaned) ? cleaned : 'Game';
}

/** The DLL-export macro a module's classes must be declared with. */
export function apiMacroFor(moduleName: string): string {
  return `${sanitizeModuleName(moduleName).toUpperCase()}_API`;
}

/**
 * The member model — class name/prefix, UPROPERTY specifiers, the UFUNCTION set,
 * overrides and replication — lives in `blueprint-cpp-surface.ts`; this module
 * only RENDERS it. The semantic diff compares against the same record, so the
 * transpiler's own output round-trips clean. Re-exported for existing callers.
 */
export { resolveEventOverride, deriveFunctionSignature, parentIncludeFor } from '@/lib/blueprint-cpp-surface';
export type { EventOverride } from '@/lib/blueprint-cpp-surface';

/** Static function libraries of the engine module; each lives in `Kismet/<name>.h` (UE 5.8). */
const FUNCTION_LIBRARIES = [
  'KismetMathLibrary', 'KismetSystemLibrary', 'GameplayStatics', 'KismetStringLibrary', 'KismetTextLibrary',
  'KismetArrayLibrary', 'KismetMaterialLibrary', 'KismetRenderingLibrary', 'KismetInputLibrary', 'KismetGuidLibrary',
] as const;

/** The C++ class of a library named as a path, bare or prefixed; undefined for any other call target. */
function libraryClass(parent: string | undefined): string | undefined {
  const bare = parent?.replace(/^.*[./]/, '').replace(/^U(?=[A-Z])/, '');
  return FUNCTION_LIBRARIES.some((l) => l === bare) ? `U${bare}` : undefined;
}

/** Calls that return at once and let the graph continue later. */
const LATENT_CALLS = new Set([
  'Delay', 'DelayUntilNextTick', 'DelayUntilNextFrame', 'RetriggerableDelay', 'MoveComponentTo',
  'LoadStreamLevel', 'UnloadStreamLevel', 'LoadAsset', 'LoadAssetClass',
]);

export function overrideDeclaration(o: EventOverride): string {
  return `virtual void ${o.name}(${o.params}) override;`;
}

export function overrideDefinitionSignature(cppClassName: string, o: EventOverride): string {
  return `void ${cppClassName}::${o.name}(${o.params})`;
}

/** `UFUNCTION(...)` + declaration, indented for the class body. */
function ufunctionDeclarationLines(fn: CppSurfaceFunction): string[] {
  return [`\tUFUNCTION(${fn.specifiers.join(', ')})`, `\t${fn.returnType} ${fn.name}(${fn.params.join(', ')});`];
}

function ufunctionDefinitionSignature(cppClassName: string, fn: CppSurfaceFunction): string {
  return `${fn.returnType} ${cppClassName}::${fn.name}(${fn.params.join(', ')})`;
}

export function generateCppFromBlueprint(
  asset: BlueprintAsset,
  projectName: string,
  moduleName?: string,
): TranspileResult {
  const warnings: TranspileWarning[] = [];
  const requestedModule = moduleName ?? projectName;
  const mod = sanitizeModuleName(requestedModule);
  const apiMacro = apiMacroFor(requestedModule);
  if (mod !== requestedModule) {
    warnings.push({
      message: `Module name "${requestedModule}" is not a C++ identifier — the API macro was emitted as ${apiMacro}. `
        + `That macro only exists if the module is named "${mod}"; set the module explicitly when writing to the project.`,
      severity: 'warning',
    });
  }

  // One member model: everything declared below is rendered from it, and the
  // semantic diff expects exactly this set. Replication scaffolding (the
  // GetLifetimeReplicatedProps body, ReplicatedUsing, OnRep handlers) rides on
  // `surface.replication` from `replication-scaffolder.ts`.
  const surface = deriveCppSurface(asset);
  const { cppClassName, prefix, isComponent, parentClass, replication, overrides, unknownEvents } = surface;
  const repProps = replication.properties;
  const bpFunctions = surface.functions.filter((f) => f.origin === 'bp-function');
  const customEvents = surface.functions.filter((f) => f.origin === 'custom-event');
  const onRepHandlers = surface.functions.filter((f) => f.origin === 'onrep-handler');

  // Two Blueprint names can become one identifier once spaces are removed.
  for (const kind of [surface.properties, surface.functions]) {
    const taken = new Set<string>();
    for (const m of kind) {
      if (taken.has(m.name)) {
        warnings.push({ message: `Two members become "${m.name}" in C++. Rename one in the Blueprint, or the class does not compile.`, severity: 'error' });
      }
      taken.add(m.name);
    }
  }

  // An explicitly-prefixed source name we must not rewrite can still disagree
  // with the parent — say so rather than emitting a header UHT will reject.
  if (cppClassName[0] !== prefix) {
    warnings.push({
      message: `Class "${cppClassName}" carries a "${cppClassName[0]}" prefix but parent "${parentClass}" requires "${prefix}" — `
        + 'UHT rejects a mismatched class prefix. Rename the Blueprint or change its parent.',
      severity: 'error',
    });
  }
  for (const m of asset.macros ?? []) {
    warnings.push({
      message: `Macro "${m.name}" (${m.nodeCount} node${m.nodeCount === 1 ? '' : 's'}) was not translated. Write it as a function by hand.`,
      severity: 'warning',
    });
  }
  // Every node gets a disposition: the walker records what it reached, events
  // the surface could not place are refused here, the rest end up `unreached`.
  const ledger: NodeLedger = new Map();
  for (const dup of surface.duplicateEvents) {
    const reason = `duplicate event "${dup.name}" — ${dup.overrideName} is already overridden; this node's logic was not emitted`;
    recordDisposition(ledger, dup.node.id, 'refused', reason);
    warnings.push({
      nodeId: dup.node.id,
      message: `Duplicate event "${dup.name}" — ${dup.overrideName} is already overridden; this node's logic was not emitted.`,
      severity: 'warning',
    });
  }

  const includes = new Set<string>(['CoreMinimal.h']);

  // Determine parent include — a class cannot derive from an incomplete type,
  // so an unknown parent is reported rather than silently left out.
  const parentInclude = parentIncludeFor(parentClass, isComponent);
  if (parentInclude) {
    includes.add(parentInclude);
  } else if (/^[AU][A-Z]\w*$/.test(parentClass)) {
    // A project class. Unreal names its header after the class without the prefix;
    // with no include at all the generated class certainly does not compile.
    const guess = `${parentClass.slice(1)}.h`;
    includes.add(guess);
    warnings.push({
      message: `"${parentClass}" is not an engine class known here, so its header was taken to be "${guess}". Correct the #include if the file has another name or folder.`,
      severity: 'warning',
    });
  } else {
    warnings.push({
      message: `No known header for parent class "${parentClass}" — add its #include to the generated header `
        + 'before compiling, or the class derives from an undeclared type.',
      severity: 'warning',
    });
  }

  // `<Class>.generated.h` MUST be the final include — UHT errors on anything
  // after it, a rule this repo already prints a fix for in error-fingerprint.ts.
  // It is appended here (not seeded into the Set) so no later `includes.add`
  // can slip in behind it, and the reported `includes` list mirrors emission
  // order so a consumer rebuilding the header cannot reintroduce the defect.
  const emittedIncludes = [...includes, `${cppClassName}.generated.h`];

  // ── Header generation ──

  const headerLines: string[] = [];
  headerLines.push('#pragma once');
  headerLines.push('');
  for (const inc of emittedIncludes) {
    headerLines.push(`#include "${inc}"`);
  }
  headerLines.push('');
  // A pointer or TSubclassOf member needs its class declared, not included.
  const named = [...surface.properties.map((p) => p.cppType), ...surface.functions.flatMap((f) => [f.returnType, ...f.params])].join('\n');
  const declared = [...new Set([...named.matchAll(/\b([AU][A-Z]\w*)(?=\s*[*>])/g)].map((m) => m[1]))]
    .filter((n) => n !== 'UObject' && n !== 'UClass' && n !== parentClass && n !== cppClassName);
  if (declared.length > 0) headerLines.push(...declared.sort().map((n) => `class ${n};`), '');
  headerLines.push(`UCLASS()`);
  headerLines.push(`class ${apiMacro} ${cppClassName} : public ${parentClass}`);
  headerLines.push('{');
  headerLines.push('\tGENERATED_BODY()');
  headerLines.push('');
  headerLines.push('public:');
  // Only an actor or a component has a tick flag to set. A widget has no default
  // constructor to call, so the other classes get none of their own.
  const hasTickField = isComponent || prefix === 'A';
  if (hasTickField) headerLines.push(`\t${cppClassName}();`);
  headerLines.push('');

  // Variables → UPROPERTY
  if (surface.properties.length > 0) {
    headerLines.push('\t// ── Properties ──');
    headerLines.push('');
    for (const p of surface.properties) {
      if (p.tooltip) {
        headerLines.push(`\t/** ${p.tooltip.replace(/\*\//g, '* /')} */`);
      }
      // The same typed-literal rule as pin defaults: the raw export string used
      // to be pasted after `=`, so `FString Greeting = Hello;` and
      // `FVector Spawn = (X=1,Y=2,Z=3);` reached a header no compiler accepts.
      const init = p.defaultValue ? renderPropertyDefault(p.name, p.variable.type, p.defaultValue) : null;
      if (init && !init.ok) {
        warnings.push({
          message: `Default of "${p.name}" was not emitted — ${init.reason}; set it in the constructor or the Blueprint defaults.`,
          severity: 'warning',
        });
      }
      headerLines.push(`\tUPROPERTY(${p.specifiers.join(', ')})`);
      headerLines.push(`\t${p.cppType} ${p.name}${init?.ok ? ` = ${init.code}` : ''};`);
      headerLines.push('');
    }
  }

  // Functions → UFUNCTION
  for (const fn of bpFunctions) {
    headerLines.push(...ufunctionDeclarationLines(fn));
    headerLines.push('');
  }

  // Event graph events → overrides. The surface resolved them ONCE; the header
  // declares and the source defines from that same list, so every declaration
  // is guaranteed a matching definition.
  if (overrides.length > 0 || unknownEvents.length > 0) {
    headerLines.push('protected:');
    headerLines.push('\t// ── Event Overrides ──');
    headerLines.push('');
    for (const { override } of overrides) {
      headerLines.push(`\t${overrideDeclaration(override)}`);
    }
    for (const unknown of unknownEvents) {
      headerLines.push(`\t// TODO: Override for ${unknown.name}`);
      recordDisposition(ledger, unknown.node.id, 'refused',
        `unknown event "${unknown.name}" — no C++ override is known for it, so its exec chain was not walked`);
      warnings.push({ nodeId: unknown.node.id, message: `Unknown event: ${unknown.name}`, severity: 'warning' });
    }
    headerLines.push('');
  }

  // Custom events → UFUNCTION
  if (customEvents.length > 0) {
    headerLines.push('public:');
    headerLines.push('\t// ── Custom Events ──');
    headerLines.push('');
    for (const fn of customEvents) {
      headerLines.push(...ufunctionDeclarationLines(fn));
      headerLines.push('');
    }
  }

  // ── Networking / replication ──
  if (replication.hasReplication) {
    headerLines.push('public:');
    headerLines.push('\t// ── Networking ──');
    headerLines.push(`\t${lifetimeReplicatedPropsDeclaration()}`);
    headerLines.push('');

    if (onRepHandlers.length > 0) {
      headerLines.push('protected:');
      headerLines.push('\t// ── RepNotify Handlers ──');
      for (const fn of onRepHandlers) {
        headerLines.push(...ufunctionDeclarationLines(fn));
      }
      headerLines.push('');
    }
  }

  headerLines.push('};');

  // ── Source generation ──

  const sourceLines: string[] = [];
  sourceLines.push(`#include "${cppClassName}.h"`);
  // DOREPLIFETIME macros live in Net/UnrealNetwork.h — mandatory for replicated classes.
  if (replication.hasReplication) sourceLines.push(`#include "${REPLICATION_INCLUDE}"`);
  sourceLines.push('');
  if (hasTickField) {
    sourceLines.push(`${cppClassName}::${cppClassName}()`);
    sourceLines.push('{');
    // A UActorComponent has no PrimaryActorTick — its tick function is
    // PrimaryComponentTick, and naming the wrong one is a compile error.
    const tickField = isComponent ? 'PrimaryComponentTick' : 'PrimaryActorTick';
    const ticks = overrides.some((o) => o.override.name === 'Tick' || o.override.name === 'TickComponent');
    sourceLines.push(`\t${tickField}.bCanEverTick = ${ticks ? 'true' : 'false'};`);
    sourceLines.push('}');
    sourceLines.push('');
  }

  // Event implementations — one per DECLARED override, from the same resolved
  // list the header used, so nothing can be declared without being defined.
  for (const { override, node: ev, graph } of overrides) {
    sourceLines.push(overrideDefinitionSignature(cppClassName, override));
    sourceLines.push('{');
    sourceLines.push(`\tSuper::${override.name}(${override.args});`);
    sourceLines.push('');
    sourceLines.push(generateNodeLogic(graph, ev, cppClassName, warnings, ledger, override.args.split(', ').filter(Boolean)));
    sourceLines.push('}');
    sourceLines.push('');
  }

  // Function implementations
  for (const fn of bpFunctions) {
    const { returnType, entryNode } = fn;
    sourceLines.push(ufunctionDefinitionSignature(cppClassName, fn));
    sourceLines.push('{');
    let bodyLogic: string | undefined;
    if (entryNode) {
      bodyLogic = generateNodeLogic(fn.graph, entryNode, cppClassName, warnings, ledger);
      sourceLines.push(bodyLogic);
    } else {
      sourceLines.push('\t// TODO: Implement function logic');
    }
    // A top-level `return <expr>;` from the Result node already ends the body.
    const returnsFromGraph = bodyLogic !== undefined && /^\treturn .*;$/m.test(bodyLogic);
    if (returnType !== 'void' && !returnsFromGraph) {
      sourceLines.push(`\treturn ${returnType === 'bool' ? 'false' : returnType.includes('*') ? 'nullptr' : `${returnType}()`};`);
    }
    sourceLines.push('}');
    sourceLines.push('');
  }

  // Custom event implementations
  for (const fn of customEvents) {
    sourceLines.push(ufunctionDefinitionSignature(cppClassName, fn));
    sourceLines.push('{');
    sourceLines.push(generateNodeLogic(asset.eventGraph, fn.node, cppClassName, warnings, ledger));
    sourceLines.push('}');
    sourceLines.push('');
  }

  // Replication: GetLifetimeReplicatedProps + OnRep handler bodies.
  if (replication.hasReplication) {
    sourceLines.push(lifetimeReplicatedPropsDefinition(cppClassName, repProps));
    sourceLines.push('');
    for (const def of onRepDefinitions(cppClassName, repProps)) {
      sourceLines.push(def);
      sourceLines.push('');
    }
  }

  // The walker names a library class where it calls one; its header goes under our own.
  const body = sourceLines.join('\n');
  const libraries = FUNCTION_LIBRARIES.filter((l) => body.includes(`U${l}::`)).map((l) => `#include "Kismet/${l}.h"`);
  sourceLines.splice(1, 0, ...libraries);

  return {
    headerCode: headerLines.join('\n'),
    sourceCode: sourceLines.join('\n'),
    className: cppClassName,
    parentClass,
    includes: emittedIncludes,
    warnings,
    nodeCount: asset.eventGraph.nodes.length + asset.functions.reduce((s, f) => s + f.nodes.length, 0),
    functionCount: bpFunctions.length + customEvents.length,
    replication,
    nodeLedger: finishNodeLedger([asset.eventGraph, ...asset.functions], ledger),
  };
}

// ─── Node Ledger ─────────────────────────────────────────────────────────────

/** The walker's per-node record, keyed by node id (published as `nodeLedger`). */
export type NodeLedger = Map<string, { disposition: NodeDisposition; reason?: string }>;

/** A node reached twice keeps its most telling disposition; refusal always shows. */
const DISPOSITION_RANK: Record<NodeDisposition, number> = {
  unreached: 0, structural: 1, consumed: 2, emitted: 3, refused: 4,
};

function recordDisposition(ledger: NodeLedger | undefined, id: string, disposition: NodeDisposition, reason?: string) {
  if (!ledger) return;
  const prev = ledger.get(id);
  if (prev && DISPOSITION_RANK[prev.disposition] >= DISPOSITION_RANK[disposition]) return;
  ledger.set(id, reason === undefined ? { disposition } : { disposition, reason });
}

const DISPOSITION_PHRASE: Record<NodeDisposition, string> = {
  emitted: 'was translated', consumed: 'was translated', structural: 'is a member entry',
  refused: 'was refused', unreached: 'was never reached',
};

/**
 * Publish the ledger in graph order, marking every node the walker never
 * visited `unreached` — with the node that stands in front of it, so "never
 * reached" names the refused Branch or unknown event it hides behind.
 */
function finishNodeLedger(graphs: BlueprintGraph[], ledger: NodeLedger): NodeLedgerEntry[] {
  const out: NodeLedgerEntry[] = [];
  for (const graph of graphs) {
    const index = buildEndpointIndex(graph.nodes);
    const execFrom = new Map<string, BlueprintNode>();
    const valueTo = new Map<string, BlueprintNode>();
    for (const n of graph.nodes) {
      for (const p of n.pins) {
        if (p.direction !== 'output') continue;
        for (const endpoint of p.linkedTo ?? []) {
          const target = index.get(endpoint);
          if (!target || target.id === n.id) continue;
          if (p.type === 'exec') {
            if (!execFrom.has(target.id)) execFrom.set(target.id, n);
          } else if (!valueTo.has(n.id)) {
            valueTo.set(n.id, target);
          }
        }
      }
    }
    const phrase = (n: BlueprintNode) =>
      `[${n.type}] ${n.name}, which ${DISPOSITION_PHRASE[ledger.get(n.id)?.disposition ?? 'unreached']}`;
    for (const n of graph.nodes) {
      const rec = ledger.get(n.id);
      const base = { nodeId: n.id, nodeType: n.type, name: n.name, graph: graph.name };
      const withMember = n.memberName ? { ...base, memberName: n.memberName } : base;
      if (rec) {
        out.push(rec.reason === undefined ? { ...withMember, disposition: rec.disposition } : { ...withMember, ...rec });
        continue;
      }
      const pred = execFrom.get(n.id);
      const feeds = valueTo.get(n.id);
      const reason = pred
        ? `never reached — its exec path comes from ${phrase(pred)}`
        : feeds
          ? `never evaluated — a pure value feeding ${phrase(feeds)}`
          : 'never reached — not connected to any event or function entry';
      out.push({ ...withMember, disposition: 'unreached', reason });
    }
  }
  return out;
}

// ─── Node Logic Generator ───────────────────────────────────────────────────

/**
 * A pin's value rendered as C++, or the reason it could not be.
 *
 * The walker used to fall back to the PIN NAME when a pin had no literal, which
 * produced identifiers that exist nowhere. Every value now goes through this
 * type, and a `false` result routes the whole node into the honest `// TODO` +
 * warning path instead of guessing.
 */
export type PinExpression =
  | { ok: true; code: string; /** The VariableGet node read, when the value came over a link. */ source?: BlueprintNode }
  | { ok: false; reason: string };

/** Matches a C++ numeric literal (including the UE `f` suffix). */
const NUMERIC_LITERAL = /^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?[fF]?$/;

const STRING_PIN_TYPES = new Set(['string', 'text', 'name']);
const NUMERIC_PIN_TYPES = new Set(['int', 'int64', 'byte', 'float', 'double', 'real']);

function cppStringLiteral(raw: string): string {
  const escaped = raw
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
  return `TEXT("${escaped}")`;
}

/**
 * Render a pin's own default value as a C++ literal of that pin's type.
 *
 * A pin that is CONNECTED is refused outright: its default is the (unused)
 * fallback UE keeps around, so emitting it would state a value the graph does
 * not use. A default that is not a literal of the declared type — an identifier
 * on a bool pin, an expression on a float pin, a `(X=,Y=,Z=)` struct blob — is
 * refused too. String/text/name are the only types where any content is valid,
 * and they are always quoted; they used to be emitted bare, which is how the
 * sample produced `PrintString(Player Spawned!);`.
 */
export function renderPinLiteral(pin: BlueprintPin): PinExpression {
  if (pin.linkedTo && pin.linkedTo.length > 0) {
    return { ok: false, reason: `pin "${pin.name}" is connected — its value comes from another node` };
  }
  const raw = pin.defaultValue;
  if (raw === undefined || raw === '') {
    return { ok: false, reason: `pin "${pin.name}" has no literal value` };
  }
  const type = pin.type.toLowerCase();
  // FText has no constructor from a TCHAR literal; a bare TEXT("...") passed to
  // an FText parameter does not compile.
  if (type === 'text') return { ok: true, code: `FText::FromString(${cppStringLiteral(raw)})` };
  if (STRING_PIN_TYPES.has(type)) return { ok: true, code: cppStringLiteral(raw) };
  if (type === 'bool') {
    const v = raw.trim().toLowerCase();
    if (v === 'true' || v === 'false') return { ok: true, code: v };
    return { ok: false, reason: `pin "${pin.name}" default "${raw}" is not a bool literal` };
  }
  if (NUMERIC_PIN_TYPES.has(type)) {
    const v = raw.trim();
    // `5f` is no C++ literal; the suffix needs a decimal point or an exponent.
    if (NUMERIC_LITERAL.test(v)) return { ok: true, code: v.replace(/^([+-]?\d+)[fF]$/, '$1.f') };
    return { ok: false, reason: `pin "${pin.name}" default "${raw}" is not a numeric literal` };
  }
  return {
    ok: false,
    reason: `pin "${pin.name}" default "${raw}" is a Blueprint ${pin.type} literal with no C++ equivalent`,
  };
}

/**
 * A UPROPERTY default rendered as a C++ initializer of the property's type, via
 * the pin-literal rule. FText has no conversion from `TEXT()`, so a text
 * default is refused rather than emitted as an initializer that cannot compile.
 */
export function renderPropertyDefault(name: string, type: string, raw: string): PinExpression {
  if (type.toLowerCase() === 'text') {
    return { ok: false, reason: `"${raw}" is a text default — FText cannot be initialised from a string literal` };
  }
  return renderPinLiteral({ name, type, direction: 'input', defaultValue: raw });
}

/** The event or function whose body is being written. Only ITS parameters are in scope. */
interface BodyScope {
  entry: BlueprintNode;
  params: { id?: string; name: string }[];
}

/**
 * Resolve what an input pin evaluates to: its own literal, or — when it is fed
 * by a variable read — the NAME OF THAT VARIABLE, which is real graph data and
 * not a guess. Anything else (a math node, a function result, a cast) is
 * refused with the reason, naming the node that actually drives the pin.
 */
function resolveInputExpression(
  pin: BlueprintPin,
  endpointIndex: Map<string, BlueprintNode>,
  scope: BodyScope,
): PinExpression {
  const links = pin.linkedTo ?? [];
  if (links.length === 0) return renderPinLiteral(pin);

  for (const id of links) {
    const src = endpointIndex.get(id);
    if (src && src === scope.entry) {
      const { params } = scope;
      const hit = params.find((p) => p.id === id) ?? (id === src.id && params.length === 1 ? params[0] : undefined);
      if (hit) return { ok: true, code: hit.name };
    }
    if (src?.type === 'K2Node_Self') return { ok: true, code: 'this', source: src };
    const member = src?.type.includes('VariableGet') ? memberIdentifier(src.memberName) : null;
    if (src && member) {
      // A read with a wired target is another object's member, not ours.
      if (targetPin(src)?.linkedTo?.length) {
        return { ok: false, reason: `pin "${pin.name}" reads "${member}" from another object` };
      }
      return { ok: true, code: member, source: src };
    }
  }
  const driver = endpointIndex.get(links[0]);
  return {
    ok: false,
    reason: driver
      ? `pin "${pin.name}" is driven by [${driver.type}] ${driver.name} — the expression is not derivable`
      : `pin "${pin.name}" is connected to an unresolved endpoint`,
  };
}

/**
 * A referenced member's C++ name. Spaces go, as in its declaration; any other
 * character that cannot stand in an identifier returns null and is refused.
 */
function memberIdentifier(name: string | undefined): string | null {
  const compact = (name ?? '').replace(/\s+/g, '');
  return CPP_IDENTIFIER.test(compact) ? compact : null;
}

/** The `self` input: the object a call, Get or Set acts on. Unwired means this object. */
function targetPin(node: BlueprintNode): BlueprintPin | undefined {
  return node.pins.find((p) => p.direction === 'input' && p.name.toLowerCase() === 'self');
}

/**
 * The object a node acts on as a C++ prefix (`Mesh->`), or '' for this object.
 * A wired target used to be ignored, so `Mesh.SetVisibility` became a call on
 * this. A null target is skipped by Blueprint and crashes in C++, hence `guard`.
 */
function resolveTarget(node: BlueprintNode, endpointIndex: Map<string, BlueprintNode>, scope: BodyScope):
  | { ok: true; guard: string; prefix: string; read?: PinExpression }
  | { ok: false; reason: string } {
  const pin = targetPin(node);
  const links = pin?.linkedTo ?? [];
  if (!pin || links.length === 0) return { ok: true, guard: '', prefix: '' };
  if (links.length > 1) return { ok: false, reason: `its target is ${links.length} objects at once` };
  const read = resolveInputExpression(pin, endpointIndex, scope);
  if (!read.ok) return { ok: false, reason: `target not derivable: ${read.reason}` };
  if (read.code === 'this') return { ok: true, guard: '', prefix: '', read };
  return { ok: true, guard: `if (${read.code}) `, prefix: `${read.code}->`, read };
}

/** Input pins that carry a value (exec and the `self` target excluded, see `resolveTarget`). */
function valueInputPins(node: BlueprintNode): BlueprintPin[] {
  return node.pins.filter(
    (p) => p.direction === 'input' && p.type !== 'exec' && p.name.toLowerCase() !== 'self',
  );
}

export interface TranspileFidelity {
  /** Nodes that were meant to become code (structural event/entry nodes excluded). */
  total: number;
  /** Emitted as a statement, or read by one (a consumed VariableGet). */
  translated: number;
  refused: number;
  unreached: number;
  /** refused + unreached — the residue still to port by hand. */
  todo: number;
  /** True when counted from the walker's node ledger; false for the warning fallback. */
  perNode: boolean;
  label: string;
}

/**
 * How much of the graph actually became code — counted from the per-node
 * ledger the walker writes. A node that raised no warning is NOT translated
 * unless it was emitted or consumed: a refused Branch's subtree, the chain
 * behind an unknown event, orphans and unread pure nodes are `unreached`
 * (not measured), and event/entry nodes are structural and left out of the
 * denominator.
 *
 * A payload with no ledger (an older result) falls back to the warning-derived
 * count, the only thing it can state.
 */
export function describeTranspileFidelity(
  result: Pick<TranspileResult, 'warnings' | 'nodeCount' | 'nodeLedger'>,
): TranspileFidelity {
  if (!result.nodeLedger) {
    const flagged = new Set(
      result.warnings.filter((w) => w.nodeId !== undefined).map((w) => w.nodeId),
    );
    const total = result.nodeCount;
    const todo = Math.min(flagged.size, total);
    const translated = total - todo;
    return {
      total, translated, refused: todo, unreached: 0, todo, perNode: false,
      label: todo > 0
        ? `${translated} of ${total} nodes translated · ${todo} left as TODO`
        : `${translated} of ${total} nodes translated`,
    };
  }
  let translated = 0;
  let refused = 0;
  let unreached = 0;
  for (const e of result.nodeLedger) {
    if (e.disposition === 'emitted' || e.disposition === 'consumed') translated++;
    else if (e.disposition === 'refused') refused++;
    else if (e.disposition === 'unreached') unreached++;
  }
  const total = translated + refused + unreached;
  const parts = [`${translated} of ${total} nodes translated`];
  if (refused > 0) parts.push(`${refused} refused`);
  if (unreached > 0) parts.push(`${unreached} never reached`);
  return { total, translated, refused, unreached, todo: refused + unreached, perNode: true, label: parts.join(' · ') };
}

/**
 * Walk a Blueprint exec chain from `startNode` and emit a best-effort C++
 * statement body. Unrecognised node types — and any node whose operands cannot
 * be derived from the graph — become `// TODO` comments plus an info-level
 * warning so nothing is silently dropped OR silently invented.
 *
 * When a `ledger` is passed, every node the walk reaches is recorded in it
 * (`emitted` / `consumed` / `structural` / `refused` + reason); every stub
 * carries `(node <id>)` so a surface can jump from the residue to its line.
 */
export function generateNodeLogic(
  graph: { nodes: BlueprintNode[] },
  startNode: BlueprintNode,
  _className: string,
  warnings: TranspileWarning[],
  ledger?: NodeLedger,
  /** C++ parameter names by position, when they differ from the pins (`DeltaSeconds` is `DeltaTime` in Tick). */
  paramNames?: string[],
): string {
  const scope: BodyScope = {
    entry: startNode,
    params: bodyParameters(startNode)
      .slice(0, paramNames?.length)
      .map((p, i) => ({ id: p.id, name: paramNames?.[i] ?? p.name })),
  };
  const lines: string[] = [];
  // Cycle guard, scoped to the CURRENT exec path. It used to be one set for the
  // whole walk, so a node reached by both arms of a Branch (the "do A or B,
  // then C" shape) was emitted under Then and silently skipped under Else —
  // the C++ never ran C on the false path. A converged tail is now emitted on
  // every path that reaches it; only a node already on this path (a loop) stops.
  const onPath = new Set<string>();
  // Re-emitting a shared tail must not double its warnings (one per node).
  const warned = new Set<string>();
  // Inlining converged tails can grow with nested diamonds; past this budget the
  // walker refuses instead of emitting an unbounded body.
  const stepBudget = Math.max(256, graph.nodes.length * 16);
  let steps = 0;

  function warn(w: TranspileWarning, key = w.nodeId) {
    if (key !== undefined) {
      if (warned.has(key)) return;
      warned.add(key);
    }
    warnings.push(w);
  }

  // Resolve every exec-edge endpoint (pin id *or* node id) to its owning node
  // in O(1). `linkedTo` holds pin ids in UE5 commandlet exports and node ids in
  // the bundled samples; the index registers both, so traversal is correct for
  // either and O(N+E) overall instead of the old per-edge O(N·pins) scan.
  const endpointIndex = buildEndpointIndex(graph.nodes);

  /**
   * The one honest exit for anything the walker cannot translate: a `// TODO`
   * naming the node AND the reason, plus an info warning carrying the node id
   * (which is what the fidelity readout counts).
   */
  function untranslated(node: BlueprintNode, indent: string, reason: string) {
    const member = node.memberName ? ` — ${node.memberName}` : '';
    stub(node, indent, `[${node.type}] ${node.name}${member}`, reason);
    recordDisposition(ledger, node.id, 'refused', reason);
    warn({
      nodeId: node.id,
      message: `Node "${node.name}" (${node.type}) needs manual translation: ${reason}`,
      severity: 'info',
    });
  }

  /**
   * One `// TODO` line stamped with the node id. Newlines are folded: a node
   * name or pin default spanning lines would put the rest outside the comment.
   */
  function stub(node: BlueprintNode, indent: string, head: string, detail?: string) {
    const text = `// TODO: ${head} (node ${node.id})${detail ? ` — ${detail}` : ''}`;
    lines.push(`${indent}${text.replace(/[\r\n]+/g, ' ')}`);
  }

  /** A statement was written for `node`; any VariableGet it reads was consumed. */
  function emitted(node: BlueprintNode, reads: PinExpression[]) {
    recordDisposition(ledger, node.id, 'emitted');
    for (const r of reads) if (r.ok && r.source) recordDisposition(ledger, r.source.id, 'consumed');
  }

  /**
   * Walk everything an exec output leads to. A wire whose other end is not in
   * the export is named: skipping it silently would end the body early and
   * read as a complete translation.
   */
  function follow(from: BlueprintNode, endpoints: string[] | undefined, indent: string) {
    for (const id of endpoints ?? []) {
      const next = endpointIndex.get(id);
      if (next) {
        walk(next, indent);
        continue;
      }
      const lost = `its exec wire leads to "${id}", which is not in this export`;
      stub(from, indent, `after [${from.type}] ${from.name}`, lost);
      warn({ nodeId: from.id, message: `After "${from.name}": ${lost}`, severity: 'warning' }, `${from.id}->${id}`);
    }
  }

  function walk(node: BlueprintNode, indent: string) {
    if (onPath.has(node.id)) {
      const loop = 'the graph loops back to this node; write the loop by hand';
      stub(node, indent, `[${node.type}] ${node.name}`, loop);
      warn({ nodeId: node.id, message: `"${node.name}" (${node.type}): ${loop}`, severity: 'warning' }, `loop:${node.id}`);
      return;
    }
    if (++steps > stepBudget) {
      untranslated(node, indent, `exec paths converge too often to inline (over ${stepBudget} steps) — translate this tail by hand`);
      return;
    }
    onPath.add(node.id);
    try {
      walkNode(node, indent);
    } finally {
      onPath.delete(node.id);
    }
  }

  function walkNode(node: BlueprintNode, indent: string) {

    const execOuts = node.pins.filter((p) => p.direction === 'output' && p.type === 'exec');

    // A Sequence is the one splitter with an exact C++ meaning: each output in order.
    if (node.type.includes('ExecutionSequence')) {
      emitted(node, []);
      for (const out of execOuts) follow(node, out.linkedTo, indent);
      return;
    }
    // Any other splitter without its own rule (cast, switch, loop macro) decides
    // which path runs. Following the first one would emit it unconditionally.
    if (execOuts.length > 1 && !node.type.includes('IfThenElse')) {
      const names = execOuts.map((p) => `"${p.name}"`).join(', ');
      untranslated(node, indent, `it chooses between ${names} and no rule says which runs, so none of those paths was emitted`);
      return;
    }

    // Generate code based on node type.
    //
    // PrintString is matched FIRST. A real UE export spells it as a
    // `K2Node_CallFunction` with `MemberName: PrintString`, so it used to be
    // swallowed by the generic call branch and emitted as a bare
    // `PrintString(...)` — a function that does not exist unqualified. The old
    // dedicated branch below was unreachable for every real export.
    if (node.type.includes('PrintString') || node.memberName === 'PrintString') {
      const textPin = node.pins.find(
        (p) => p.direction === 'input' && ['instring', 'string', 'text'].includes(p.name.toLowerCase()),
      );
      const literal = textPin
        // UE_LOG takes a raw TEXT() format string, so an FText-typed pin is
        // read as the string it holds (an FText argument would not compile).
        ? renderPinLiteral({ ...textPin, type: textPin.type.toLowerCase() === 'text' ? 'string' : textPin.type })
        : { ok: false as const, reason: 'no string input pin' };
      if (literal.ok && literal.code.startsWith('TEXT(')) {
        lines.push(`${indent}UE_LOG(LogTemp, Log, ${literal.code});`);
        emitted(node, []);
      } else {
        // The old fallback printed `TEXT("%s")` with no argument — a format
        // string promising a value it never passes.
        untranslated(node, indent, literal.ok ? 'printed value is not a string literal' : literal.reason);
      }
    } else if (node.type.includes('CallFunction') && node.memberName) {
      // `memberParent` is a UE object path (`/Script/Engine.KismetSystemLibrary`),
      // not a C++ scope — it used to be emitted verbatim in front of `::`.
      // A wired target needs no scope: the call goes through the object.
      const target = resolveTarget(node, endpointIndex, scope);
      const fnName = memberIdentifier(node.memberName);
      const parent = target.ok && target.prefix ? undefined : libraryClass(node.memberParent) ?? node.memberParent;
      if (LATENT_CALLS.has(node.memberName) || node.pins.some((p) => p.name === 'LatentInfo')) {
        // C++ would run the rest of the chain in the same frame.
        untranslated(node, indent, 'the graph continues after it finishes; move what follows into a function and start it with a timer or a callback');
        return;
      }
      if (!target.ok) {
        untranslated(node, indent, target.reason);
      } else if (parent !== undefined && !CPP_IDENTIFIER.test(parent)) {
        untranslated(node, indent, `call target "${parent}" is a Blueprint object path, not a C++ scope`);
      } else if (!fnName) {
        untranslated(node, indent, `function name "${node.memberName}" is not a C++ identifier`);
      } else {
        const exprs = valueInputPins(node).map((p): PinExpression =>
          // Unreal hides this pin and passes the calling object.
          p.name === 'WorldContextObject' && !p.linkedTo?.length ? { ok: true, code: 'this' } : resolveInputExpression(p, endpointIndex, scope));
        const unresolved = exprs.find((e) => !e.ok);
        if (unresolved && !unresolved.ok) {
          // Emitting the call with a hole (or with the pin's own name in the
          // hole) would look translated and compile to nothing meaningful.
          untranslated(node, indent, `argument not derivable — ${unresolved.reason}`);
        } else {
          const args = exprs.map((e) => (e.ok ? e.code : '')).join(', ');
          lines.push(`${indent}${target.guard}${parent ? `${parent}::` : target.prefix}${fnName}(${args});`);
          emitted(node, target.read ? [...exprs, target.read] : exprs);
        }
      }
    } else if (node.type.includes('IfThenElse')) {
      const condPin = node.pins.find((p) => p.direction === 'input' && p.name === 'Condition');
      const cond = condPin
        ? resolveInputExpression(condPin, endpointIndex, scope)
        : { ok: false as const, reason: 'no Condition pin' };
      if (!cond.ok) {
        // Neither branch is emitted. An invented condition (the old
        // `bCondition`) makes one path run unconditionally — a wrong answer
        // dressed as a translation, which is worse than an unwritten one.
        untranslated(node, indent, `branch not emitted — ${cond.reason}; both exec paths need manual translation`);
        return;
      }
      const condExpr = cond.code;
      // Unreal exports these pins as `then` / `else`; the samples say `Then` / `Else`.
      const thenPin = execOuts.find((p) => p.name.toLowerCase() === 'then');
      const elsePin = execOuts.find((p) => p.name.toLowerCase() === 'else');

      lines.push(`${indent}if (${condExpr})`);
      emitted(node, [cond]);
      lines.push(`${indent}{`);
      if (thenPin?.linkedTo) {
        follow(node, thenPin.linkedTo, indent + '\t');
      } else {
        lines.push(`${indent}\t// TODO: Then branch`);
      }
      lines.push(`${indent}}`);

      if (elsePin?.linkedTo && elsePin.linkedTo.length > 0) {
        lines.push(`${indent}else`);
        lines.push(`${indent}{`);
        follow(node, elsePin.linkedTo, indent + '\t');
        lines.push(`${indent}}`);
      }
      return; // Branch handles its own continuations
    } else if (node.type.includes('VariableSet') && node.memberName) {
      const valuePin = valueInputPins(node)[0];
      const value = valuePin
        ? resolveInputExpression(valuePin, endpointIndex, scope)
        : { ok: false as const, reason: 'no value pin' };
      const target = resolveTarget(node, endpointIndex, scope);
      const varName = memberIdentifier(node.memberName);
      if (!target.ok) {
        untranslated(node, indent, target.reason);
      } else if (!varName) {
        untranslated(node, indent, `variable name "${node.memberName}" is not a C++ identifier`);
      } else if (!value.ok) {
        // `/* value */` used to stand in for the right-hand side, producing an
        // assignment statement with no assignment in it.
        untranslated(node, indent, `assignment not emitted — ${value.reason}`);
      } else {
        lines.push(`${indent}${target.guard}${target.prefix}${varName} = ${value.code};`);
        emitted(node, target.read ? [value, target.read] : [value]);
      }
    } else if (node.type.includes('SpawnActor')) {
      stub(node, indent, 'SpawnActor', 'use GetWorld()->SpawnActor<>()');
      recordDisposition(ledger, node.id, 'refused', 'SpawnActor requires manual completion — use GetWorld()->SpawnActor<>()');
      warn({ nodeId: node.id, message: 'SpawnActor requires manual completion', severity: 'info' });
    } else if (node.type.includes('FunctionResult')) {
      // The result node is where the graph says what the function returns. The
      // signature takes its type from the first value pin and hands the others
      // back by reference; an underivable value is refused, never defaulted.
      const pins = valueInputPins(node);
      if (pins.length === 0) {
        recordDisposition(ledger, node.id, 'structural');
      } else {
        const values = pins.map((p) => resolveInputExpression(p, endpointIndex, scope));
        const missing = values.find((v) => !v.ok);
        if (missing && !missing.ok) {
          untranslated(node, indent, `return value not emitted — ${missing.reason}`);
        } else {
          const codes = values.map((v) => (v.ok ? v.code : ''));
          const outs = cppFunctionOutputs(startNode, node);
          outs.forEach((o, i) => lines.push(`${indent}${o.name} = ${codes[i + 1]};`));
          lines.push(`${indent}return ${codes[0]};`);
          emitted(node, values);
        }
      }
    } else if (!node.type.includes('Event') && !node.type.includes('FunctionEntry')) {
      stub(node, indent, `[${node.type}] ${node.name}${node.memberName ? ` — ${node.memberName}` : ''}`);
      recordDisposition(ledger, node.id, 'refused', `no translation rule for node type "${node.type}"`);
      warn({ nodeId: node.id, message: `Node type "${node.type}" needs manual translation`, severity: 'info' });
    } else {
      // An event or function entry becomes the member itself, not a statement.
      recordDisposition(ledger, node.id, 'structural');
    }

    // Follow exec chain
    follow(node, execOuts[0]?.linkedTo, indent);
  }

  walk(startNode, '\t');
  return lines.length > 0 ? lines.join('\n') : '\t// TODO: Implement logic';
}
