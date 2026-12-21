/** Words and numbers of the audio page. */
import type { AudioItem, Cue, Take } from '@/lib/floor/model/l2/audio';

/** "0.8 s", "19.6 s", "1:24". */
export function lengthWords(s: number | undefined): string | undefined {
  if (s === undefined) return undefined;
  if (s < 59.95) return `${Number(s.toFixed(s < 1 ? 2 : 1))} s`;
  return `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
}

/** "−16 dB" with a real minus sign. */
export const dbWords = (v: number): string => `${v < 0 ? '\u2212' : ''}${Math.abs(Number(v.toFixed(1)))} dB`;

export function sizeWords(bytes: number): string {
  return bytes < 1_000_000 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`;
}

/** What was measured of a take, in one line; a measure nobody took is left out. */
export function takeFacts(t: Take): string {
  return [
    lengthWords(t.durationS), t.peakDb !== undefined ? `loudest ${dbWords(t.peakDb)}` : undefined,
    t.levelDb !== undefined ? `average ${dbWords(t.levelDb)}` : undefined, sizeWords(t.bytes), t.origin,
  ].filter(Boolean).join(' \u00b7 ');
}

/** Files against what the production states, as a state and a sentence. */
export function cueState(c: Cue): { state: string; text: string } {
  const files = (n: number) => `${n} ${n === 1 ? 'file' : 'files'}`;
  if (!c.found) return c.plays?.length ? { state: 'done', text: 'No file of its own; it reuses other sounds' } : { state: 'missing', text: c.stated ? `0 of ${files(c.stated)}` : 'No file found' };
  if (c.stated === undefined || c.found === c.stated) return { state: 'done', text: files(c.found) };
  return c.found < c.stated ? { state: 'partial', text: `${c.found} of ${files(c.stated)}` } : { state: 'done', text: `${files(c.found)}, ${c.stated} stated` };
}

/** A cue's own description, short: its first sentence, without the work-order tag some start with. */
export function playWords(text: string): string {
  const t = text.replace(/^[a-z]\d+[\w-]*:\s+/, '');
  const end = /^.{12,}?[.;](?=\s)/.exec(t)?.[0].replace(/[.;]$/, '') ?? t;
  return end.charAt(0).toUpperCase() + end.slice(1);
}

/** The note as a headline sentence, without the source files it names (those are listed under Sources). */
export function introOf(note: string | undefined): string | undefined {
  if (!note) return undefined;
  const t = note.replace(/(?:,\s*)?[\w./-]+\.(?:ts|tsx|js|gd|cs|json)\b(?:\s*[:,])?/gi, '').replace(/\(\s*\)/g, '').replace(/^[\s,;:.+&]+/, '').trim();
  return !t ? undefined : t === note.trim() ? t : t.charAt(0).toUpperCase() + t.slice(1);
}

/** The files under one heading: what is shown, against the plan when some are missing. */
export function groupWords(shown: number, cue: Cue | undefined): string {
  return cue?.stated !== undefined && cue.found < cue.stated ? cueState(cue).text : `${shown} ${shown === 1 ? 'file' : 'files'}`;
}

/** What stands where the player would, when the record has no sound file: a title and why. */
export function silence(item: AudioItem): { title: string; text: string } {
  const lines = item.script?.length ?? 0;
  if (item.code?.length) return { title: 'Made in code, so there is no file to play', text: 'The game builds this sound while it runs. The parts it is built from are listed below.' };
  if (lines) return { title: 'Written, not recorded', text: `${lines} ${lines === 1 ? 'line is' : 'lines are'} written. No recording is in the game yet.` };
  if (item.design) {
    const d = item.design;
    const what = d.layers.length ? `${d.parts.length} parts in ${d.layers.length} mixes` : d.parts.length ? `${d.parts.length} sounds` : 'the brief';
    return { title: 'Designed, no sound yet', text: `The design is written: ${what}. No sound file is stored for it.` };
  }
  if (item.state === 'done' || item.state === 'partial') return { title: 'No sound file is listed', text: 'The production says work was done here, but names no file to play.' };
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
