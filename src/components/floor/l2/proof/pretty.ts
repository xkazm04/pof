import { isJson } from '@/lib/floor/doorProof';

/**
 * JSON set on lines, without rewriting it: only the space between its parts changes, so every number and string
 * reads exactly as the file has it. Text that is not JSON comes back as it is.
 */
export function indentJson(text: string): string {
  const source = text.replace(/^\uFEFF/, '');
  if (!isJson(source)) return text;
  let out = '', depth = 0, opened = false;
  const line = () => `\n${'  '.repeat(depth)}`;
  for (const [t] of source.matchAll(/"(?:[^"\\]+|\\.)*"|[{}[\],:]|[^\s{}[\],:"]+/g)) {
    if (t === '}' || t === ']') {
      depth--;
      out += (opened ? '' : line()) + t;
      opened = false;
      continue;
    }
    if (opened) out += line();
    opened = t === '{' || t === '[';
    if (opened) depth++;
    out += t === ',' ? t + line() : t === ':' ? ': ' : t;
  }
  return out;
}
