/**
 * Blueprint JSON Parser
 *
 * Parses UE5 Blueprint JSON exports (from commandlet or copy-paste) into
 * a structured BlueprintAsset that can be fed to Claude for transpilation.
 *
 * UE5 Blueprint JSON structure (simplified):
 * - Nodes array with K2Node_* types
 * - Pins on each node with connections
 * - Variables with UPROPERTY metadata
 * - Function graphs and event graph
 */

import type {
  BlueprintAsset,
  BlueprintGraph,
  BlueprintNode,
  BlueprintPin,
  BlueprintVariable,
} from '@/types/blueprint';

// ─── UE5 Node Type Mapping ──────────────────────────────────────────────────

const NODE_TYPE_LABELS: Record<string, string> = {
  'K2Node_Event': 'Event',
  'K2Node_CallFunction': 'Function Call',
  'K2Node_IfThenElse': 'Branch',
  'K2Node_MacroInstance': 'Macro',
  'K2Node_VariableGet': 'Get Variable',
  'K2Node_VariableSet': 'Set Variable',
  'K2Node_FunctionEntry': 'Function Entry',
  'K2Node_FunctionResult': 'Function Return',
  'K2Node_SpawnActorFromClass': 'Spawn Actor',
  'K2Node_Timeline': 'Timeline',
  'K2Node_ForEachElementInEnum': 'For Each',
  'K2Node_MakeArray': 'Make Array',
  'K2Node_CastByteToEnum': 'Cast',
  'K2Node_DynamicCast': 'Cast To',
  'K2Node_SwitchEnum': 'Switch',
  'K2Node_Composite': 'Collapsed Graph',
  'K2Node_Select': 'Select',
  'K2Node_Self': 'Self',
  'K2Node_MathExpression': 'Math Expression',
  'K2Node_CommutativeAssociativeBinaryOperator': 'Math Op',
};

const TYPE_MAP: Record<string, string> = {
  'bool': 'bool',
  'byte': 'uint8',
  'int': 'int32',
  'int64': 'int64',
  'float': 'float',
  'double': 'double',
  // UE 5.0+ spells a Blueprint "Float" as PinCategory `real` (double precision
  // unless the export's PinSubCategory says `float` — see parsePin).
  'real': 'double',
  'name': 'FName',
  'string': 'FString',
  'text': 'FText',
  'vector': 'FVector',
  'rotator': 'FRotator',
  'transform': 'FTransform',
  'color': 'FLinearColor',
  'object': 'UObject*',
  'class': 'UClass*',
  'actor': 'AActor*',
  'exec': 'void',
  'struct': 'FStruct',
  'softobject': 'TSoftObjectPtr<UObject>',
  'softclass': 'TSoftClassPtr<UObject>',
};

/** Map a UE5 Blueprint type string to a C++ type. */
export function blueprintTypeToCpp(bpType: string): string {
  const lower = bpType.toLowerCase().replace(/\s+/g, '');

  // Direct match
  if (TYPE_MAP[lower]) return TYPE_MAP[lower];

  // Array<Type>
  const arrayMatch = bpType.match(/^(?:Array|TArray)\s*<\s*(.+)\s*>$/i);
  if (arrayMatch) return `TArray<${blueprintTypeToCpp(arrayMatch[1])}>`;

  // Map<K,V>
  // The key/value comma is the one at bracket depth 0 — a greedy regex split at
  // the LAST comma, so a nested Map's inner comma ended up between the halves.
  const mapMatch = bpType.match(/^(?:Map|TMap)\s*<(.+)>$/i);
  if (mapMatch) {
    const inner = mapMatch[1];
    let depth = 0;
    for (let i = 0; i < inner.length; i++) {
      const c = inner[i];
      if (c === '<') depth++;
      else if (c === '>') depth--;
      else if (c === ',' && depth === 0) {
        const key = inner.slice(0, i).trim();
        const value = inner.slice(i + 1).trim();
        if (key && value) return `TMap<${blueprintTypeToCpp(key)}, ${blueprintTypeToCpp(value)}>`;
        break;
      }
    }
  }

  // Set<Type>
  const setMatch = bpType.match(/^(?:Set|TSet)\s*<\s*(.+)\s*>$/i);
  if (setMatch) return `TSet<${blueprintTypeToCpp(setMatch[1])}>`;

  // Fallback — return as-is (covers object references like "UStaticMesh*")
  return bpType;
}

/**
 * A Blueprint member name as a C++ identifier. Blueprint names may hold spaces
 * and punctuation (`Current Health`, `Is Open?`); C++ names may not.
 */
export function cppMemberName(name: string): string {
  const cleaned = name.replace(/[^A-Za-z0-9_]/g, '');
  return /^[A-Za-z_]/.test(cleaned) ? cleaned : `Member${cleaned}`;
}

// ─── Parser ─────────────────────────────────────────────────────────────────

interface RawBlueprintJson {
  ClassName?: string;
  ParentClass?: string;
  Nodes?: RawNode[];
  Variables?: RawVariable[];
  Graphs?: RawGraph[];
  [key: string]: unknown;
}

interface RawNode {
  NodeGuid?: string;
  NodeType?: string;
  NodeClass?: string;
  Name?: string;
  NodeComment?: string;
  MemberParent?: string;
  MemberName?: string;
  Pins?: RawPin[];
  NodePosX?: number;
  NodePosY?: number;
  [key: string]: unknown;
}

/** UE `FEdGraphPinType` as exported. A Map keeps its value type in `PinValueType`. */
interface RawPinType {
  PinCategory?: string;
  PinSubCategory?: string;
  PinSubCategoryObject?: string;
  ContainerType?: string;
  PinValueType?: { TerminalCategory?: string; TerminalSubCategory?: string; TerminalSubCategoryObject?: string };
}

interface RawPin {
  PinId?: string;
  PinName?: string;
  PinType?: RawPinType;
  Direction?: string;
  LinkedTo?: string[];
  DefaultValue?: string;
  [key: string]: unknown;
}

interface RawVariable {
  VarName?: string;
  VarType?: string | RawPinType;
  Category?: string;
  DefaultValue?: string;
  PropertyFlags?: string[];
  Tooltip?: string;
  [key: string]: unknown;
}

interface RawGraph {
  GraphName?: string;
  GraphType?: string;
  Nodes?: RawNode[];
  [key: string]: unknown;
}

const REAL_PRECISIONS = new Set(['float', 'double']);

/** Engine classes an export names without a prefix that are actors; every other object type is taken as a `U` class. */
const ACTOR_CLASSES = new Set([
  'Actor', 'Pawn', 'DefaultPawn', 'Character', 'Controller', 'PlayerController', 'AIController', 'GameModeBase', 'GameMode',
  'GameStateBase', 'GameState', 'PlayerState', 'HUD', 'Info', 'Volume', 'TriggerVolume', 'StaticMeshActor', 'PlayerCameraManager',
]);

/** The C++ type of a category that points at a class, struct or enum (`/Script/Engine.StaticMesh`). */
function referencedType(category: string, object: string): string {
  const bare = object.replace(/'$/, '').replace(/^.*[./]/, '');
  if (/[*<]/.test(object)) return object; // already spelled in C++
  if (category === 'struct') return /^F[A-Z]/.test(bare) ? bare : `F${bare}`;
  const cls = /^[AUI][A-Z]/.test(bare) ? bare : `${ACTOR_CLASSES.has(bare) ? 'A' : 'U'}${bare}`;
  switch (category) {
    case 'object': return `${cls}*`;
    case 'class': return `TSubclassOf<${cls}>`;
    case 'softobject': return `TSoftObjectPtr<${cls}>`;
    case 'softclass': return `TSoftClassPtr<${cls}>`;
    default: return bare; // an enum keeps the name it was exported with
  }
}

/**
 * One rule for the type of a pin AND of a variable. Variables used to read
 * `PinCategory` alone, so every struct became `FStruct`, every reference
 * `UObject*`, and an array its element.
 */
function exportedType(t: RawPinType | undefined): string {
  const terminal = (category = 'unknown', sub?: string, object?: string) =>
    object ? referencedType(category, object) : category === 'real' && sub && REAL_PRECISIONS.has(sub) ? sub : category;
  const base = terminal(t?.PinCategory, t?.PinSubCategory, t?.PinSubCategoryObject);
  switch (t?.ContainerType) {
    case 'Array': return `Array<${base}>`;
    case 'Set': return `Set<${base}>`;
    case 'Map': {
      const v = t.PinValueType;
      return `Map<${base}, ${terminal(v?.TerminalCategory, v?.TerminalSubCategory, v?.TerminalSubCategoryObject)}>`;
    }
    default: return base;
  }
}

function parsePin(raw: RawPin, nodeId: string, index: number): BlueprintPin {
  const typeStr = exportedType(raw.PinType);
  const name = raw.PinName ?? 'unnamed';
  return {
    // Prefer the UE5 export's PinId; otherwise synthesise a stable, collision-
    // free id within this node (`<nodeId>::<pinName>#<index>`). Pin names are
    // not unique on a node (e.g. two `exec` pins), so the index is required.
    id: raw.PinId ?? `${nodeId}::${name}#${index}`,
    name,
    type: typeStr,
    direction: raw.Direction === 'EGPD_Output' ? 'output' : 'input',
    linkedTo: raw.LinkedTo,
    defaultValue: raw.DefaultValue || undefined,
  };
}

function parseNode(raw: RawNode, nextNodeId: () => string): BlueprintNode {
  const nodeType = raw.NodeClass ?? raw.NodeType ?? 'Unknown';
  const shortType = nodeType.split('.').pop() ?? nodeType;
  // Prefer the stable NodeGuid; otherwise fall back to a per-parse counter
  // (node-0, node-1, ...) so parsing the same Blueprint twice yields the same
  // ids — keeping snapshot tests and node-identity-keyed features stable.
  const id = raw.NodeGuid ?? nextNodeId();
  return {
    id,
    type: shortType,
    name: raw.Name ?? NODE_TYPE_LABELS[shortType] ?? shortType,
    comment: raw.NodeComment || undefined,
    memberParent: raw.MemberParent || undefined,
    memberName: raw.MemberName || undefined,
    pins: (raw.Pins ?? []).map((p, i) => parsePin(p, id, i)),
    posX: raw.NodePosX ?? 0,
    posY: raw.NodePosY ?? 0,
  };
}

/**
 * Build a single O(1) lookup from any exec-edge endpoint id to the node that
 * owns it. `BlueprintPin.linkedTo` may reference either a pin id (UE5
 * commandlet exports) or a node id (bundled samples / copy-paste), so the index
 * registers every node under its own id *and* under each of its pins' ids.
 *
 * Built once per graph and shared by the codegen walker, turning successor
 * resolution from a per-edge `graph.nodes.find(...)` scan (O(N·pins) each, so
 * O(N²·pins) for a linear chain) into O(N+E) total.
 */
export function buildEndpointIndex(nodes: BlueprintNode[]): Map<string, BlueprintNode> {
  const index = new Map<string, BlueprintNode>();
  for (const node of nodes) {
    // Register the node id first; a pin id can never collide with it in
    // practice, and node-id edges must win for the sample convention.
    if (!index.has(node.id)) index.set(node.id, node);
    for (const pin of node.pins) {
      if (pin.id && !index.has(pin.id)) index.set(pin.id, node);
    }
  }
  return index;
}

function parseVariable(raw: RawVariable): BlueprintVariable {
  const flags = raw.PropertyFlags ?? [];
  const varType = typeof raw.VarType === 'string'
    ? raw.VarType
    : exportedType(raw.VarType);
  const isRepNotify = flags.includes('CPF_RepNotify') || flags.includes('RepNotify');
  const editScope = flags.includes('CPF_DisableEditOnInstance') || flags.includes('EditDefaultsOnly') ? 'defaults' as const
    : flags.includes('CPF_DisableEditOnTemplate') || flags.includes('EditInstanceOnly') ? 'instance' as const
    : undefined;
  return {
    name: raw.VarName ?? 'unnamed',
    type: varType,
    category: raw.Category || undefined,
    defaultValue: raw.DefaultValue || undefined,
    isExposedToEditor: flags.includes('CPF_Edit') || flags.includes('EditAnywhere')
      || flags.includes('EditDefaultsOnly') || flags.includes('EditInstanceOnly'),
    ...(editScope ? { editScope } : {}),
    // RepNotify properties are inherently replicated even if CPF_Net isn't listed separately.
    isReplicated: isRepNotify || flags.includes('CPF_Net') || flags.includes('Replicated'),
    isRepNotify,
    tooltip: raw.Tooltip || undefined,
  };
}

function parseGraph(raw: RawGraph, nextNodeId: () => string): BlueprintGraph {
  const gt = (raw.GraphType ?? '').toLowerCase();
  const graphType: BlueprintGraph['graphType'] =
    gt.includes('function') ? 'function'
    : gt.includes('macro') ? 'macro'
    : 'event';
  return {
    name: raw.GraphName ?? 'Unnamed',
    graphType,
    nodes: (raw.Nodes ?? []).map((n) => parseNode(n, nextNodeId)),
  };
}

/** The function graph Unreal runs when an actor is placed; `OnConstruction` in C++. */
export const CONSTRUCTION_SCRIPT = 'UserConstructionScript';

/**
 * Parse a Blueprint JSON export into a structured BlueprintAsset.
 * Accepts either a JSON string or pre-parsed object.
 */
export function parseBlueprintJson(input: string | object): BlueprintAsset {
  const data: RawBlueprintJson = typeof input === 'string' ? JSON.parse(input) : input as RawBlueprintJson;

  // One incrementing counter per parse makes fallback node ids deterministic
  // and collision-free within this Blueprint (see parseNode).
  let nodeIdCounter = 0;
  const nextNodeId = () => `node-${nodeIdCounter++}`;

  const variables = (data.Variables ?? []).map(parseVariable);
  const graphs = (data.Graphs ?? []).map((g) => parseGraph(g, nextNodeId));

  // Separate event graph from function graphs. A Blueprint may have several
  // event graph pages; they are one graph to the compiler, so to us too.
  const mainEventGraph = graphs.find((g) => g.graphType === 'event' && g.name === 'EventGraph')
    ?? graphs.find((g) => g.graphType === 'event')
    ?? { name: 'EventGraph', graphType: 'event' as const, nodes: (data.Nodes ?? []).map((n) => parseNode(n, nextNodeId)) };

  const otherPages = graphs.filter((g) => g.graphType === 'event' && g !== mainEventGraph);
  const eventGraph = otherPages.length > 0
    ? { ...mainEventGraph, nodes: [mainEventGraph, ...otherPages].flatMap((g) => g.nodes) }
    : mainEventGraph;

  // Every actor export carries a construction script; an untouched one is a bare entry.
  const functions = graphs.filter((g) => g.graphType === 'function' && !(g.name === CONSTRUCTION_SCRIPT && g.nodes.length <= 1));
  const macros = graphs.filter((g) => g.graphType === 'macro').map((g) => ({ name: g.name, nodeCount: g.nodes.length }));

  return {
    className: data.ClassName ?? 'BP_Unknown',
    parentClass: data.ParentClass ?? 'AActor',
    variables,
    functions,
    eventGraph,
    ...(macros.length > 0 ? { macros } : {}),
  };
}

/** The Edit* UPROPERTY specifier an exposed variable's scope demands. */
export function editSpecifier(v: Pick<BlueprintVariable, 'editScope'>): 'EditAnywhere' | 'EditDefaultsOnly' | 'EditInstanceOnly' {
  return v.editScope === 'defaults' ? 'EditDefaultsOnly' : v.editScope === 'instance' ? 'EditInstanceOnly' : 'EditAnywhere';
}

/**
 * Build a human-readable summary of a Blueprint asset for Claude.
 * This is what gets sent to Claude for transpilation.
 */
export function summarizeBlueprintForPrompt(asset: BlueprintAsset): string {
  const lines: string[] = [];

  lines.push(`Blueprint: ${asset.className} (inherits ${asset.parentClass})`);
  lines.push('');

  // Variables
  if (asset.variables.length > 0) {
    lines.push('## Variables');
    for (const v of asset.variables) {
      const flags: string[] = [];
      if (v.isExposedToEditor) flags.push(editSpecifier(v));
      if (v.isRepNotify) flags.push('RepNotify');
      else if (v.isReplicated) flags.push('Replicated');
      const flagStr = flags.length ? ` [${flags.join(', ')}]` : '';
      lines.push(`- ${v.name}: ${v.type}${flagStr}${v.defaultValue ? ` = ${v.defaultValue}` : ''}`);
    }
    lines.push('');
  }

  // Event Graph
  if (asset.eventGraph.nodes.length > 0) {
    lines.push('## Event Graph');
    for (const node of asset.eventGraph.nodes) {
      const connections = node.pins
        .filter((p) => p.direction === 'output' && p.linkedTo && p.linkedTo.length > 0)
        .map((p) => `${p.name} → [${p.linkedTo!.length} connections]`);
      const connStr = connections.length > 0 ? ` (${connections.join(', ')})` : '';
      lines.push(`- [${node.type}] ${node.name}${node.memberName ? ` → ${node.memberName}` : ''}${connStr}`);
    }
    lines.push('');
  }

  // Functions
  for (const fn of asset.functions) {
    lines.push(`## Function: ${fn.name}`);
    for (const node of fn.nodes) {
      lines.push(`  - [${node.type}] ${node.name}${node.memberName ? ` → ${node.memberName}` : ''}`);
    }
    lines.push('');
  }

  return lines.join('\n');
}
