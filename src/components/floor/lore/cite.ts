/**
 * A source string as a reader would say it: `pof/games/x/voices/rivet.md:5` becomes "Voice bible, Rivet · line 5",
 * from the role the lore document itself gives each file. The exact path stays one click away, in the Sources sheet.
 */
import type { Lore } from '@pof-std/contracts';
import { actLabel, sentence } from './words';
import { plainNote } from './plain';

export interface Cite { words: string; file: string; path: string }

const LINE = /:(\d+)(?:-(\d+))?$/;
export const fileOf = (source: string): string => (source.startsWith('status:') ? 'status' : source.replace(LINE, ''));

const stem = (file: string): string => {
  const base = (file.split('/').pop() ?? file).replace(/\.[a-z0-9]+$/i, '').replace(/[-_]+/g, ' ').trim();
  return base.replace(/\b[a-z]/g, (c) => c.toUpperCase());
};
/** The role's own name: what stands before its first colon, bracket or comma. */
const title = (role: string): string => sentence(role.split(/[:(,]/)[0].trim());

export type CiteIndex = ReadonlyMap<string, string>;
export function citeIndex(lore: Lore): CiteIndex {
  const byTitle = new Map<string, number>();
  for (const x of lore.sources) byTitle.set(title(x.role), (byTitle.get(title(x.role)) ?? 0) + 1);
  return new Map(lore.sources.map((x) => {
    const t = title(x.role);
    return [x.file, x.file === 'status' ? 'The game\u2019s status record' : (byTitle.get(t) ?? 0) > 1 ? `${t}, ${stem(x.file)}` : t];
  }));
}

export function citeOf(ix: CiteIndex, source: string): Cite {
  const file = fileOf(source);
  if (file === 'status') return { words: ix.get(file) ?? 'The game\u2019s status record', file, path: source };
  const m = LINE.exec(source);
  const at = !m ? '' : m[2] ? ` \u00B7 lines ${m[1]}\u2013${m[2]}` : ` \u00B7 line ${m[1]}`;
  return { words: (ix.get(file) ?? stem(file)) + at, file, path: source };
}

/** A quoted table row reads as its cells: the pipes are the file's formatting, not its words. */
export const quoteWords = (excerpt: string): string => (/(^|\s)\|\s/.test(excerpt) ? excerpt.replace(/^\s*\|\s*|\s*\|\s*$/g, '').replace(/\s*\|\s*/g, ' \u00B7 ') : excerpt);

/** A status excerpt lists act ids; say them as the board does. Every other excerpt is a quote and stays verbatim. */
export function excerptWords(source: string, excerpt: string, acts: ReadonlySet<string>): string {
  if (!source.startsWith('status:')) return excerpt;
  const ids = excerpt.split(/,\s*/);
  return ids.every((x) => acts.has(x)) ? ids.map((x) => actLabel(x)[1]).join(', ') : excerpt;
}

/** A builder's note without the data dump some of them end in (the board draws those numbers) and without code words. */
export function noteWords(note: string | undefined, ids?: ReadonlySet<string>): string {
  return sentence(plainNote((note ?? '').replace(/[^.;]*\{\s*"[\s\S]*$/, '').replace(/^derived:\s*/i, '').replace(/\(s\)/g, 's').trim(), ids));
}
