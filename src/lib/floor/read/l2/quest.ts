/**
 * Server-only: the `quest` pages, one per quest package of the game's quest ledger, and the story joins the act map
 * and the beat pages share (`questDocs`, `sceneOf`, `castOf`, `citedBeats`). Joins are stated by the sources, never
 * guessed: a line belongs to a beat because the package lists its id there; an act beat and a quest beat are the same
 * moment as `questCite.ts` says; a speaker is a character of the Characters room when the ids or the full names are equal.
 */
import { existsSync } from 'node:fs';
import type { QuestBeat, QuestPackage } from '@/lib/games/gtai-quest/types';
import type { Scene, StoryCast, StoryLine, StoryStep, Twin } from '@/lib/floor/model/l2/beat';
import { claimState, claimWords, proofReader } from '../claims';
import { compact, rowId, trunc } from '../derive';
import type { FloorGame } from '../game';
import { normalizeState, rollupCoverage } from '@/lib/floor/states';
import { faceOf } from './face';
import { questLedger, voiceCoverage, voicesByCharacter } from '../sources';
import { asItem, type L2Ctx, type L2Entry } from './entry';
import type { L2Family } from './family';
import { noteWords } from './recordNote';
import { characterRow, questDocs, questSource, type Prod } from './questDocs';
import { questProduction } from './questProduction';
import { unreadablePage } from './questUnreadable';
import { copyWords, fileWords, letThrough, STORY_CHECK, warningsOf } from './questVerdictWords';
import { countVoices, lineSound, questVoices, type QuestVoices } from './questVoice';
import { actBeats, beatKey, citations, type ActBeat } from './questCite';
import { playedStep } from './questPlayed';
import { findingNames, findingRows } from './questFindings';

export { actBeats, citedBeat, type ActBeat } from './questCite';
export { noteWords } from './recordNote';
export { characterRow, questDocs, questSource } from './questDocs';

export interface StoryStore { voices: QuestVoices; cast: ReturnType<typeof voicesByCharacter> }

/** Recordings and voices, read once per page. */
export function storyStore(game: FloorGame): StoryStore {
  return { voices: questVoices(game), cast: voicesByCharacter(game) };
}

export function sceneOf(game: FloorGame, q: QuestPackage, b: QuestBeat, store: StoryStore): Scene {
  const byId = new Map(q.lines.map((l) => [l.id, l]));
  const save = q.autosavePoints?.find((a) => a.beat === b.id);
  const lines = b.lineIds.flatMap((id): StoryLine[] => {
    const l = byId.get(id);
    if (!l) return [];
    const v = store.voices.line(q.id, id);
    return [compact({
      id, speaker: store.voices.speaker(q.id, l.speaker).name, text: trunc(l.text, 4000) ?? id,
      bark: l.when?.length ? true : undefined, when: l.when?.length ? l.when.map(whenWords) : undefined,
      voice: v.unsearched ? 'unknown' : v.state, voiceNote: v.note, voiceFix: v.fix, takes: v.takes, sound: lineSound(game, v.file),
    }) as StoryLine];
  });
  return compact({
    summary: trunc(b.summary, 4000),
    objective: compact({ verb: b.objective.verb, target: trunc(b.objective.target, 600), location: trunc(b.objective.location, 600), seconds: b.objective.durationS }),
    lines, checkpoint: save ? { at: save.at, why: save.why } : undefined,
  }) as Scene;
}

/** `heat-dropping` -> "heat dropping", `weapon:gloria` -> "weapon: gloria". */
const whenWords = (t: string): string => t.replace(/:(?=\w)/, ': ').replace(/-/g, ' ');

/** The quest's characters; with `scene`, only the ones speaking in it. */
export function castOf(game: FloorGame, q: QuestPackage, store: StoryStore, lineIds?: readonly string[]): StoryCast[] {
  const said = new Map<string, number>();
  for (const l of q.lines) if (!lineIds || lineIds.includes(l.id)) said.set(l.speaker, (said.get(l.speaker) ?? 0) + 1);
  return q.characters.filter((c) => !lineIds || said.has(c.id)).map((c) => {
    const row = characterRow(game, c);
    return compact({
      id: c.id, name: c.name, role: c.role, character: row?.id, ...(row ? faceOf(game, row.image) : {}),
      lines: said.get(c.id), voice: said.has(c.id) ? voiceCoverage({ ...store.cast.get(row?.id ?? c.id), ...store.cast.get(c.id) }) : undefined, note: trunc(c.designNote, 600),
    }) as StoryCast;
  });
}

const voiced = (s: Scene): number => s.lines.filter((l) => l.voice !== 'none' && l.voice !== 'unknown').length;

/** The act beats that name this quest beat: the proof of whether it is in the game. */
export function twinsOf(game: FloorGame, docs: readonly QuestPackage[], acts: readonly ActBeat[], questId: string, beatId: string): Twin[] {
  const read = proofReader(game);
  return (citations(game, docs, acts).get(beatKey(questId, beatId)) ?? []).map((a) => compact({
    kind: 'beat' as const, key: a.id, title: a.beat.label, where: a.act.label, state: claimState(a.beat, read),
    why: claimState(a.beat, read) === 'reported' ? claimWords(a.beat, read) : undefined, note: trunc(noteWords(a.beat.note, docs), 4000),
  }) as Twin);
}

/** A quest's beats as rail steps. A beat's state is the act beat that proves it; with none, nothing measures it. */
export function questSteps(game: FloorGame, q: QuestPackage, docs: readonly QuestPackage[], acts: readonly ActBeat[], store: StoryStore): { step: StoryStep; scene: Scene; twins: Twin[] }[] {
  return q.beats.map((b) => {
    const scene = sceneOf(game, q, b, store);
    const twins = twinsOf(game, docs, acts, q.id, b.id);
    const step = compact({ key: rowId.questBeat(q.id, b.id), title: b.title, state: twins[0]?.state ?? 'unknown', lines: scene.lines.length, voiced: voiced(scene), place: scene.objective?.location }) as StoryStep;
    return { step, scene, twins };
  });
}

function questPage(ctx: L2Ctx, id: string): L2Entry | null {
  const { game } = ctx;
  const docs = questDocs(game);
  const q = docs.find((x) => x.id === id);
  const row = questLedger(game)?.quests.find((x) => x.questId === id);
  if (!q) return row && !row.snapshot.plan.parsed ? unreadablePage(game, row) : null;
  const store = storyStore(game);
  const acts = actBeats(game);
  const beats = questSteps(game, q, docs, acts, store);
  const act = game.snapshot?.production?.acts.find((a) => a.id.replace(/-/g, '') === q.act.replace(/-/g, ''));
  // The quest's own lines, not the beats': a line may stand in no beat or in two.
  const counted = countVoices(q.lines.map((l) => store.voices.line(q.id, l.id)));
  const production = questProduction(row, counted, playedStep(game, id, docs, acts));
  const voice = { lines: counted.lines, final: counted.final, approved: counted.approved, outdated: counted.outdated, recorded: counted.recorded, temporary: counted.temporary, none: counted.none };
  const open = production.find((s) => s.state !== 'done' && s.state !== 'n/a');
  const names = findingNames(q, docs);
  const blockers = (row?.verdict?.guards ?? []).filter((g) => row?.verdict?.blockedBy.includes(g.guard))
    .map((g) => ({ title: `Did not pass: ${STORY_CHECK[g.guard] ?? g.guard}`, rows: findingRows(g.findings.filter((f) => f.severity === 'error'), names) }));
  // The heading says only what stops it; why a check was let through stands beside the list.
  const stops = open?.key === 'guards' && blockers.length
    ? `Did not pass: ${blockers.map((b) => b.title.replace('Did not pass: ', '')).join('; ')}.`
    : open?.detail?.split(' Let through with a written reason')[0];
  const zones = [...new Set(beats.map((b) => b.step.place).filter(Boolean))];
  const item = asItem(`quest ${id}`, compact({
    kind: 'quest', l1: { node: 'quests', id: rowId.quest(id), name: q.title }, title: q.title,
    copy: row ? copyWords(row.snapshot.origin, !!game.root && existsSync(game.root)) : undefined, state: rollupCoverage(production.map((x) => normalizeState(x.state))),
    act: { id: q.act, title: act?.label ?? q.act.replace(/^act-?(\d+)$/, 'Act $1'), ...(act ? { key: rowId.act(act.id) } : {}) },
    logline: trunc(q.logline, 4000), goal: trunc(q.goal, 4000), why: trunc(q.whyNotFiller, 4000), approval: trunc(q.provenance.ownerNotes, 4000),
    beats, cast: castOf(game, q, store), production, places: zones,
    voice,
    reward: { cash: q.reward.cash, unlocks: q.reward.unlocks.map((u) => { const [type, ...rest] = u.split(':'); return { type: rest.length ? type : 'unlock', name: (rest.join(':') || u).replace(/-/g, ' ') }; }) },
    challenge: { minutes: q.difficulty.minutes, enemies: q.difficulty.enemyCount, waves: q.difficulty.enemyWaves, heatPeak: q.difficulty.heatPeak, fails: q.difficulty.failStates.map(String) },
    systems: q.mechanics.map((m) => ({ name: m.name, isNew: m.status === 'new', summary: m.summary })),
    blockers, warnings: warningsOf(row?.verdict, names),
    allowed: letThrough(row?.verdict, row?.snapshot.guards.overrides ?? []).map((t) => compact({ title: t.title, detail: trunc(`Let through with a written reason: ${t.reason}`, 600) })),
    next: open ? compact({ label: open.label, detail: stops }) : undefined,
    links: act ? [{ kind: 'questmap', key: rowId.act(act.id), desc: 'The act it belongs to' }] : undefined,
    sources: [row?.snapshot.origin.from === 'game' ? fileWords(row.snapshot.origin) : questSource(id), 'quest step acceptance (the quest ledger)', 'voice_lines, voice_takes, voice_voices'],
  }));
  return { kind: 'quest', key: id, from: { node: 'quests', id: rowId.quest(id) }, item };
}

export const questFamily: L2Family = {
  kinds: ['quest'],
  // The quest's row stands in the Quests room and, in a game with acts, in its act: both open the page.
  // Every quest of the ledger, so the row of one that can not be read opens too.
  index: ({ game }) => (questLedger(game)?.quests ?? []).flatMap(({ questId: id }) => [
    { kind: 'quest' as const, key: id, from: { node: 'quests', id: rowId.quest(id) } },
    ...(game.snapshot?.production?.acts.length ? [{ kind: 'quest' as const, key: id, from: { node: 'acts', id: rowId.quest(id) } }] : []),
  ]),
  page: (ctx, _kind, key) => questPage(ctx, key),
};
