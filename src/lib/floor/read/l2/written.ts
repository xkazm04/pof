/**
 * The texts of a character, weapon, ability or spell page made readable (pure; ROUND2 rule 4). What was changed is
 * kept word for word in `asWritten`, which only Sources shows.
 */
import type { JsonValue, MediaItem, Stage } from '@/lib/floor/types';
import { isInternalWording, readable, type KnownIds } from '../internalWords';
import { plainName, plainQuote } from '../plainWords';
import { trunc } from '../derive';

export interface Written { of: string; text: string }

export interface Writer {
  asWritten: Written[];
  /** Prose: brackets and sentences that hold a code name go; undefined when nothing is left. */
  say: (of: string, text: string | undefined, how?: (t: string) => string | undefined) => string | undefined;
  /** A description: a sentence keeps what it says before its first code name. */
  about: (of: string, text: string | undefined) => string | undefined;
  /** A name or caption: only the code word itself goes. */
  name: (of: string, text: string) => string;
  /** A passage of a document, with an ellipsis where a part was left out inside it. */
  quote: (of: string, text: string) => string | undefined;
  /** Every text of these stages. */
  stages: (list: readonly Stage[]) => Stage[];
}

/** The clauses of a sentence up to the one that needs a code name, as a sentence of their own; undefined when it opens with one. */
function opening(sentence: string, ids?: KnownIds): string | undefined {
  const open = sentence.replace(/\s*\([^()]*\)/g, (b) => (isInternalWording(b, ids) ? '' : b));
  let out = '';
  for (const part of open.split(/(?<=[,;:])\s+|(?=\s\u2014\s)/)) {
    if (isInternalWording(part, ids)) break;
    out += out && !part.startsWith(' ') ? ` ${part}` : part;
  }
  const said = out.replace(/[\s,;:\u2014]+$/, '');
  return said.split(' ').length < 4 ? undefined : /[.!?]$/.test(said) ? said : `${said}.`;
}

/** A description, sentence by sentence: each keeps what it says before its first code name. */
export const described = (text: string, ids?: KnownIds): string | undefined =>
  isInternalWording(text, ids) ? text.split(/(?<=[.!?])\s+(?=[A-Z])/).flatMap((x) => (isInternalWording(x, ids) ? opening(x, ids) ?? [] : [x])).join(' ') || undefined : text;

/** A caption without its code name; one that ends in the air ("Impact on ped_elder") keeps the name as words. */
function caption(text: string): string {
  const out = plainName(text);
  return /\b(?:on|of|for|in|with|to|by|from)$/.test(out) ? text.replace(/\s*\([^()]*\)/g, (b) => (isInternalWording(b) ? '' : b)).replace(/_+/g, ' ') : out;
}

export function writer(ids?: KnownIds): Writer {
  const asWritten: Written[] = [];
  const keep = (of: string, text: string) => { if (!asWritten.some((x) => x.of === of && x.text === text)) asWritten.push({ of: trunc(of, 200) ?? of, text: trunc(text, 4000) ?? text }); };
  const say: Writer['say'] = (of, text, how = (t) => readable(t, ids)) => {
    if (!text) return undefined;
    const out = how(text) || undefined;
    if (out !== text) keep(of, text);
    return out;
  };
  const name: Writer['name'] = (of, text) => say(of, text, caption) ?? text;
  const quote: Writer['quote'] = (of, text) => say(of, text, (t) => plainQuote(t, ids)?.replace(/^(?:\u2026|\u00B7|\s)+/, '').replace(/^[a-z]/, (c) => c.toUpperCase()));
  const media = (m: MediaItem): MediaItem => {
    const { note, ...rest } = m;
    const label = name('Caption', m.label);
    const said = say(label, note);
    return { ...rest, label, ...(said ? { note: said } : {}) };
  };
  return {
    asWritten, say, name, quote, about: (of, text) => say(of, text, (t) => described(t, ids)),
    stages: (list) => list.map(({ note, ...t }) => {
      const said = say(t.label, note);
      return { ...t, ...(said ? { note: said } : {}), ...(t.media ? { media: t.media.map(media) } : {}) };
    }),
  };
}

/** A stat block or a resistance table parted into its values and its notes to programmers (Sources only). */
export function valuesAndNotes(o: Record<string, string | number | boolean>): { values: Record<string, string | number | boolean>; notes: Record<string, JsonValue> } {
  const code = Object.entries(o).filter(([, v]) => typeof v === 'string' && (isInternalWording(v) || v.length > 60)).map(([k]) => k);
  return { values: Object.fromEntries(Object.entries(o).filter(([k]) => !code.includes(k))), notes: Object.fromEntries(Object.entries(o).filter(([k]) => code.includes(k))) };
}
