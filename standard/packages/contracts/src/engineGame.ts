/**
 * `pof.engine-game/1`: the content manifest of a game built on the Poof engine (`@pof-std/engine-*`).
 *
 * A game is data plus small typed hooks: `data` lists the content files the engine loads (units,
 * skills, battles), `hooks` names the one module that registers the game's deterministic hooks.
 * `saves.stores` is the developer's choice of where saves may live; the host refuses any store a
 * game did not declare. `ai` reuses the package AI block; `playerProviders` orders how the player's
 * own model is reached for a capability whose modes include `player` (the local Poof Bridge to the
 * player's subscription CLI, or an API key kept in the host's vault).
 */
import { z } from 'zod';
import { AiBlockSchema } from './ai.ts';
import { RelPath, SemVer, Slug, addDuplicateIssues, runParse, type ParseResult } from './common.ts';

export const ENGINE_GAME_FORMAT = 'pof.engine-game/1' as const;

/** `local`: inside the game frame. `host`: on the host's origin, via `pof.host/1`. `file`: export/import a file. */
export const SaveStoreKindSchema = z.enum(['local', 'host', 'file']);
export type SaveStoreKind = z.infer<typeof SaveStoreKindSchema>;

/** How the player's own model is reached: the local Poof Bridge (subscription CLI) or an API key in the host vault. */
export const PlayerProviderSchema = z.enum(['bridge', 'key']);
export type PlayerProvider = z.infer<typeof PlayerProviderSchema>;

export const EngineGameSchema = z
  .strictObject({
    format: z.literal(ENGINE_GAME_FORMAT),
    id: Slug,
    title: z.string().min(1).max(120),
    /** The game content's own version (not the engine's). */
    version: SemVer,
    /** Content files the engine loads, in load order. Non-empty, no duplicates. */
    data: z.array(RelPath).min(1, 'data must list at least one file'),
    /** The module that registers the game's typed hooks. Omitted: the game has none. */
    hooks: RelPath.optional(),
    saves: z.strictObject({
      /** Non-empty, no duplicates. */
      stores: z.array(SaveStoreKindSchema).min(1, 'saves.stores must name at least one store'),
    }),
    ai: AiBlockSchema.optional(),
    /** Capability id -> providers in preference order. Only for capabilities whose modes include `player`. */
    playerProviders: z.record(Slug, z.array(PlayerProviderSchema).min(1)).optional(),
    /** The asset manifest (`pof.assets/1`, stage 2). */
    assets: RelPath.optional(),
  })
  .superRefine((g, ctx) => {
    addDuplicateIssues(ctx, g.data, ['data'], null, 'data file');
    addDuplicateIssues(ctx, g.saves.stores, ['saves', 'stores'], null, 'store');
    const playerCaps = new Set(
      (g.ai?.capabilities ?? []).filter((c) => c.modes.includes('player')).map((c) => c.id),
    );
    for (const [cap, providers] of Object.entries(g.playerProviders ?? {})) {
      if (!playerCaps.has(cap)) {
        ctx.addIssue({
          code: 'custom',
          path: ['playerProviders', cap],
          message: `playerProviders names ${JSON.stringify(cap)}, which is not a capability whose modes include 'player'`,
        });
      }
      addDuplicateIssues(ctx, providers, ['playerProviders', cap], null, 'provider');
    }
  });
export type EngineGame = z.infer<typeof EngineGameSchema>;

export function parseEngineGame(input: unknown): ParseResult<EngineGame> {
  return runParse(EngineGameSchema, input);
}
