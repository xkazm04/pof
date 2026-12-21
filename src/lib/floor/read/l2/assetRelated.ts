/**
 * Which files belong with a picture, decided by file names and by the words the production's own note uses (pure, no
 * disk). A numbered file belongs to its numbers (`arc_0..2`); a longer name of the same stem is another version
 * (`sedan` -> `sedan_d1`); the same name in a neighbour folder is the same picture at another size or colour; and a
 * note that lists parts ("arc, core, creep, scorch") names the files that carry those words.
 */
import path from 'node:path';

export interface Related { numbered: string[]; versions: string[]; named: string[] }

const stemOf = (file: string): string => path.posix.basename(file).replace(/\.[a-z0-9]+$/i, '').toLowerCase();
const tokens = (stem: string): string[] => stem.split(/[_\-\s.]+/).filter(Boolean);
const single = (w: string): string => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w);

/** `arc_10` -> { base: 'arc', n: 10 }; a name without a trailing number has none. */
export function numbered(stem: string): { base: string; n?: number } {
  const m = /^(.*?[a-z_-])[_-]?(\d{1,3})$/.exec(stem);
  return m ? { base: m[1].replace(/[_-]+$/, ''), n: Number(m[2]) } : { base: stem };
}

const wordsOf = (text: string): Set<string> => new Set((text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter((w) => w.length > 1).map(single));

/** The file names a note's `prefix_*` patterns ask for. */
const globs = (text: string): string[] => [...text.toLowerCase().matchAll(/\b([a-z][a-z0-9_]*_)\*/g)].map((m) => m[1]);

function namedBy(own: string, stems: string[], name: string, note: string): Set<string> {
  const out = new Set<string>();
  const words = wordsOf(note);
  const base = numbered(own).base;
  const mine = tokens(base);
  const has = (t: string) => words.has(single(t));
  for (const g of globs(note)) for (const s of stems) if (s.startsWith(g)) out.add(s);
  // One part of the name swapped for a word of the note ("car / pickup / van wrecks": cruiser_wreck -> van_wreck);
  // a shared last word the note uses lets the first part be anything ("every car has d1 + d2").
  const lastNamed = mine.length > 1 && has(mine[mine.length - 1]);
  const swapped = stems.filter((s) => {
    const t = tokens(s);
    if (t.length !== mine.length) return false;
    const diff = t.flatMap((x, i) => (x === mine[i] ? [] : [i]));
    if (diff.length !== 1) return false;
    return has(t[diff[0]]) || (lastNamed && diff[0] < t.length - 1);
  });
  for (const s of swapped) out.add(s);
  // The same first word, and another word the note uses (`dent_wake`: "lane cap, skid, scuff, puff").
  if (mine.length > 1) for (const s of stems) { const t = tokens(s); if (t[0] === mine[0] && t.slice(1).some(has)) out.add(s); }
  // Every word of the file is in the note ("+ digits" beside hud: hud_digits; "scrap 0-3, magnet": magnet).
  if (!swapped.length) for (const s of stems) { const t = tokens(numbered(s).base); if (t.length && t.every(has)) out.add(s); }
  // The item's own name lists several things ("Smoke and sparks", "catwalk and cage mesh").
  const title = wordsOf(name);
  for (const s of stems) {
    const k = numbered(s);
    const t = tokens(k.base);
    if (t.every((x) => title.has(single(x))) && (t.length > 1 || k.n !== undefined)) out.add(s);
  }
  return out;
}

export function relatedFiles(pic: string, folder: { here: readonly string[]; near: readonly string[] }, name = '', note = ''): Related {
  const own = stemOf(pic);
  const others = folder.here.filter((f) => f !== pic);
  const self = numbered(own);
  const set = self.n === undefined ? [] : folder.here.filter((f) => { const k = numbered(stemOf(f)); return k.n !== undefined && k.base === self.base; });
  const inNumbers = new Set(set.length > 1 ? set : []);
  const isVersion = (f: string) => { const s = stemOf(f); return s.startsWith(`${own}_`) || s.startsWith(`${own}-`); };
  const versions = [
    ...others.filter((f) => !inNumbers.has(f) && isVersion(f)),
    ...folder.near.filter((f) => stemOf(f) === own),
  ];
  const taken = new Set([...inNumbers, ...versions, pic]);
  const names = namedBy(own, others.map(stemOf), name, note);
  return {
    numbered: [...inNumbers],
    versions,
    named: others.filter((f) => !taken.has(f) && names.has(stemOf(f))),
  };
}
