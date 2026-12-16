/**
 * A registered game's `GameDef`, built from its `pof.game/1` manifest and its folder (WP-H1). Pure.
 *
 * What a registered game does NOT have yet, stated once:
 *  - no pipelines: `manifest: []` (the lab shows the explicit "no pipelines in <title>'s manifest yet" board);
 *  - no canon profile: `canonProfiles: []` (no entity derives to it; `authoringProfileOrNull` is null);
 *  - no rooms: none of `nights` / `art` / `decisions` / `voice` / `combatLab` / `cast` / `studio`, so the Cockpit
 *    shows Overview only;
 *  - no `designDir`: `GameDef.designDir` is PoF-repo-relative, and a registered game's design lives in ITS repo
 *    (the manifest's `designDir`, relative to the game root, stays on the manifest).
 *
 * `engine.root` is the absolute game folder for every engine kind; `gameRootFor` resolves it from the table.
 */
import type { GameManifest } from '@pof-std/contracts';
import type { GameDef, GameEngine } from '@/lib/games/types';
import { REGISTERED_GAME_SHAPE } from '@/lib/games/registry';
import { UNSPECIFIED_ENGINE_VERSION } from '@/lib/games/gameSummary';

function engineOf(m: GameManifest, root: string): GameEngine {
  switch (m.engine.kind) {
    case 'godot': return { kind: 'godot', version: m.engine.version ?? UNSPECIFIED_ENGINE_VERSION, root };
    case 'ue5': return { kind: 'ue5', root };
    case 'web': return { kind: 'web', root };
    case 'story': return { kind: 'story', root };
  }
}

export function toGameDef(manifest: GameManifest, root: string): GameDef {
  return {
    id: manifest.id,
    title: manifest.title,
    framework: manifest.framework,
    canonProfiles: REGISTERED_GAME_SHAPE.canonProfiles,
    manifest: REGISTERED_GAME_SHAPE.manifest,
    engine: engineOf(manifest, root),
  };
}
