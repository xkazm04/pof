/**
 * The game's stored words made readable (pure; ROUND2 rule 4): a name, a note or a quote that carries a code name, a
 * path or a command is shown without that part. What counts as such a word is decided in one place for the whole
 * Floor Plan (`internalWords`). Nothing is reworded and the stored text never changes; it stays whole under Sources.
 * `ids` are the ids of the game's records, by which `metro-cop` is known for a code name.
 */
import { internalWords, isInternalWording, readable, type KnownIds } from './internalWords';

const BRACKET = /\s*[([][^()[\]]*[)\]]/g;
const upper = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
const says = (t: string) => /[a-z]{3}/i.test(t);

/**
 * A row's name: "turf_a's gang (unnamed placeholder faction)" says in its bracket what the code word stands for, so
 * the bracket is the name; "The city (district_01, the one built district)" only loses the code word.
 */
export function plainName(name: string): string {
  if (!isInternalWording(name)) return name;
  let out = name.replace(/([\w-]+)(?:['\u2019]s\s+\w+)?\s*\(([^()]+)\)/g, (all, word: string, gloss: string) => (isInternalWording(word) && !isInternalWording(gloss) ? gloss : all));
  out = out.replace(/\(([^()]+)\)/g, (all, inner: string) => {
    const kept = inner.split(/,\s*/).filter((x) => !isInternalWording(x));
    return kept.length ? `(${kept.join(', ')})` : '';
  });
  for (const w of internalWords(out)) out = out.replace(w, '');
  out = out.replace(/\s{2,}/g, ' ').trim();
  return says(out) ? upper(out) : name;
}

/** A note, clause by clause: the clause that needs a code word goes, the others stay. '' when nothing is left. */
export function plainNote(note: string, ids?: KnownIds): string {
  if (!isInternalWording(note, ids)) return note;
  const kept = note.split(/;\s+/).map((x) => readable(x, ids)?.trim()).filter((x): x is string => !!x);
  return kept.map((x, i) => (i && !/^[A-Z][a-z]*[A-Z]|^[A-Z]{2}/.test(x) && !/[.!?]$/.test(kept[i - 1]) ? x.charAt(0).toLowerCase() + x.slice(1) : x)).reduce((a, x, i) => (i ? `${a}${/[.!?]$/.test(a) ? ' ' : '; '}${x}` : x), '');
}

/**
 * A quote: what is left out is marked with an ellipsis, as in any quotation. Null when no words are left; the
 * document's own passage is then read under Sources.
 */
export function plainQuote(raw: string, ids?: KnownIds): string | null {
  const text = raw.replace(/\bid:\s*`?[\w-]+`?(?:\s*\u00B7)?/g, '\u2026');
  if (!isInternalWording(text, ids)) return text;
  const cells = text.includes(' \u00B7 ');
  const label = /^[\w-]+(?: [\w-]+)?:\s+/.exec(text)?.[0] ?? '';
  const open = (isInternalWording(label, ids) ? `\u2026 ${text.slice(label.length)}` : text).replace(BRACKET, (b) => (isInternalWording(b, ids) ? ' \u2026' : b));
  const parts = open.split(cells ? /\s\u00B7\s/ : /(?<=[.!?\u2026]["'\u201D\u2019)*]{0,3})\s+|\n+/).map((x) => (isInternalWording(x, ids) ? '\u2026' : x));
  const out = parts.join(cells ? ' \u00B7 ' : ' ').replace(/\u2026(?:[\s\u00B7]*\u2026)+/g, '\u2026').replace(/\s?\u2026\.(?=\s|$)/g, '\u2026').trim();
  return (out.match(/[a-z]{2,}/gi)?.length ?? 0) >= 3 ? out : null;
}
