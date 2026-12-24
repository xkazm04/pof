/**
 * Server-only: the `beat` pages. Two rows open one: a beat of an act (`beat:<act>:<n>`, the status snapshot) and a
 * beat of a quest (`qbeat:<quest>:<beat>`, the quest package). When an act beat's note names a quest beat, its page
 * shows that quest's scene and links both ways. Every other beat shows what its source holds (title, state, note),
 * the records its own words name, and says what is not written.
 */
import type { StoryCast, StoryStep, Twin } from '@/lib/floor/model/l2/beat';
import { claimState, claimWords, proofReader } from '../claims';
import { compact, rowId, trunc } from '../derive';
import type { FloorGame } from '../game';
import { openOf } from '../proof/open';
import { faceOf } from './face';
import { asItem, titleOf, type L2Ctx, type L2Entry } from './entry';
import type { L2Family } from './family';
import { actBeats, castOf, citedBeat, noteWords, questDocs, questSource, questSteps, sceneOf, storyStore, type ActBeat } from './quest';

/** The characters a beat's own words name: the full name or the id as a name, longest first so "Big Brass" is not "Brass". */
export function namedIn(game: FloorGame, text: string): StoryCast[] {
  const all = (game.snapshot?.production?.characters ?? []).flatMap((c) => [...new Set([c.name, titleOf(c.id)])].map((word) => ({ c, word })))
    .sort((a, b) => b.word.length - a.word.length);
  let left = text;
  const out = new Map<string, StoryCast>();
  for (const { c, word } of all) {
    const re = new RegExp(`(?<![\\w-])${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`, 'g');
    if (!re.test(left)) continue;
    left = left.replace(re, ' ');
    if (!out.has(c.id)) out.set(c.id, compact({ id: c.id, name: c.name, role: trunc(c.role, 600), character: c.id, ...faceOf(game, c.image) }) as StoryCast);
  }
  return [...out.values()];
}

const GAP = { scene: 'What happens in it is not written yet.', place: 'No place is recorded.', lines: 'No dialogue is linked.', test: 'No test or recording proves it on its own.' };

function actBeatPage(ctx: L2Ctx, a: ActBeat, all: readonly ActBeat[]): L2Entry {
  const { game } = ctx;
  const docs = questDocs(game);
  const store = storyStore(game);
  const cited = citedBeat(docs, a);
  const scene = cited ? sceneOf(game, cited.quest, cited.beat, store) : undefined;
  const read = proofReader(game), state = claimState(a.beat, read);
  const steps = all.filter((x) => x.act.id === a.act.id).map((x): StoryStep => compact({ key: x.id, title: x.beat.label, state: claimState(x.beat, read), note: trunc(noteWords(x.beat.note, docs), 220) }) as StoryStep);
  const twins: Twin[] = cited ? [
    { kind: 'quest', key: cited.quest.id, title: cited.quest.title, where: 'Quest' },
    { kind: 'beat', key: rowId.questBeat(cited.quest.id, cited.beat.id), title: cited.beat.title, where: `Beat ${cited.quest.beats.indexOf(cited.beat) + 1} of ${cited.quest.title}` },
  ] : [];
  const item = asItem(`beat ${a.id}`, compact({
    kind: 'beat', l1: { node: 'acts', id: a.id, name: a.beat.label }, title: a.beat.label, state, why: claimWords(a.beat, read), open: a.beat.state === 'done' ? openOf(game, a.beat.proof) : undefined, position: a.index + 1,
    parent: compact({ kind: 'questmap', key: rowId.act(a.act.id), title: a.act.label, word: 'Act', summary: trunc(noteWords(a.act.summary), 4000) }),
    steps, evidence: trunc(noteWords(a.beat.note, docs), 4000), recordNote: trunc(a.beat.note, 4000), scene,
    cast: cited ? castOf(game, cited.quest, store, cited.beat.lineIds) : namedIn(game, `${a.beat.label}. ${a.beat.note ?? ''}`), twins,
    gaps: scene ? [...(scene.lines.length ? [] : [GAP.lines])] : [GAP.scene, GAP.place, GAP.lines],
    sources: [`status snapshot production.acts[${a.act.id}].beats[${a.index}]`, ...(cited ? [questSource(cited.quest.id)] : [])],
  }));
  return { kind: 'beat', key: a.id, from: { node: 'acts', id: a.id }, item };
}

function questBeatPage(ctx: L2Ctx, key: string): L2Entry | null {
  const { game } = ctx;
  const docs = questDocs(game);
  const q = docs.find((x) => key.startsWith(`${rowId.quest(x.id).replace(/^quest:/, 'qbeat:')}:`));
  const b = q?.beats.find((x) => rowId.questBeat(q.id, x.id) === key);
  if (!q || !b) return null;
  const store = storyStore(game);
  const beats = questSteps(game, q, docs, actBeats(game), store);
  const at = q.beats.indexOf(b);
  const { step, scene, twins } = beats[at];
  const item = asItem(`beat ${key}`, compact({
    kind: 'beat', l1: { node: 'quests', id: key, name: b.title }, title: b.title, state: step.state, why: twins[0]?.why, position: at + 1,
    parent: compact({ kind: 'quest', key: q.id, title: q.title, word: 'Quest', summary: trunc(q.logline, 4000) }),
    steps: beats.map((x) => x.step), evidence: twins[0]?.note, scene, cast: castOf(game, q, store, b.lineIds), twins,
    gaps: twins.length ? [] : [GAP.test],
    sources: [questSource(q.id), ...(twins.length ? ['status snapshot production.acts[].beats[] (the beat that names this one)'] : [])],
  }));
  return { kind: 'beat', key, from: { node: 'quests', id: key }, item };
}

export const beatFamily: L2Family = {
  kinds: ['beat'],
  index: ({ game }) => [
    ...actBeats(game).map((a) => ({ kind: 'beat' as const, key: a.id, from: { node: 'acts', id: a.id } })),
    ...questDocs(game).flatMap((q) => q.beats.flatMap((b) => {
      const key = rowId.questBeat(q.id, b.id);
      return [
        { kind: 'beat' as const, key, from: { node: 'quests', id: key } },
        ...(game.snapshot?.production?.acts.length ? [{ kind: 'beat' as const, key, from: { node: 'acts', id: key } }] : []),
      ];
    })),
  ],
  page: (ctx, _kind, key) => {
    const all = actBeats(ctx.game);
    const a = all.find((x) => x.id === key);
    return a ? actBeatPage(ctx, a, all) : questBeatPage(ctx, key);
  },
};
