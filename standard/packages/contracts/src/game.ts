/**
 * `pof.game/1` - the manifest at a game repo's root (`pof.game.json`): which game this is, which
 * framework it follows, which engine runs it, and where its design and evidence live.
 */
import { z } from 'zod';
import { RelPath, Slug, runParse, type ParseResult } from './common.ts';
import { EVIDENCE_DIR } from './evidence.ts';

export const GAME_FORMAT = 'pof.game/1' as const;
export const GAME_MANIFEST_FILE = 'pof.game.json';

export const GameEngineKindSchema = z.enum(['ue5', 'godot', 'web', 'story']);
export type GameEngineKind = z.infer<typeof GameEngineKindSchema>;

export const GameManifestSchema = z.strictObject({
  format: z.literal(GAME_FORMAT),
  id: Slug,
  title: z.string().min(1),
  framework: Slug,
  engine: z.strictObject({ kind: GameEngineKindSchema, version: z.string().min(1).optional() }),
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
