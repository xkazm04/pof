/**
 * `pof.evidence/1` - one machine-written result of a check a game ran on itself (lint, tests,
 * bench, …), stored at `<gameRoot>/build/evidence/<kind>.json`. The game writes it; a reader never
 * observed the run, which is why every file carries the commit it was produced at.
 *
 * It generalises the engine-specific `pof.godot-evidence/1` envelope: `godotVersion` becomes
 * `engine: { kind: 'godot', version }`. `fromGodotEvidence` converts a legacy file.
 */
import { z } from 'zod';
import { IsoTime, RelPath, Slug, runParse, type ParseResult } from './common.ts';

export const EVIDENCE_FORMAT = 'pof.evidence/1' as const;
export const LEGACY_GODOT_EVIDENCE_FORMAT = 'pof.godot-evidence/1' as const;

/** Game-root-relative folder holding the evidence files. */
export const EVIDENCE_DIR = 'build/evidence';

const Commit = z.string().regex(/^[0-9a-fA-F]{7,64}$/, 'must be a commit id: 7..64 hex characters');
const Counts = z.strictObject({
  passed: z.number().int().nonnegative(),
  failed: z.number().int().nonnegative(),
  skipped: z.number().int().nonnegative(),
});

export const EvidenceSchema = z.strictObject({
  schema: z.literal(EVIDENCE_FORMAT),
  kind: Slug,
  gameId: Slug,
  commit: Commit,
  builtAt: IsoTime,
  engine: z.strictObject({ kind: z.string().min(1), version: z.string().min(1).optional() }),
  status: z.enum(['pass', 'fail']),
  summary: z.string(),
  counts: Counts.optional(),
  metrics: z.record(z.string(), z.number()).optional(),
  /** Paths relative to the evidence dir (`frames/0001.png`). */
  artifacts: z.array(RelPath).optional(),
});
export type Evidence = z.infer<typeof EvidenceSchema>;

export function parseEvidence(input: unknown): ParseResult<Evidence> {
  return runParse(EvidenceSchema, input);
}

/**
 * The legacy envelope, read loosely: unknown keys are ignored (the legacy reader passed them
 * through), but `null` on an optional key is still malformed, as it was there.
 */
const LegacyGodotEvidenceSchema = z.looseObject({
  schema: z.literal(LEGACY_GODOT_EVIDENCE_FORMAT),
  kind: z.string().min(1),
  gameId: z.string().min(1),
  commit: z.string().min(1),
  builtAt: z.string().min(1),
  godotVersion: z.string().min(1),
  status: z.enum(['pass', 'fail']),
  summary: z.string().min(1),
  counts: z.unknown().optional(),
  metrics: z.unknown().optional(),
  artifacts: z.unknown().optional(),
});

const OffsetIsoTime = z.iso.datetime({ offset: true });

/** A legacy `builtAt` with a UTC offset names the same instant in `Z` form; anything else passes through untouched. */
function toUtc(builtAt: string): string {
  if (IsoTime.safeParse(builtAt).success || !OffsetIsoTime.safeParse(builtAt).success) return builtAt;
  return new Date(builtAt).toISOString();
}

/**
 * Convert a `pof.godot-evidence/1` envelope to `pof.evidence/1`. The result is validated against
 * the new schema, so a legacy file that the new format cannot hold (a kind that is not a slug, a
 * non-hex commit) fails here with the issue at its path.
 */
export function fromGodotEvidence(legacy: unknown): ParseResult<Evidence> {
  const read = runParse(LegacyGodotEvidenceSchema, legacy);
  if (!read.ok) return read;
  const l = read.value;
  const converted: Record<string, unknown> = {
    schema: EVIDENCE_FORMAT,
    kind: l.kind,
    gameId: l.gameId,
    commit: l.commit,
    builtAt: toUtc(l.builtAt),
    engine: { kind: 'godot', version: l.godotVersion },
    status: l.status,
    summary: l.summary,
  };
  if (l.counts !== undefined) converted.counts = l.counts;
  if (l.metrics !== undefined) converted.metrics = l.metrics;
  if (l.artifacts !== undefined) converted.artifacts = l.artifacts;
  return parseEvidence(converted);
}

/** Accept either `pof.evidence/1` or the legacy `pof.godot-evidence/1`; the result is always `pof.evidence/1`. */
export function parseAnyEvidence(input: unknown): ParseResult<Evidence> {
  const schema = typeof input === 'object' && input !== null ? (input as { schema?: unknown }).schema : undefined;
  if (schema === LEGACY_GODOT_EVIDENCE_FORMAT) return fromGodotEvidence(input);
  return parseEvidence(input);
}
