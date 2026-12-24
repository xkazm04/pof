/**
 * The Floor Plan's door for untyped data (gate: `JSON.parse` lives only in `src/lib/floor/door*.ts`). Every stored
 * JSON column and every JSON file a read model reads comes through here as `unknown`, and the caller parses it with a
 * zod schema before using it. Nothing here throws: a broken document is a `Result` error the caller reports.
 * Server-only, for the file it reads: a page imports `doorText.ts`.
 */
import fs from 'node:fs';
import type { Result } from '@/types/result';
import { jsonOf } from './doorText';
import { dependOnFile } from './read/deps';

export { jsonOf, looseObject, parseJsonWith, parseWith } from './doorText';

/** Read a JSON file to `unknown` (a missing file is an error naming it). */
export function readJsonFile(abs: string): Result<unknown, string> {
  dependOnFile(abs);
  let text: string;
  try {
    text = fs.readFileSync(abs, 'utf8');
  } catch {
    return { ok: false, error: `cannot read ${abs}` };
  }
  return jsonOf(text.replace(/^\uFEFF/, ''));
}
