/**
 * `pof.game/1` - the manifest at a game repo's root (`pof.game.json`): which game this is, which
 * framework it follows, which engine runs it, and where its design and evidence live.
 */
import { z } from 'zod';
import { RelPath, Slug, runParse, type ParseResult } from './common.ts';
import { EVIDENCE_DIR } from './evidence.ts';

export const GAME_FORMAT = 'pof.game/1' as const;
export const GAME_MANIFEST_FILE = 'pof.game.json';

/** The engines Poof knows by name. Any other one is `other` with its `name`: a game is never refused for its engine. */
export const GameEngineKindSchema = z.enum(['ue5', 'unity', 'godot', 'web', 'story', 'other']);
export type GameEngineKind = z.infer<typeof GameEngineKindSchema>;

export const GameEngineSchema = z
  .strictObject({
    kind: GameEngineKindSchema,
    /** The engine in the game's own words ("Bevy", "in-house"); required when `kind` is `other`. */
    name: z.string().min(1).max(60).optional(),
    version: z.string().min(1).optional(),
  })
  .refine((e) => e.kind !== 'other' || e.name !== undefined, { path: ['name'], message: 'name the engine when kind is "other"' });

export const GameManifestSchema = z.strictObject({
  format: z.literal(GAME_FORMAT),
  id: Slug,
  title: z.string().min(1),
  /** The know-how pack the game follows, when it follows one of Poof's. */
  framework: Slug.optional(),
  engine: GameEngineSchema,
  designDir: RelPath.optional(),
  /** Absent = `build/evidence` (see `evidenceDirOf`). */
  evidenceDir: RelPath.optional(),
});
export type GameManifest = z.infer<typeof GameManifestSchema>;

export function parseGameManifest(input: unknown): ParseResult<GameManifest> {
  return runParse(GameManifestSchema, input);
}

/** The game-root-relative evidence folder, applying the default. */
export function evidenceDirOf(m: GameManifest): string {
  return m.evidenceDir ?? EVIDENCE_DIR;
}
