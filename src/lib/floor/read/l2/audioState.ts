/**
 * Why a sound stands where it does, in one plain sentence: from the production's note, the files that exist and the
 * voices of its lines. Pure. A note that gives no reason is said to give none; nothing is guessed.
 */
import type { Cue } from '@/lib/floor/model/l2/audio';
import { plainNote } from './noteWords';

const SILENT = 'The production calls it partly done and does not say what is still open.';

const RULES: readonly (readonly [RegExp, (m: RegExpMatchArray) => string])[] = [
  [/(\d+) s placeholders\b/, (m) => `Placeholders of ${m[1]} seconds stand in for the final sounds.`],
  [/(\d+) s placeholder\b/, (m) => `A placeholder of ${m[1]} seconds stands in for the final sound.`],
  [/placeholder/i, () => 'A placeholder stands in for the final sound.'],
  [/\bone shared \S+ for all (\w+)/i, (m) => `One sound serves all ${m[1]}; none has its own yet.`],
  [/\breuse\b.*\bshared\b/i, () => 'Most of these moments have no sound of their own; they play shared files at another pitch.'],
  [/\blook\.(\w+) asks(?: for)? ([^;.]+)/i, (m) => `The chosen ${m[1]} direction asks for ${m[2].trim().replace(/, ([^,]+)$/, ' and $1')}. What of that is made is not recorded.`],
  [/^one \S+ loop$/i, () => 'There is one loop so far.'],
];

/** `voices`: the sentence about the voices of its lines, when it has lines. */
export function soundWhy(state: string | undefined, note: string | undefined, cues: readonly Cue[], voices?: string): string | undefined {
  if (state === 'done' || state === undefined || state === 'na') return undefined;
  if (voices) return voices;
  if (state !== 'partial') return undefined;
  const short = cues.filter((c) => c.stated !== undefined && c.found < c.stated);
  if (short.length) return `Files are still missing: ${short.map((c) => `${c.name.toLowerCase()} ${c.found} of ${c.stated}`).join(', ')}.`;
  for (const [re, say] of RULES) { const m = note?.match(re); if (m) return say(m); }
  return plainNote(note) ? 'The production does not call it finished; its note says how far it is.' : SILENT;
}
