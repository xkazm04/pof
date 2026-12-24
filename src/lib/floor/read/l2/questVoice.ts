/**
 * Server-only: the one place that says who speaks a quest's line, whether it has a voice, and which sound file plays
 * it. The quest and beat pages, the audio page of the quest's lines and the rooms' voice columns all ask here, so
 * they cannot disagree.
 *
 * What counts, most to least: an approved take that still counts and that the game's record names is `final`; one that
 * counts and is not in the game is `approved`; an approval that no longer counts is `outdated` (`./approvedVoice`, the
 * Voice page's own rule). A take nobody approved, or a sound file
 * of the game nobody calls temporary, is `recorded`; a sound file the game's own record calls temporary (the file's
 * registration, or the voice row that names the quest: "all 23 voiced TEMP") is `temporary`; otherwise `none`.
 * A file belongs to a line when it is named after the line. When the folder could not be searched, a `none` carries why
 * (`unsearched`): it is not known, not absent.
 */
import type { StoryLine } from '@/lib/floor/model/l2/beat';
import { compact } from '../derive';
import type { FloorGame } from '../game';
import { resolveGameFile } from '../places';
import { takeKey, voiceTakes } from '../sources';
import { approvedVoices, type ApprovedVoice } from './approvedVoice';
import { soundStem } from './audioCues';
import { soundFacts, soundShown } from './audioMeasure';
import { soundFiles, soundGaps } from './audioSources';
import { registeredMedia, type RegisteredMedia } from './media';
import { characterRow, questDocs } from './questDocs';

export type VoiceState = 'final' | 'approved' | 'outdated' | 'recorded' | 'temporary' | 'none';

export interface LineVoice {
  state: VoiceState;
  takes: number;
  approved: number;
  /** For an approved take: what to tell the owner (`./approvedVoice`). */
  note?: string;
  unplaced?: true;
  fix?: true;
  /** The sound file that plays the line (media route path). */
  file?: string;
  /** No file was found, and this is why that proves nothing. */
  unsearched?: string;
}

export interface QuestSpeaker { name: string; /** The Characters row, when there is one. */ character?: string }

export interface QuestVoices {
  line(questId: string, lineId: string): LineVoice;
  /** A line's speaker by the quest's own cast, then the Characters room; the bare id in words when neither knows it. */
  speaker(questId: string, speakerId: string): QuestSpeaker;
}

const words = (id: string): string => { const t = id.replace(/[_-]+/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };

/** Whether a row's name ("Quest 1 collect-call (23 lines)") names this quest: its whole id, not a part of a longer one. */
export const namesQuest = (name: string, questId: string): boolean =>
  new RegExp(`(?<![\\w-])${questId.replace(/[^\w-]/g, '\\$&')}(?![\\w-])`, 'i').test(name);

export interface Speakers {
  speaker(questId: string, speakerId: string): QuestSpeaker;
  /** Every id a quest or the Characters room uses for this character. */
  idsOf(character: string): string[];
}

/** Who speaks: the one place where a quest's own id for a character meets the Characters room. */
export function speakersOf(game: FloorGame, docs = questDocs(game)): Speakers {
  const cast = new Map(docs.map((q) => [q.id, q.characters]));
  return {
    speaker: (questId, speakerId) => {
      const c = cast.get(questId)?.find((x) => x.id === speakerId);
      const row = characterRow(game, c ?? { id: speakerId, name: speakerId });
      return compact({ name: c?.name ?? row?.name ?? words(speakerId), character: row?.id }) as QuestSpeaker;
    },
    idsOf: (character) => [...new Set([character, ...docs.flatMap((q) => q.characters).filter((c) => characterRow(game, c)?.id === character).map((c) => c.id)])],
  };
}

export function questVoices(game: FloorGame, all: readonly RegisteredMedia[] = registeredMedia(game)): QuestVoices {
  const takes = voiceTakes(game);
  const approval = approvedVoices(game);
  const gaps = soundGaps(game);
  const unsearched = gaps.notSearched ?? gaps.unread;
  const files = new Map(soundFiles(game).map((f) => [soundStem(f), f]));
  const filed = new Map<string, RegisteredMedia>();
  for (const m of all) if (m.media.type === 'audio' && /\/audio\/voice\//.test(m.media.from ?? '')) filed.set(soundStem(m.media.from), m);
  const voiceRows = (game.snapshot?.production?.inventory ?? []).filter((g) => g.kind === 'voice').flatMap((g) => g.items);
  const tempQuest = (questId: string): boolean =>
    voiceRows.some((it) => namesQuest(it.name, questId) && /\btemp(orary)?\b/i.test(it.note ?? ''));
  return {
    line: (questId, lineId) => {
      const t = takes.get(takeKey(questId, lineId));
      const stem = lineId.toLowerCase();
      const m = filed.get(stem);
      const file = files.get(stem) ?? m?.path;
      const said: ApprovedVoice | undefined = !t?.ok ? undefined : approval ? approval(questId, lineId) : { state: 'final', note: 'Final voice' };
      const state: VoiceState = said?.state ?? (t?.n ? 'recorded' : !file ? 'none' : m?.media.temp || tempQuest(questId) ? 'temporary' : 'recorded');
      return compact({ state, takes: t?.n ?? 0, approved: t?.ok ?? 0, note: said?.note, unplaced: said?.unplaced, fix: said?.fix, file, unsearched: state === 'none' ? unsearched : undefined }) as LineVoice;
    },
    speaker: speakersOf(game).speaker,
  };
}

/** What plays a line, with its length and waveform, or that they are being measured or can not be. */
export function lineSound(game: FloorGame, file: string | undefined): StoryLine['sound'] {
  if (!file) return undefined;
  const at = resolveGameFile(game.id, file, { gameRoot: game.root });
  if (!at.ok) return { path: file };
  const known = soundShown(soundFacts(game.id, at.data.abs));
  return { path: file, ...('peaks' in known ? { durationS: known.durationS, peaks: known.peaks } : known) };
}

export interface VoiceCount { lines: number; final: number; approved: number; /** Of `approved`: whether the game has them is not known. */ unplaced?: number; outdated: number; recorded: number; temporary: number; none: number; unsearched?: string }

export function countVoices(list: readonly { state: VoiceState; unsearched?: string; unplaced?: true }[]): VoiceCount {
  const n = (s: VoiceState) => list.filter((x) => x.state === s).length;
  const unsearched = list.find((x) => x.state === 'none' && x.unsearched)?.unsearched;
  const unplaced = list.filter((x) => x.unplaced).length;
  return { lines: list.length, final: n('final'), approved: n('approved'), ...(unplaced ? { unplaced } : {}), outdated: n('outdated'), recorded: n('recorded'), temporary: n('temporary'), none: n('none'), ...(unsearched ? { unsearched } : {}) };
}

/** How far a set of lines is with its voices: the state and the sentence beside it. */
export function voiceProgress(c: VoiceCount): { state: 'done' | 'partial' | 'missing' | 'n/a' | 'unknown'; text: string } {
  if (!c.lines) return { state: 'n/a', text: 'No line is written.' };
  const all = `${c.lines} ${c.lines === 1 ? 'line' : 'lines'}`;
  if (c.final === c.lines) return { state: 'done', text: `${all}, all with a final voice.` };
  const waiting = c.approved - (c.unplaced ?? 0);
  const approvals = [
    waiting ? `${waiting} approved and not in the game yet` : '', c.unplaced ? `${c.unplaced} approved, not known whether in the game` : '',
    c.outdated ? `${c.outdated} with an approval that no longer counts` : '',
  ];
  if (c.none && c.unsearched) {
    const known = [c.final ? `${c.final} final` : '', ...approvals, c.recorded ? `${c.recorded} recorded and not approved` : '', c.temporary ? `${c.temporary} temporary` : ''].filter(Boolean).join(', ');
    const which = c.none === c.lines ? 'they are' : `${c.none} of them ${c.none === 1 ? 'is' : 'are'}`;
    return { state: 'unknown', text: `${all}${known ? `: ${known}` : ''}. Whether ${which} recorded is not known. ${c.unsearched}` };
  }
  if (c.none === c.lines) return { state: 'missing', text: `${all}, none recorded yet.` };
  const parts = [c.temporary ? `${c.temporary} temporary` : '', ...approvals, c.recorded ? `${c.recorded} recorded and not approved` : '', c.none ? `${c.none} not recorded` : '', `${c.final} final`].filter(Boolean);
  return { state: 'partial', text: `${all}: ${parts.join(', ')}.` };
}

