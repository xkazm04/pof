import { describe, expect, it } from 'vitest';
import { beginPlay, beginPlayBody, call, exec, node, transpile, value } from './fixture';

describe('every exec wire is emitted or named', () => {
  it('reads the then / else pins as Unreal spells them', () => {
    const r = transpile([
      beginPlay(['b']),
      node('b', 'K2Node_IfThenElse', [exec('execute', 'in'), value('Condition', 'bool', 'in', { DefaultValue: 'true' }), exec('then', 'out', ['a']), exec('else', 'out', ['c'])]),
      call('a', 'Open'), call('c', 'Close'),
    ]);
    expect(beginPlayBody(r)).toEqual(['if (true)', '{', 'Open();', '}', 'else', '{', 'Close();', '}']);
  });

  it('emits every output of a Sequence in order', () => {
    const r = transpile([
      beginPlay(['s']),
      node('s', 'K2Node_ExecutionSequence', [exec('execute', 'in'), exec('then_0', 'out', ['a']), exec('then_1', 'out', ['c'])]),
      call('a', 'Open'), call('c', 'Close'),
    ]);
    expect(beginPlayBody(r)).toEqual(['Open();', 'Close();']);
    expect(r.warnings).toEqual([]);
  });

  it.each([
    ['K2Node_DynamicCast', 'then', 'CastFailed'],
    ['K2Node_SwitchEnum', 'Idle', 'Dead'],
    ['K2Node_MacroInstance', 'LoopBody', 'Completed'],
  ])('does not run the first path of a refused %s as if it were unconditional', (cls, first, second) => {
    const r = transpile([
      beginPlay(['s']),
      node('s', cls, [exec('execute', 'in'), exec(first, 'out', ['a']), exec(second, 'out', ['c'])]),
      call('a', 'Open'), call('c', 'Close'),
    ]);
    const body = beginPlayBody(r);
    expect(body).toHaveLength(1);
    expect(body[0]).toMatch(/^\/\/ TODO: /);
    expect(body[0]).toContain(`"${first}", "${second}"`);
    expect(r.nodeLedger?.filter((e) => e.disposition === 'unreached').map((e) => e.name)).toEqual(['Open', 'Close']);
  });

  it('says so when the graph loops back', () => {
    const r = transpile([beginPlay(['a']), call('a', 'Open', ['c']), call('c', 'Close', ['a'])]);
    const body = beginPlayBody(r);
    expect(body.slice(0, 2)).toEqual(['Open();', 'Close();']);
    expect(body[2]).toMatch(/TODO.*loops back/);
    expect(r.warnings.map((w) => w.message).join()).toMatch(/loops back/);
  });

  it('says so when an exec wire leaves the export', () => {
    const r = transpile([beginPlay(['a']), call('a', 'Open', ['gone'])]);
    expect(beginPlayBody(r)[1]).toMatch(/TODO.*"gone".*not in this export/);
    expect(r.warnings).toHaveLength(1);
  });
});
