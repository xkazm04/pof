/**
 * The story guard's shared search (`storyBlame.ts`) changes no finding and builds no graph per quest. The answers of a
 * pass (with a `StoryIndex`) are compared with a guard that builds the graph with and without the quest itself (no
 * index), on seeded random ledgers that often hold several broken quests. The count of proved graphs is checked for
 * ledgers where one and three quests break the campaign.
 */
import { describe, expect, it, vi } from 'vitest';
import { assessStory } from '@/lib/games/gtai-quest/storyGuard';
import type { QuestGuardContext, QuestPackage } from '@/lib/games/gtai-quest/types';
import * as validator from '@/lib/story/validate';
import { questPackage } from '@/__tests__/lib/games/quests/questFixture';

vi.mock('@/lib/story/validate', async (original) => {
  const real = await original<typeof validator>();
  return { ...real, validateStoryGraph: vi.fn(real.validateStoryGraph) };
});

let seed = 1;
const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
const pick = <T,>(a: readonly T[]) => a[Math.floor(rnd() * a.length)];
const upTo = <T,>(max: number, make: () => T) => Array.from({ length: Math.floor(rnd() * (max + 1)) }, make);

const OWN = ['q_a', 'q_b', 'q_c', 'q_d', 'q_e'];
const WRONG = ['jam', 'fax', 'soul_dent_unlocked', 'twist_revealed', 'betrayer'];
const ACTS = [['act1'], ['act1', 'act2'], ['act1', 'act2', 'act3', 'finale']] as const;

/** 2-10 quests over few names, so they meet: half of them well made, half writing wrong names and kinds. */
function randomLedger(): QuestPackage[] {
  const acts = pick(ACTS);
  return Array.from({ length: 2 + Math.floor(rnd() * 9) }, (_, i) => {
    const calm = rnd() < 0.5;
    const name = () => (calm || rnd() < 0.8 ? pick(OWN) : pick(WRONG));
    const value = () => (calm || rnd() < 0.7 ? true : pick([false, 'x', 'y', 3, 1.5]));
    // Now and then a quest id that collides with another's node, or is used twice.
    const id = rnd() < 0.03 && i ? `q${i - 1}.play` : rnd() < 0.02 ? 'q0' : `q${i}`;
    return questPackage(id, {
      act: pick(acts),
      characters: [],
      ...(rnd() < 0.1 ? { claimsBeat: pick(['act1.soul-1', 'act2.soul-2']) } : {}),
      story: { reads: upTo(calm ? 1 : 3, name), writes: upTo(calm ? 1 : 3, () => ({ var: name(), value: value() })) },
    });
  });
}

const context = (ledger: QuestPackage[]): QuestGuardContext =>
  ({ economy: null, voiceBibles: new Set(), cast: new Set(), ledger, judge: null, rules: null });

describe('the shared search for the quest that broke the campaign graph', () => {
  it('finds exactly what a graph with and without each quest finds, on 500 random ledgers', () => {
    const codes = new Set<string>();
    let graphFindings = 0;
    for (let k = 0; k < 500; k++) {
      seed = k * 7919 + 1;
      const ledger = randomLedger();
      const ctx = context(ledger);
      const index = { ledger };
      for (const p of ledger) {
        const alone = assessStory(p.id, p, ctx);
        expect(assessStory(p.id, p, ctx, index), `ledger ${k}, quest ${p.id}`).toEqual(alone);
        for (const f of alone.findings.filter((x) => x.code.startsWith('GRAPH_'))) { codes.add(f.code); graphFindings++; }
      }
    }
    expect([...codes].sort()).toEqual(['GRAPH_DUPLICATE_ID', 'GRAPH_VAR_DOMAIN_VIOLATION', 'GRAPH_VAR_NO_REACHING_WRITE']);
    expect(graphFindings).toBeGreaterThan(1000);
  });

  const broken: [string, (p: QuestPackage, i: number) => QuestPackage['story']][] = [
    ['reads what nobody writes', (p, i) => ({ ...p.story, reads: [`q_nobody_${i}`] })],
    ['writes a name nobody declared', (p, i) => ({ ...p.story, writes: [...p.story.writes, { var: `jam_${i}`, value: true }] })],
    ['writes another quest\'s state as text', (p) => ({ ...p.story, writes: [...p.story.writes, { var: 'q_1', value: 'text' }] })],
  ];
  it.each(broken)('proves no graph per quest when three quests each %s', (_what, breakIt) => {
    const ledger = Array.from({ length: 40 }, (_, i) =>
      questPackage(`q${String(i).padStart(2, '0')}`, { characters: [], story: { reads: [], writes: [{ var: `q_${i}`, value: true }] } }));
    for (const [n, at] of [10, 20, 30].entries()) ledger[at] = { ...ledger[at], story: breakIt(ledger[at], n) };
    const index = { ledger };
    const proved = vi.mocked(validator.validateStoryGraph);
    proved.mockClear();
    const red = ledger.filter((p) => assessStory(p.id, p, context(ledger), index).state === 'red');
    expect(red.length).toBeGreaterThanOrEqual(3);
    // The whole ledger once; and, where another quest's state is written as text, once without the quest that state's
    // type comes from. Never once per quest (40).
    expect(proved.mock.calls.length).toBeLessThanOrEqual(2);
  });
});
