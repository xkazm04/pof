/** Search the words stored on a record, independently of its links and presentation. */
import type { RecordBody } from '@/lib/game-status/recordShape';

const word = '[\\p{L}\\p{M}\\p{N}\\p{Pc}]';
const dictionaryScript = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const wordSegments = new Intl.Segmenter(undefined, { granularity: 'word' });

export function recordMatcher(query: string, whole: boolean) {
  const escaped = query.normalize('NFC').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (!escaped) return () => undefined;
  const segmented = whole && dictionaryScript.test(query);
  const pattern = new RegExp(whole && !segmented ? `(?<!${word})${escaped}(?!${word})` : escaped, segmented ? 'giu' : 'iu');
  return (value: string) => {
    const normalized = value.normalize('NFC');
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
    const end = match.index + match[0].length + 48;
    return (start ? '…' : '') + normalized.slice(start, end) + (end < normalized.length ? '…' : '');
  };
}

function* leaves(field: string, value: unknown, searchKeys = false): Generator<[string, string]> {
  if (typeof value === 'string' || typeof value === 'number') yield [field, String(value)];
  else if (value && typeof value === 'object') {
    for (const [key, child] of Object.entries(value)) {
      const path = /[.[\]"]/.test(key) ? field + '[' + JSON.stringify(key) + ']' : field + '.' + key;
      if (searchKeys && !Array.isArray(value)) yield [path, key];
      yield* leaves(path, child, searchKeys);
    }
  }
}

export function* recordWords(record: RecordBody & { name: string }): Generator<[string, string]> {
  for (const field of ['name', 'category', 'summary', 'tags', 'source', 'data'] as const) {
    yield* leaves(field, record[field], field === 'data');
  }
  for (const [i, link] of (record.links ?? []).entries()) {
    yield* leaves(`links.${i}.id`, link.id);
    yield* leaves(`links.${i}.why`, link.why);
  }
  for (const [id, part] of Object.entries(record.parts ?? {})) {
    yield* leaves(`parts.${id}.note`, part.note);
    yield* leaves(`parts.${id}.data`, part.data, true);
  }
}

export interface RecordMatch { field: string; words: string }

export function searchRecords(text: string, whole: boolean, notText?: string) {
  const include = recordMatcher(text, whole);
  const exclude = notText ? recordMatcher(notText, whole) : undefined;
  return (record: RecordBody & { name: string }) => {
    const where: RecordMatch[] = [];
    for (const [field, words] of recordWords(record)) {
      if (exclude?.(words) !== undefined) return [];
      const match = include(words);
      if (match !== undefined) where.push({ field, words: match });
    }
    return where;
  };
}
