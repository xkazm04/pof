/**
 * What the checks share between the quests of one ledger changes no verdict. On a 60-quest ledger with shared lines,
 * clashing claims, broken stories and a half-written neighbour, in memory: the line check names the same quest as a walk
 * over the whole ledger does, the story check reports the same new graph errors as two graphs built and proved do, and
 * an index handed in answers as none does, for a quest judged against itself and for a copy of it.
 */
import { describe, expect, it } from 'vitest';
import { assessQuest } from '@/lib/games/gtai-quest/assess';
import { lineIndex } from '@/lib/games/gtai-quest/lineGuard';
import { buildCampaignGraph } from '@/lib/games/gtai-quest/storyGuard';
import type { GuardId, QuestGuardContext, QuestPackage, QuestVerdict } from '@/lib/games/gtai-quest/types';
import { validateStoryGraph } from '@/lib/story/validate';
import { questPackage } from './questFixture';

const id = (i: number) => `q${String(i).padStart(2, '0')}`;
const line = (lid: string, text: string) => ({ id: lid, speaker: 'don-fax', purpose: ['funny' as const], text, audio: null });

function quest(i: number): QuestPackage {
  const p = questPackage(id(i), {
    title: `Job ${i}`,
    act: (['act1', 'act2', 'act3', 'act4'] as const)[i % 4],
    lines: [line('l1', `Jam number ${i}.`), ...(i % 6 === 0 ? [line('l2', 'We ship this one twice.')] : []), ...(i % 9 === 0 ? [line('l3', '...')] : [])],
    story: { reads: [], writes: [{ var: `q_${id(i)}`, value: true }] },
    ...(i === 7 || i === 11 ? { claimsBeat: 'act4.soul-4' } : {}),
  });
  const extra = i === 13 ? { var: 'betrayer', value: 'don-fax' } : i === 17 ? { var: `q_${id(2)}`, value: 'text' } : i === 21 ? { var: 'soul_dent_unlocked', value: true } : null;
  if (extra) p.story = { ...p.story, writes: [...p.story.writes, extra] };
  if (i === 14) p.story = { ...p.story, reads: ['q_nobody'] };
  if (i === 22) p.story = { ...p.story, reads: [`q_${id(26)}`] };
  if (i === 26) p.story = { ...p.story, reads: [`q_${id(22)}`] };
  return p;
}
const ledger = Array.from({ length: 60 }, (_, i) => quest(i));
const context = (quests: QuestPackage[]): QuestGuardContext => ({ economy: null, voiceBibles: new Set(['don-fax']), cast: new Set(['don-fax']), ledger: quests, judge: null, rules: null });
const found = (v: QuestVerdict, guard: GuardId) => v.guards.find((g) => g.guard === guard)!.findings;

const judge = (subject: string, design: QuestPackage, quests = ledger, share = false) => assessQuest(
  subject, design, context(quests), [], subject, undefined,
  share ? { lines: () => lineIndex(quests), story: { ledger: quests } } : {},
);

describe('what a pass shares between quests', () => {
  it('answers as a guard that builds its own, for a quest against itself, a copy of it and another subject', () => {
    const lines = lineIndex(ledger);
    const story = { ledger };
    for (const p of ledger) {
      for (const [subject, design] of [[p.id, p], [p.id, structuredClone(p)], ['path-A', structuredClone(p)]] as const) {
        const shared = assessQuest(subject, design, context(ledger), [], p.id, undefined, { lines: () => lines, story });
        expect(JSON.stringify(shared)).toBe(JSON.stringify(assessQuest(subject, design, context(ledger), [], p.id)));
      }
    }
  });

  it('names the last quest that ships a line, never the quest itself', () => {
    for (const p of ledger) {
      const expected = p.lines.flatMap((l) => {
        if (l.text === '...') return [];
        const others = ledger.filter((o) => o.id !== p.id && o.lines.some((x) => x.text === l.text));
        return others.length ? [`${l.id} repeats a line quest ${others[others.length - 1].id} already ships`] : [];
      });
      expect(found(judge(p.id, p, ledger, true), 'lines').filter((f) => f.code === 'LINE_REUSED_FROM_LEDGER').map((f) => f.message)).toEqual(expected);
    }
  });

  it('reports the graph errors that the ledger without the quest does not have', () => {
    const errors = (quests: QuestPackage[]) => validateStoryGraph(buildCampaignGraph(quests)).filter((f) => f.severity === 'error');
    const key = (f: ReturnType<typeof errors>[number]) => `${f.code}|${[...f.nodes].sort().join()}|${[...(f.variables ?? [])].sort().join()}`;
    const all = errors(ledger);
    expect(all.length).toBeGreaterThan(0);
    let reported = 0;
    for (const p of ledger) {
      const story = found(judge(p.id, p, ledger, true), 'story');
      const flagged = new Set(story.filter((f) => !f.code.startsWith('GRAPH_')).map((f) => f.ref));
      const before = new Set(errors(ledger.filter((o) => o !== p)).map(key));
      const added = all.filter((f) => !before.has(key(f)) && !(f.variables ?? []).some((v) => flagged.has(v)));
      expect(story.filter((f) => f.code.startsWith('GRAPH_')).map((f) => f.message)).toEqual(added.map((f) => f.detail));
      reported += added.length;
    }
    expect(reported).toBeGreaterThan(0);
  });

  it('is not moved by a neighbour that does not load: the ledger is the ones that do', () => {
    const rest = ledger.filter((_, i) => i !== 30);
    for (const p of rest) expect(JSON.stringify(judge(p.id, p, rest, true))).toBe(JSON.stringify(judge(p.id, p, rest, false)));
  });
});
