/**
 * `pof.package/1` - the manifest of a web-playable game package (`pof.package.json` at the
 * package root). It names every file with its hash, how the game starts, what AI it may ask for,
 * and who made it.
 */
import { z } from 'zod';
import { AiBlockSchema } from './ai.ts';
import {
  HttpsUrl,
  IsoTime,
  RelPath,
  SemVer,
  Sha256,
  Slug,
  addDuplicateIssues,
  runParse,
  type ParseResult,
} from './common.ts';

export const PACKAGE_FORMAT = 'pof.package/1' as const;
export const PACKAGE_MANIFEST_FILE = 'pof.package.json';

/** `story`: a story game run by a player bundle. `web`: a self-contained web game with one entry page. */
export const PackageEngineSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('story'), game: RelPath, player: RelPath }),
  z.strictObject({ kind: z.literal('web'), entry: RelPath }),
]);
export type PackageEngine = z.infer<typeof PackageEngineSchema>;

export const PackageFileSchema = z.strictObject({
  path: RelPath,
  sha256: Sha256,
  bytes: z.number().int().nonnegative(),
});
export type PackageFile = z.infer<typeof PackageFileSchema>;

/** An SPDX license id (`MIT`, `CC-BY-4.0`, `GPL-3.0-or-later`, …) or the literal `proprietary`. */
const License = z
  .string()
  .regex(/^(proprietary|[A-Za-z0-9][A-Za-z0-9.+-]*)$/, "must be an SPDX license id or 'proprietary'");

export const PackageManifestSchema = z
  .strictObject({
    format: z.literal(PACKAGE_FORMAT),
    id: Slug,
    version: SemVer,
    title: z.string().min(1).max(120),
    engine: PackageEngineSchema,
    framework: Slug.optional(),
    files: z.array(PackageFileSchema),
    ai: AiBlockSchema,
    rating: z.strictObject({
      audience: z.enum(['everyone', 'teen', 'mature']),
      notes: z.string().optional(),
    }),
    disclosure: z.strictObject({
      aiAssisted: z.boolean(),
      aiGenerated: z.array(z.enum(['text', 'image', 'audio', 'code'])),
    }),
    author: z.strictObject({ name: z.string().min(1), url: HttpsUrl.optional() }),
    license: License,
    builtAt: IsoTime,
    builtWith: z.strictObject({ tool: z.string().min(1), version: z.string().min(1) }),
  })
  .superRefine((m, ctx) => {
    addDuplicateIssues(ctx, m.files.map((f) => f.path), ['files'], 'path', 'file path');
    const listed = new Set(m.files.map((f) => f.path));
    const named: [string, string][] =
      m.engine.kind === 'story'
        ? [['game', m.engine.game], ['player', m.engine.player]]
        : [['entry', m.engine.entry]];
    for (const [key, p] of named) {
      if (!listed.has(p)) {
        ctx.addIssue({ code: 'custom', path: ['engine', key], message: `engine.${key} ${JSON.stringify(p)} is not listed in files` });
      }
    }
  });
export type PackageManifest = z.infer<typeof PackageManifestSchema>;

export function parsePackageManifest(input: unknown): ParseResult<PackageManifest> {
  return runParse(PackageManifestSchema, input);
}
