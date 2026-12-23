/** Small builders for Blueprint exports, spelled the way Unreal writes them (lower-case `then` / `else`). */
import { parseBlueprintJson } from '@/lib/blueprint-parser';
import { generateCppFromBlueprint } from '@/lib/blueprint-cpp-codegen';

export const exec = (name: string, dir: 'in' | 'out', to?: string[]) => ({
  PinName: name, PinType: { PinCategory: 'exec' }, Direction: dir === 'out' ? 'EGPD_Output' : 'EGPD_Input', LinkedTo: to,
});
export const value = (name: string, type: string, dir: 'in' | 'out', extra: object = {}) => ({
  PinName: name, PinType: { PinCategory: type }, Direction: dir === 'out' ? 'EGPD_Output' : 'EGPD_Input', ...extra,
});
export const node = (id: string, cls: string, pins: object[], extra: object = {}) => ({ NodeGuid: id, NodeClass: cls, Pins: pins, ...extra });
export const call = (id: string, fn: string, next?: string[], pins: object[] = []) =>
  node(id, 'K2Node_CallFunction', [exec('execute', 'in'), exec('then', 'out', next), ...pins], { MemberName: fn, Name: fn });
export const beginPlay = (next: string[]) => node('ev', 'K2Node_Event', [exec('then', 'out', next)], { MemberName: 'ReceiveBeginPlay' });

export const transpile = (nodes: object[], extra: object = {}) =>
  generateCppFromBlueprint(parseBlueprintJson({
    ClassName: 'BP_Door', ParentClass: 'AActor',
    Graphs: [{ GraphName: 'EventGraph', GraphType: 'EventGraph', Nodes: nodes }], ...extra,
  }), 'PoF');
/** Statements of BeginPlay after the Super call, one per line, trimmed. */
export const beginPlayBody = (r: { sourceCode: string }) =>
  r.sourceCode.split('Super::BeginPlay();')[1].split('\n}')[0].split('\n').map((l) => l.trim()).filter(Boolean);
