/**
 * `pof.framework/1` - a know-how pack for one genre on one engine: its pillars, its rules (each
 * with the check that proves it, when there is one), the evidence kinds a game of this framework
 * produces, and the rubric an analysis pass scores against.
 *
 * `pof.knowhow-proposal/1` - a proposed new rule, carrying the fixtures that prove its check
 * bites (one that must pass, one that must fail). A rule with no check cannot be proven, so a
 * proposal's rule MUST name one.
 */
import { z } from 'zod';
import { RelPath, SemVer, Slug, addDuplicateIssues, runParse, type ParseResult } from './common.ts';

export const FRAMEWORK_FORMAT = 'pof.framework/1' as const;
export const KNOWHOW_PROPOSAL_FORMAT = 'pof.knowhow-proposal/1' as const;
export const FRAMEWORK_FILE = 'framework.json';

export const FrameworkRuleSchema = z.strictObject({
  id: Slug,
  statement: z.string().min(1),
  /** The id of the check that proves this rule. */
  check: Slug.optional(),
  /** Where the rule came from: the seed pack, a certification finding, or a gate. */
  source: z.enum(['seed', 'certification', 'gate']),
  /** The framework version that introduced the rule. */
  since: SemVer,
});
export type FrameworkRule = z.infer<typeof FrameworkRuleSchema>;

export const FrameworkPackSchema = z
  .strictObject({
    format: z.literal(FRAMEWORK_FORMAT),
    id: Slug,
    title: z.string().min(1),
    genre: z.string().min(1),
    engine: z.enum(['story', 'web', 'godot', 'ue5']),
    version: SemVer,
    pillars: z.array(z.strictObject({ id: Slug, title: z.string().min(1), why: z.string().min(1) })),
    rules: z.array(FrameworkRuleSchema),
    evidenceKinds: z.array(Slug),
    rubric: z.strictObject({
      dimensions: z.array(
        z.strictObject({
          id: Slug,
          title: z.string().min(1),
          anchors: z.strictObject({ pass: z.string().min(1), fail: z.string().min(1) }),
        }),
      ),
    }),
    /** A starter project inside the pack. */
    starter: RelPath.optional(),
  })
  .superRefine((f, ctx) => {
    addDuplicateIssues(ctx, f.pillars.map((p) => p.id), ['pillars'], 'id', 'pillar id');
    addDuplicateIssues(ctx, f.rules.map((r) => r.id), ['rules'], 'id', 'rule id');
    addDuplicateIssues(ctx, f.rubric.dimensions.map((d) => d.id), ['rubric', 'dimensions'], 'id', 'dimension id');
  });
export type FrameworkPack = z.infer<typeof FrameworkPackSchema>;

export function parseFrameworkPack(input: unknown): ParseResult<FrameworkPack> {
  return runParse(FrameworkPackSchema, input);
}

export const KnowhowProposalSchema = z.strictObject({
  format: z.literal(KNOWHOW_PROPOSAL_FORMAT),
  /** The framework the rule is proposed for. */
  framework: Slug,
  add: z.strictObject({
    rule: FrameworkRuleSchema.extend({ check: Slug }),
  }),
  /** Fixtures the rule's check must pass and must fail. */
  fixture: z.strictObject({ pass: RelPath, fail: RelPath }),
  because: z.string().min(1),
});
export type KnowhowProposal = z.infer<typeof KnowhowProposalSchema>;

export function parseKnowhowProposal(input: unknown): ParseResult<KnowhowProposal> {
  return runParse(KnowhowProposalSchema, input);
}
