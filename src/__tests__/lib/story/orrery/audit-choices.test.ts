import { describe, expect, it } from 'vitest';
import { buildOrreryModel } from '@/lib/story/orrery/model';
import { validateStoryGraph } from '@/lib/story/validate';
import type { StoryEdge, StoryFindingCode, StoryGraph } from '@/lib/story/types';
import { link, node, story } from '../_known';

const option = (optionId: string, to: string, rest: Partial<StoryEdge> = {}): StoryEdge => ({ id: `${optionId}>${to}${rest.id ?? ''}`, from: 'C', to, kind: 'option', optionId, ...rest, ...(rest.id ? { id: `${optionId}>${to}${rest.id}` } : {}) });
const choice = (options: StoryEdge[], declared: string[] = []) => story({
  nodes: [node('START', 'entry'), node('C', 'choice', declared.length ? { options: declared.map((id) => ({ id })) } : {}), node('A'), node('B'), node('E', 'ending')],
  edges: [link('START', 'C'), ...options, link('A', 'E'), link('B', 'E')],
  endings: ['E'],
});
const audit = (g: StoryGraph, id: string) => buildOrreryModel(g, 'k').audit.find((x) => x.id === id)!;
const count = (g: StoryGraph, code: StoryFindingCode) => validateStoryGraph(g).filter((f) => f.code === code).length;

describe('the wheel and the structural check agree on what a real choice is', () => {
  it('two identical options are a false choice even beside a real third one', () => {
    const g = choice([option('stay', 'A'), option('wait', 'A'), option('go', 'B')]);
    expect(count(g, 'FALSE_CHOICE')).toBe(1);
    expect(audit(g, 'false').items.map((it) => it.text)).toEqual(['C: options stay = wait have identical writes and target']);
  });

  it('one option written as two guarded edges is one option', () => {
    const g = choice([option('go', 'A', { when: { visited: 'START' } }), option('go', 'B', { id: '-else' })]);
    expect(count(g, 'CHOICE_TOO_FEW_OPTIONS')).toBe(1);
    expect(audit(g, 'single').items).toHaveLength(1);
  });

  it('a choice with no option at all is listed', () => {
    const g = choice([link('C', 'A')]);
    expect(count(g, 'CHOICE_TOO_FEW_OPTIONS')).toBe(1);
    expect(audit(g, 'single').items).toHaveLength(1);
  });

  it('a declared option without an edge is still listed, and a real choice is not', () => {
    expect(audit(choice([option('go', 'A')], ['go', 'stay']), 'single').items).toHaveLength(1);
    const real = choice([option('go', 'A'), option('stay', 'B')]);
    expect([audit(real, 'single').items, audit(real, 'false').items]).toEqual([[], []]);
  });

  it('the group names the code the standard gives it', () => {
    expect(audit(choice([option('go', 'A')]), 'single').why).toContain('CHOICE_TOO_FEW_OPTIONS');
  });
});
