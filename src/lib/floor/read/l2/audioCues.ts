/**
 * What an inventory note says about its sound files, as cues (pure text, no disk). The production writes notes such as
 * "pistol x4, rifle x3 files; shot_* cues re-pitched", "ui_click/confirm/back x2 each" or "radio_loop_1-3": a name,
 * sometimes with how many files there should be. A plain word is a cue only when a count follows it, so prose
 * ("none for docks") never claims a file.
 */
import path from 'node:path';

export interface NoteCue {
  /** The start of the file names (`pistol`, `radio_loop`). */
  stem: string;
  /** How many files the note says there are. */
  stated?: number;
  /** Written `name_*`, or a list that ends in "...". */
  open?: boolean;
}

/** `impact_metal_02.wav` -> `impact_metal`. */
export const soundBase = (file: string): string => path.posix.basename(file).replace(/\.[a-z0-9]+$/i, '').replace(/[_-]?\d{1,3}$/, '').toLowerCase();
export const soundStem = (file: string): string => path.posix.basename(file).replace(/\.[a-z0-9]+$/i, '').toLowerCase();

const FILE = /[\w./-]+\.(json|ts|tsx|js|gd|cs|md|wav|ogg|mp3)\b/gi;

/** File names the note mentions (`prologue_lines.json`, `src/audio/score.ts`). */
export const filesInNote = (note: string): string[] => [...note.matchAll(FILE)].map((m) => m[0]);

export function cuesInNote(note: string): NoteCue[] {
  const text = note.replace(FILE, ' ').toLowerCase();
  const out: NoteCue[] = [];
  const add = (c: NoteCue) => { if (c.stem.length > 1 && !out.some((x) => x.stem === c.stem)) out.push(c); };
  const re = /([a-z][a-z0-9]*(?:_[a-z0-9]+)*)(_\*)?((?:\/[a-z][a-z0-9_]*)*)(-\d+)?(\.\.\.)?(?:\s*x\s?(\d+)\b)?/g;
  for (const m of text.matchAll(re)) {
    const [, word, star, list, upTo, more, times] = m;
    const stated = times ? Number(times) : undefined;
    const range = upTo ? /^(.*?)_(\d+)$/.exec(word) : null;
    if (range) { add({ stem: range[1], stated: Number(upTo?.slice(1)) - Number(range[2]) + 1 }); continue; }
    if (star) { add({ stem: word, open: true }); continue; }
    if (!word.includes('_') && stated === undefined) continue;
    const bare = word.replace(/_\d+$/, '');
    add({ stem: bare, ...(stated !== undefined ? { stated } : {}) });
    const at = bare.lastIndexOf('_');
    if (list && at > 0) {
      const prefix = bare.slice(0, at + 1);
      for (const x of list.split('/').filter(Boolean)) add({ stem: prefix + x, ...(stated !== undefined ? { stated } : {}) });
      if (more) add({ stem: prefix.slice(0, -1), open: true });
    }
  }
  return out;
}

/** True when a file belongs to a cue: its name is the stem, or continues it. */
export function inCue(cue: NoteCue, file: string): boolean {
  const base = soundBase(file);
  return cue.open ? base.startsWith(`${cue.stem}_`) : base === cue.stem || base.startsWith(`${cue.stem}_`) || soundStem(file) === cue.stem;
}
