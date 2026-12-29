/** Words and numbers of the audio page. */
import type { AudioItem, Cue, Take } from '@/lib/floor/model/l2/audio';
import { normalizeState } from '@/lib/floor/states';
import { count } from '../../hall/format';
import { clock } from '../../media/format';
import { fileSize } from '../media';

/** "0.8 s", "19.6 s", "1:24": from a minute up, the time the player shows. */
export function lengthWords(s: number | undefined): string | undefined {
  if (s === undefined) return undefined;
  if (s < 59.95) return `${Number(s.toFixed(s < 1 ? 2 : 1))} s`;
  return clock(Math.max(60, s));
}

/** "−16 dB" with a real minus sign. */
export const dbWords = (v: number): string => `${v < 0 ? '\u2212' : ''}${Math.abs(Number(v.toFixed(1)))} dB`;

/** Why a sound has no measures yet or at all; nothing for one that has them. */
export const measureWords = (t: { measuring?: true; unmeasured?: true }): string | undefined =>
  (t.measuring ? 'Being measured' : t.unmeasured ? 'Can not be measured' : undefined);

/** What was measured of a take, in one line; a measure nobody took is left out. */
export function takeFacts(t: Take): string {
  return [
    lengthWords(t.durationS), t.peakDb !== undefined ? `loudest ${dbWords(t.peakDb)}` : undefined,
    t.levelDb !== undefined ? `average ${dbWords(t.levelDb)}` : undefined, measureWords(t), fileSize(t.bytes), t.origin,
  ].filter(Boolean).join(' \u00b7 ');
}

/** Files against what the production states, as a state and a sentence. */
export function cueState(c: Cue): { state: string; text: string } {
  const files = (n: number) => `${n} ${n === 1 ? 'file' : 'files'}`;
  if (c.found === undefined) return { state: 'unknown', text: c.stated ? `Not known, ${files(c.stated)} stated` : 'Not known' };
  if (!c.found) return c.plays?.length ? { state: 'n/a', text: 'No file of its own; it reuses other sounds' } : { state: 'missing', text: c.stated ? `0 of ${files(c.stated)}` : 'No file found' };
  if (c.stated === undefined || c.found === c.stated) return { state: 'done', text: files(c.found) };
  return c.found < c.stated ? { state: 'partial', text: `${c.found} of ${files(c.stated)}` } : { state: 'done', text: `${files(c.found)}, ${c.stated} stated` };
}

/** The files under one heading: what is shown, against the plan when some are missing. */
export function groupWords(shown: number, cue: Cue | undefined): string {
  return cue?.stated !== undefined && cue.found !== undefined && cue.found < cue.stated ? cueState(cue).text : `${shown} ${shown === 1 ? 'file' : 'files'}`;
}

/** The headline numbers: borrowed files and stand-ins are counted apart, so no number says more than there is. */
export function audioFigures(item: AudioItem): { label: string; value: string | number }[] {
  const own = item.takes.filter((t) => !t.shared);
  const borrowed = item.takes.length - own.length;
  // A sum over files still being measured would be too short.
  const total = own.some((t) => t.measuring || t.durationS === undefined) ? 0 : own.reduce((n, t) => n + (t.durationS ?? 0), 0);
  const lines = item.script?.length ?? 0;
  const lineOf = (state: string) => item.script?.filter((l) => (l.voice ?? 'none') === state).length ?? 0;
  return [
    ...(lines ? [{ label: 'Lines written', value: lines }, { label: 'Final voice', value: `${lineOf('final')} / ${lines}` },
      ...(lineOf('approved') ? [{ label: 'Approved, not final', value: lineOf('approved') }] : []), ...(lineOf('outdated') ? [{ label: 'Approval no longer counts', value: lineOf('outdated') }] : []),
      ...(lineOf('temporary') ? [{ label: 'Temporary voice', value: lineOf('temporary') }] : []), ...(lineOf('recorded') ? [{ label: 'Recorded, not approved', value: lineOf('recorded') }] : [])]
      : own.length ? [{ label: own.length === 1 ? 'Sound file' : 'Sound files', value: own.length }] : []),
    ...(borrowed ? [{ label: own.length ? 'Borrowed from other sounds' : 'Shared files it plays', value: borrowed }] : []),
    ...(total ? [{ label: own.length === 1 ? 'Length' : 'Length in all', value: lengthWords(total) ?? '' }] : []),
    ...(item.moments && item.moments > 1 ? [{ label: 'Moments that play it', value: item.moments }] : []),
    ...(item.design?.figures.slice(0, 5) ?? []),
  ];
}

/** Why there are more files here than the plan counts. */
export function borrowedWords(item: AudioItem): string | undefined {
  const n = item.takes.filter((t) => t.shared).length;
  if (!n) return undefined;
  return `${n === 1 ? 'One more file belongs' : `${n} more files belong`} to other sounds. They are here because this one plays them too.`.replace('They are here', n === 1 ? 'It is here' : 'They are here').replace('plays them', n === 1 ? 'plays it' : 'plays them');
}

/** What stands where the player would, when the record has no sound file: a title and why. */
export function silence(item: AudioItem): { title: string; text: string } {
  const lines = item.script?.length ?? 0;
  if (item.notSearched) return { title: 'The game folder was not searched', text: `${item.notSearched} So nobody can say here whether a sound file exists.` };
  if (item.unread) return { title: 'No sound file found', text: item.unread };
  if (item.code?.length) return { title: 'Made in code, so there is no file to play', text: 'The game builds this sound while it runs. The parts it is built from are listed below.' };
  if (item.script?.some((l) => l.voice && l.voice !== 'none')) return { title: 'No sound file to play', text: 'Some lines are recorded, but no sound file of the game is named after them.' };
  if (lines) return { title: 'Written, not recorded', text: `${lines} ${lines === 1 ? 'line is' : 'lines are'} written. No recording is in the game yet.` };
  if (item.design) {
    const d = item.design;
    const what = d.layers.length ? `${count(d.parts.length, 'part')} in ${count(d.layers.length, 'mix', 'mixes')}` : d.parts.length ? count(d.parts.length, 'sound') : 'the brief';
    return { title: 'Designed, no sound yet', text: `The design is written: ${what}. No sound file is stored for it.` };
  }
  const state = normalizeState(item.state);
  if (state === 'unknown') return { title: 'No sound file is listed', text: 'Nothing says whether it was made.' };
  if (state === 'n/a') return { title: 'No sound', text: 'It is not needed in this game.' };
  if (state === 'done' || state === 'reported' || state === 'partial') return { title: 'No sound file is listed', text: 'The production says work was done here, but names no file to play.' };
  return { title: 'No sound yet', text: 'The production lists it as work still to do.' };
}

/** The groups of the takes, in the order they first appear. */
export function groupTakes(takes: readonly Take[]): { name: string; takes: Take[] }[] {
  const out: { name: string; takes: Take[] }[] = [];
  for (const t of takes) {
    const name = t.group ?? 'Sound files';
    const g = out.find((x) => x.name === name);
    if (g) g.takes.push(t);
    else out.push({ name, takes: [t] });
  }
  return out;
}

/** The start of a long description, up to a natural break, for the headline; the whole of a short one. */
export function leadOf(text: string | undefined): string | undefined {
  if (!text || text.length <= 120) return text;
  const at = /^.{20,120}?(?=[.;:](?:\s|$)| [-\u2013\u2014] )/.exec(text)?.[0];
  return at ?? text;
}
