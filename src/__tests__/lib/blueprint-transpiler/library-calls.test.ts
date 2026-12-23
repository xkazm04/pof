import { describe, expect, it } from 'vitest';
import { beginPlay, beginPlayBody, call, transpile, value } from './fixture';

const lib = (id: string, fn: string, parent: string, next?: string[], pins: object[] = []) => ({ ...call(id, fn, next, pins), MemberParent: parent });
const seconds = value('Duration', 'float', 'in', { DefaultValue: '0.2' });

describe('calls into the engine function libraries', () => {
  it.each(['/Script/Engine.KismetMathLibrary', 'KismetMathLibrary', 'UKismetMathLibrary'])('names the class of %s and includes its header', (parent) => {
    const r = transpile([beginPlay(['a']), lib('a', 'SetRandomStreamSeed', parent, [], [seconds])]);
    expect(beginPlayBody(r)).toEqual(['UKismetMathLibrary::SetRandomStreamSeed(0.2);']);
    expect(r.sourceCode).toContain('#include "Kismet/KismetMathLibrary.h"');
  });

  it('does not run what follows a Delay at once', () => {
    const r = transpile([beginPlay(['d']), lib('d', 'Delay', '/Script/Engine.KismetSystemLibrary', ['a'], [seconds]), call('a', 'Open')]);
    const body = beginPlayBody(r);
    expect(body).toHaveLength(1);
    expect(body[0]).toMatch(/TODO.*timer/);
    expect(r.nodeLedger?.find((e) => e.nodeId === 'a')?.disposition).toBe('unreached');
  });
});
