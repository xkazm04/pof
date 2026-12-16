/**
 * Certification: a certifier issues a `pof.challenge/1` bound to one package hash and a fresh
 * nonce; a runner answers with a `pof.transcript/1` of every check it ran; the certifier grades the
 * transcript into a `pof.certificate/1`.
 *
 * `issuer: 'local'` marks a self-issued challenge or certificate.
 */
import { z } from 'zod';
import { IsoTime, RelPath, SemVer, Sha256, Slug, runParse, type ParseResult } from './common.ts';

export const CHALLENGE_FORMAT = 'pof.challenge/1' as const;
export const TRANSCRIPT_FORMAT = 'pof.transcript/1' as const;
export const CERTIFICATE_FORMAT = 'pof.certificate/1' as const;

/** The issuer value of a self-issued challenge or certificate. */
export const LOCAL_ISSUER = 'local';

/**
 * Unpadded base64url of exactly 32 bytes: 43 characters, and the last one carries only 2 data bits
 * (its low 4 bits are zero), so it is one of `AEIMQUYcgkosw048`. Checked without decoding, so the
 * contract stays free of `Buffer` and `atob`.
 */
export const Nonce = z
  .string()
  .regex(/^[A-Za-z0-9_-]{42}[AEIMQUYcgkosw048]$/, 'must be unpadded base64url of exactly 32 bytes (43 characters)');

export const ChallengeSchema = z.strictObject({
  format: z.literal(CHALLENGE_FORMAT),
  challengeId: z.string().min(1),
  nonce: Nonce,
  packageSha256: Sha256,
  standardVersion: SemVer,
  suite: z.string().min(1),
  issuedAt: IsoTime,
  expiresAt: IsoTime,
  issuer: z.string().min(1),
});
export type Challenge = z.infer<typeof ChallengeSchema>;

export function parseChallenge(input: unknown): ParseResult<Challenge> {
  return runParse(ChallengeSchema, input);
}

export const CheckResultSchema = z
  .strictObject({
    id: Slug,
    tier: z.enum(['security', 'playability', 'originality', 'analysis']),
    status: z.enum(['pass', 'fail', 'deferred']),
    /** True when the check's inputs were derived from the challenge nonce (cannot be replayed). */
    seedDerived: z.boolean(),
    detail: z.string(),
    /** Required when status is `fail` or `deferred`. */
    reason: z.string().min(1).optional(),
    evidence: z
      .strictObject({ path: RelPath.optional(), sha256: Sha256.optional(), data: z.unknown().optional() })
      .optional(),
  })
  .superRefine((c, ctx) => {
    if (c.status !== 'pass' && c.reason === undefined) {
      ctx.addIssue({ code: 'custom', path: ['reason'], message: `a check with status '${c.status}' must carry a reason` });
    }
  });
export type CheckResult = z.infer<typeof CheckResultSchema>;

export function parseCheckResult(input: unknown): ParseResult<CheckResult> {
  return runParse(CheckResultSchema, input);
}

export const TranscriptSchema = z.strictObject({
  format: z.literal(TRANSCRIPT_FORMAT),
  challengeId: z.string().min(1),
  nonce: z.string().min(1),
  packageSha256: Sha256,
  standardVersion: SemVer,
  suite: z.string().min(1),
  startedAt: IsoTime,
  finishedAt: IsoTime,
  checks: z.array(CheckResultSchema),
  analysis: z
    .strictObject({
      model: z.strictObject({ provider: z.string().min(1), model: z.string().min(1) }),
      rubricVersion: SemVer,
      dimensions: z.array(
        z.strictObject({ id: Slug, score: z.number().min(0).max(100), evidence: z.string() }),
      ),
      promptSha256: Sha256,
      responseSha256: Sha256,
    })
    .optional(),
  runner: z.strictObject({ tool: z.string().min(1), version: z.string().min(1), os: z.string().min(1) }),
  signature: z
    .strictObject({ alg: z.literal('ed25519'), publicKey: z.string().min(1), sig: z.string().min(1) })
    .optional(),
});
export type Transcript = z.infer<typeof TranscriptSchema>;

export function parseTranscript(input: unknown): ParseResult<Transcript> {
  return runParse(TranscriptSchema, input);
}

export const CertificateSchema = z.strictObject({
  format: z.literal(CERTIFICATE_FORMAT),
  packageSha256: Sha256,
  /** A free string in this version; the grade bands are fixed by a later package. */
  grade: z.string().min(1),
  score: z.number().min(0).max(100),
  /** How far the certifier verified the transcript; the meaning of each level is fixed by the certifier package. */
  verified: z.enum(['unverified', 'rederived', 'gated']),
  transcriptSha256: Sha256,
  issuedAt: IsoTime,
  issuer: z.string().min(1),
});
export type Certificate = z.infer<typeof CertificateSchema>;

export function parseCertificate(input: unknown): ParseResult<Certificate> {
  return runParse(CertificateSchema, input);
}
