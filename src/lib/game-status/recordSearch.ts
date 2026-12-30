/** Search the words stored on a record, independently of its links and presentation. */
import type { RecordBody } from '@/lib/game-status/recordShape';

const word = '[\\p{L}\\p{M}\\p{N}\\p{Pc}]';
const dictionaryScript = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const wordSegments = new Intl.Segmenter(undefined, { granularity: 'word' });

const normalizeText = (text: string) => text.normalize('NFC').replace(/\s+/gu, ' ');
const escapePattern = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** Replace normalized matches at their original offsets, leaving surrounding text untouched. */
export function replaceRecordText(value: string, from: string, to: string, all: boolean) {
  const normalized = normalizeText(value);
  const needle = normalizeText(from);
  if (all) return value.includes(from) ? { value: value.replaceAll(from, () => to) } : { why: 'does not contain the given literal text' };

  const pattern = new RegExp(escapePattern(needle), 'giu');
  const match = pattern.exec(normalized);
  if (!match) return { why: 'does not contain the given text' };
  const end = match.index + match[0].length;
  // Look for overlapping occurrences as well.
  pattern.lastIndex = match.index + (match[0].codePointAt(0)! > 0xFFFF ? 2 : 1);
  if (pattern.test(normalized)) return { why: 'contains the given text more than once; give more surrounding words or use all for literal replacement' };
  if (match[0] !== needle) return { why: 'matches with different case; use ' + JSON.stringify(match[0]) };
  if (normalized === value) return { value: value.slice(0, match.index) + to + value.slice(end) };

  const starts: number[] = [], ends: number[] = [];
  for (const token of value.matchAll(/\s+|\S+/gu)) {
    if (/^\s/u.test(token[0])) {
      starts.push(token.index);
      ends.push(token.index + token[0].length);
      continue;
    }
    for (const { segment, index } of graphemes.segment(token[0])) {
      const nfc = segment.normalize('NFC');
      const start = token.index + index;
      for (let i = 0; i < nfc.length; i++) {
        starts.push(start + (nfc === segment ? i : 0));
        ends.push(start + (nfc === segment ? i + 1 : segment.length));
      }
    }
  }
  if (starts[match.index] === starts[match.index - 1] || ends[end - 1] === ends[end]) {
    return { why: 'matches part of a composed character; include the entire character in from' };
  }
  return { value: value.slice(0, starts[match.index]) + to + value.slice(ends[end - 1]) };
}

export function recordMatcher(query: string, whole: boolean) {
  const escaped = escapePattern(normalizeText(query));
  if (!escaped) return () => undefined;
  const segmented = whole && dictionaryScript.test(query);
  const pattern = new RegExp(whole && !segmented ? `(?<!${word})${escaped}(?!${word})` : escaped, segmented ? 'giu' : 'iu');
  return (value: string) => {
    const normalized = normalizeText(value);
    pattern.lastIndex = 0;
    let match = pattern.exec(normalized);
    if (segmented && match) {
      // Dictionary scripts can put two distinct words side by side without a space.
      const segments = wordSegments.segment(normalized);
      while (match) {
        const end = match.index + match[0].length;
        if (segments.containing(match.index)?.index === match.index &&
            (end === normalized.length || segments.containing(end)?.index === end)) break;
        pattern.lastIndex = match.index + (match[0].codePointAt(0)! > 0xFFFF ? 2 : 1);
        match = pattern.exec(normalized);
      }
    }
    if (!match) return undefined;
    const start = Math.max(0, match.index - 48);
    const end = Math.min(match.index + match[0].length + 48, start + 240);
    return normalized.slice(start, end);
  };
}

export function* leaves(field: string, value: unknown, searchKeys = false): Generator<[string, string, boolean]> {
  if (typeof value === 'string' || typeof value === 'number') yield [field, String(value), typeof value === 'string'];
  else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      const path = !key || /[.[\]"]/.test(key) ? field + '[' + JSON.stringify(key) + ']' : field + '.' + key;
      if (searchKeys && !Array.isArray(value)) yield [path, key, false];
      yield* leaves(path, child, searchKeys);
    }
  }
}

export function* recordWords(record: RecordBody & { name: string }): Generator<[string, string, boolean]> {
  for (const field of ['name', 'category', 'summary', 'tags', 'source', 'data'] as const) {
    for (const [path, words, string] of leaves(field, record[field], field === 'data')) yield [path, words, string && field !== 'tags'];
  }
  for (const [i, link] of (record.links ?? []).entries()) {
    yield [`links.${i}.id`, link.id, false];
    if (link.why) yield [`links.${i}.why`, link.why, false];
  }
  for (const [id, part] of Object.entries(record.parts ?? {})) {
    if (part.note) yield [`parts.${id}.note`, part.note, false];
    for (const [path, words] of leaves(`parts.${id}.data`, part.data, true)) yield [path, words, false];
  }
}

export interface RecordMatch { field: string; words: string; from?: string; edit?: string }

export function searchRecords(text: string, whole: boolean, notText?: string) {
  const include = recordMatcher(text, whole);
  const exclude = notText ? recordMatcher(notText, whole) : undefined;
  return (record: RecordBody & { name: string }, limit: number) => {
    const where: RecordMatch[] = [];
    let count = 0;
    for (const [field, words, editable] of recordWords(record)) {
      if (exclude?.(words) !== undefined) return { where: [], count: 0 };
      const match = include(words);
      if (!match) continue;
      count++;
      if (where.length < limit) where.push({
        field, words: match,
        ...(editable && field.length <= 600 ? { from: match } : {
          edit: field.startsWith('parts.') ? 'Use setRecords with the named part, including its state.'
            : editable ? 'Use setRecords to update this data value.'
              : 'This match is a reference, key or non-text value.',
        }),
      });
    }
    return { where, count };
  };
}
