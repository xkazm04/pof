/**
 * The door for a `CheckSubject` read from a file (a gate fixture). Strict: an unknown key is an
 * issue, so a fixture with a misspelt `fingerprnt` is refused instead of silently checking nothing.
 */
import { z } from 'zod';
import { runParse, type ParseResult } from '@pof-std/contracts';
import type { CheckSubject } from './types.ts';

const Fingerprint = z.record(z.string().min(1), z.string());

export const CheckSubjectSchema = z.strictObject({
  text: z.array(z.strictObject({ id: z.string().min(1), text: z.string() })).optional(),
  fingerprint: Fingerprint.optional(),
  ledger: z.array(z.strictObject({ id: z.string().min(1), fingerprint: Fingerprint })).optional(),
  files: z.array(z.strictObject({ path: z.string().min(1), text: z.string() })).optional(),
});

export function parseCheckSubject(input: unknown): ParseResult<CheckSubject> {
  return runParse(CheckSubjectSchema, input);
}
