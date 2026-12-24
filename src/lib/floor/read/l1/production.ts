/**
 * L1 collections from the agent-written production parts and the voice store (WP-S2, closing the live-data gaps
 * against the approved prototype):
 *
 *  - Economy rows: `production.economy` (`setProduction`), the ledger's items beside the decision cards, each with the
 *    sentence it is read from. A value only when the item states one; the ledger says "Not stated" otherwise.
 *  - Achievements: `production.achievements`, one row per achievement with its stages (icon, conditions, implemented,
 *    difficulty) as columns; a stage the agent did not grade is `unknown`, never `missing`, and `implemented` is done
 *    only when proven (`achievementProof`).
 *  - Dialogue: one row per voice line (`voice_lines`), with written / its voice (`l2/questVoice`) / speaker voice
 *    cast (`voice_voices`). The rooms package reads it as the Quests room's merged guest (Dialogue lines view).
 *
 * Ported from `derivations/l1/stage-l1.mjs` (`achievementsRtai`, `dialogueRtai`) and the staged economy rows, made
 * generic: every rule reads a data shape, never a game id.
 */
import type { AchievementsPart, CoverageState, EconomyEntry, StatusSnapshot } from '@pof-std/contracts';
import type { FloorL0Area, FloorL1, L1Coverage, Row } from '@/lib/floor/types';
import { compact, tally, trunc } from '../derive';
import type { FloorGame } from '../game';
import { goneNote, rowPicture } from './pictures';
import { questVoices, type VoiceState } from '../l2/questVoice';
import { proofReader, proofWords } from '../claims';
import { achievementProof } from '@/lib/game-status/proof';
import { voiceCoverage, voiceLines, voicesByCharacter } from '../sources';
import { F } from './snapshot';

type L1 = FloorL1;
type Prod = NonNullable<StatusSnapshot['production']>;

/* ------------------------------------------------------------ economy */

const KIND_WORD: Readonly<Record<EconomyEntry['kind'], string>> = { currency: 'currency', source: 'source', sink: 'sink', converter: 'converter', flow: 'flow' };

/** The economy rows of `production.economy`: what the ledger and the economy L2 pages read. */
export function economyRows(prod: Prod | undefined): Row[] {
  const eco = prod?.economy ?? [];
  const name = new Map(eco.map((e) => [e.id, e.name]));
  return eco.map((e) => {
    const link = e.into ?? e.from;
    const where = e.kind === 'currency' ? e.mode : link ? name.get(link)?.toLowerCase() : e.mode;
    return compact({
      id: e.id, name: e.name, subtitle: [KIND_WORD[e.kind], where].filter(Boolean).join(' \u00B7 '),
      // `derived` = read out of a decision's sentence (the ledger says "from <decision>"); otherwise the agent's reading.
      basis: e.decision ? 'derived' : 'agent', ecoKind: e.kind, state: e.state, value: e.value,
      valueNote: e.valueNote ?? (e.value === undefined ? 'No source states a value.' : undefined), valueSource: e.valueSource,
      mode: e.mode, into: e.into, from: e.from, decision: e.decision, stateNote: e.stateNote, rungs: e.rungs,
      quote: e.quote, source: e.source, coverage: {},
    }) as Row;
  });
}

/** The economy decision room with the written items as its rows (the cards stay the decisions). */
export function withEconomyRows(c: L1, prod: Prod | undefined): L1 {
  const rows = economyRows(prod);
  if (!rows.length) return c;
  const valued = rows.filter((r) => r.value !== undefined).length;
  return {
    ...c,
    rows: [...c.rows, ...rows],
    source: `${c.source.replace(/\.$/, '')}, and the economy items in its status record${prod?.by ? `, written by ${prod.by}` : ''}.`,
    derivedNote: `The ${rows.length} economy items are read out of the decision cards' own sentences and the game's files (quoted on each). Only a value a source states is shown (${valued} of ${rows.length}); the rest stay empty with a reason.`,
  };
}

/* ------------------------------------------------------------ achievements */

const COV: Readonly<Record<CoverageState, L1Coverage>> = { done: 'done', partial: 'partial', todo: 'missing', na: 'n/a' };

/** The Achievements room from `production.achievements`, or null when none are written. */
export function achievementsCollection(game: FloorGame, part: AchievementsPart | undefined, area: FloorL0Area | undefined): L1 | null {
  if (!part) return null;
  const b = part.basis;
  const file = proofReader(game);
  // Built reads done only when proven; a report without its file is reported done, and the row says why.
  const built = (a: AchievementsPart['items'][number]): L1Coverage => (a.stages.implemented === 'done' && !achievementProof(a, file).proven ? 'reported' : COV[a.stages.implemented]);
  const rows = part.items.map((a) => compact({
    detail: a.stages.implemented === 'done' ? { implemented: trunc(`Reported built. ${proofWords({ state: 'done', proof: a.proof }, file)}`, 4000) ?? '' } : undefined,
    id: a.id, name: a.name, subtitle: a.description, ...rowPicture(game, a.image), block: a.block, hidden: a.hidden, missable: a.missable,
    stat: a.stat?.id, goal: a.stat?.goal, trigger: a.trigger, iconBrief: a.iconBrief,
    coverage: { icon: COV[a.stages.icon], conditions: COV[a.stages.conditions], difficulty: a.stages.difficulty ? COV[a.stages.difficulty] : 'unknown', implemented: built(a) },
  }) as Row);
  const graded = part.items.some((a) => a.stages.difficulty);
  const note = goneNote(game, part.items.map((a) => a.image), rows);
  return {
    gameId: game.id, node: 'achievements', title: area?.label ?? 'Achievements', real: true, kindHint: 'table',
    source: `The achievements in the game's status record, read from ${part.source}`,
    rows, ...(note ? { note } : {}),
    facets: [
      F('icon', 'Icon designed', b.icon, { measured: true }),
      F('conditions', 'Conditions', b.conditions, { measured: true }),
      F('difficulty', 'Difficulty', b.difficulty ?? 'unknown: no source grades an achievement\'s difficulty', { measured: graded }),
      F('implemented', 'Implemented', b.implemented, { measured: true }),
    ],
    facts: [
      { label: 'achievements authored', value: rows.length, source: part.source },
      ...(part.planned ? [{ label: `planned${part.planned.decision ? ` (decision ${part.planned.decision})` : ''}`, value: part.planned.value, source: part.planned.source, ...(part.planned.quote ? { note: part.planned.quote } : {}) }] : []),
    ],
  };
}

/* ------------------------------------------------------------ dialogue */


const VOICE_WORDS: Readonly<Record<VoiceState, string>> = { final: 'Final voice, in the game.', approved: 'Approved, not in the game yet.', outdated: 'Needs a new recording.', recorded: 'Recorded, not approved yet.', temporary: 'It plays a temporary voice, not the final one.', none: 'Not recorded yet.' };

/** One row per voice line: the Quests room's Dialogue lines view. Null when the game has no lines. */
export function dialogueCollection(game: FloorGame, title = 'Dialogue and voice'): L1 | null {
  const lines = voiceLines(game);
  if (!lines.length) return null;
  const said = questVoices(game);
  const voices = voicesByCharacter(game);
  // Two quests may use one line id: such a row is addressed by its quest too, so opening one never opens both.
  const uses = tally(lines, (l) => l.lineId);
  const rows = lines.map((l) => {
    const text = l.text ?? undefined;
    const who = said.speaker(l.questId, l.speaker);
    const voice = said.line(l.questId, l.lineId);
    const name = text ? (text.length > 90 ? `${text.slice(0, 89).trimEnd()}\u2026` : text) : l.lineId;
    return compact({
      id: uses[l.lineId] > 1 ? `${l.questId}:${l.lineId}` : l.lineId, name, subtitle: [who.name, l.beatTitle].filter(Boolean).join(' \u00B7 '),
      speaker: who.character ?? l.speaker, lineClass: l.lineClass ?? undefined, quest: l.questId, beat: l.beatTitle ?? undefined, text: trunc(text, 4000),
      takes: voice.takes || undefined, detail: { voiced: voice.unsearched ? `Whether it is recorded is not known. ${voice.unsearched}` : voice.note ? `${voice.note}.` : VOICE_WORDS[voice.state] },
      coverage: { written: text ? 'done' : 'missing', voiced: voice.state === 'final' ? 'done' : voice.unsearched ? 'unknown' : voice.state === 'none' ? 'missing' : 'partial', speakerCast: voiceCoverage({ ...voices.get(who.character ?? l.speaker), ...voices.get(l.speaker) }) },
    }) as Row;
  });
  return {
    gameId: game.id, node: 'dialogue', title, real: true, kindHint: 'table',
    source: 'The voice store: the game\'s lines, their takes and the voices cast for them.',
    rows,
    facets: [
      F('written', 'Written', 'real: the line has its words in the voice store', { measured: true }),
      F('voiced', 'Final voice', `real: the line's takes in the voice store and its sound file in the game (${rows.filter((r) => r.coverage.voiced === 'done').length} of ${rows.length} lines have an approved take that is in the game; an approval that is not in the game or no longer counts, a recording nobody approved or a temporary voice is partial)`, { measured: true }),
      F('speakerCast', 'Speaker voice cast', 'real: the voice store (the speaker\'s voice is cast: done; only candidates: partial; none: missing)', { measured: true }),
    ],
    note: 'Dialogue and voice are part of Quests.',
  };
}
