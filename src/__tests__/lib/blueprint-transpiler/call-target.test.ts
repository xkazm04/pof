import { describe, expect, it } from 'vitest';
import { beginPlay, beginPlayBody, call, exec, node, transpile, value } from './fixture';

const getMesh = node('g', 'K2Node_VariableGet', [value('Mesh', 'object', 'out')], { MemberName: 'Mesh', Name: 'Mesh' });
const show = value('bNew', 'bool', 'in', { DefaultValue: 'true' });

describe('the object a node acts on', () => {
  it('calls the wired target, not this', () => {
    const r = transpile([beginPlay(['a']), call('a', 'SetVisibility', [], [value('self', 'object', 'in', { LinkedTo: ['g'] }), show]), getMesh]);
    expect(beginPlayBody(r)).toEqual(['if (Mesh) Mesh->SetVisibility(true);']);
    expect(r.nodeLedger?.find((e) => e.nodeId === 'g')?.disposition).toBe('consumed');
  });

  it('needs no scope for a wired target, so an object path in MemberParent is no obstacle', () => {
    const r = transpile([beginPlay(['a']), { ...call('a', 'SetVisibility', [], [value('self', 'object', 'in', { LinkedTo: ['g'] }), show]), MemberParent: '/Script/Engine.SceneComponent' }, getMesh]);
    expect(beginPlayBody(r)).toEqual(['if (Mesh) Mesh->SetVisibility(true);']);
  });

  it('refuses a target it cannot name', () => {
    const r = transpile([beginPlay(['a']), call('a', 'Open', [], [value('self', 'object', 'in', { LinkedTo: ['f'] })]), call('f', 'FindDoor')]);
    expect(beginPlayBody(r)[0]).toMatch(/^\/\/ TODO: .*target/);
  });

  it('writes and reads members on the object they belong to', () => {
    const set = node('s', 'K2Node_VariableSet', [exec('execute', 'in'), exec('then', 'out'), value('self', 'object', 'in', { LinkedTo: ['g'] }), show], { MemberName: 'bOpen', Name: 'bOpen' });
    expect(beginPlayBody(transpile([beginPlay(['s']), set, getMesh]))).toEqual(['if (Mesh) Mesh->bOpen = true;']);
    const other = node('o', 'K2Node_VariableGet', [value('self', 'object', 'in', { LinkedTo: ['g'] }), value('Score', 'int', 'out')], { MemberName: 'Score', Name: 'Score' });
    const r = transpile([beginPlay(['a']), call('a', 'Add', [], [value('N', 'int', 'in', { LinkedTo: ['o'] })]), other, getMesh]);
    expect(beginPlayBody(r)[0]).toMatch(/^\/\/ TODO: .*another object/);
  });

  it('passes a Self node as this', () => {
    const r = transpile([beginPlay(['a']), call('a', 'Register', [], [value('Who', 'object', 'in', { LinkedTo: ['me'] })]), node('me', 'K2Node_Self', [value('self', 'object', 'out')])]);
    expect(beginPlayBody(r)).toEqual(['Register(this);']);
  });
});
