/**
 * A registered game's `GameDef`, built from its `pof.game/1` manifest and its folder (WP-H1). Pure.
 *
 * What a registered game does NOT have, stated once:
 *  - none of the shared catalogs (`records`, `canonProfiles`): those hold the built-in samples. Its own records are
 *    the collections its agent writes (`setRecords`, `@/lib/game-status/records`), which need no setting here;
 *  - no settings for `nights` / `art` / `decisions` / `voice` / `combatLab` / `studio`;
 *  - no `designDir`: `GameDef.designDir` is PoF-repo-relative, and a registered game's design lives in ITS repo
 *    (the manifest's `designDir`, relative to the game root, stays on the manifest).
 *
 * `engine.root` is the absolute game folder for every engine kind; `gameRootFor` resolves it from the table.
 */
import type { GameManifest } from '@pof-std/contracts';
import type { GameDef, GameEngine } from '@/lib/games/types';
import { UNSPECIFIED_ENGINE_VERSION } from '@/lib/games/gameSummary';

function engineOf(m: GameManifest, root: string): GameEngine {
  switch (m.engine.kind) {
    case 'godot': return { kind: 'godot', version: m.engine.version ?? UNSPECIFIED_ENGINE_VERSION, root };
    case 'ue5': return { kind: 'ue5', root };
    case 'web': return { kind: 'web', root };
    case 'story': return { kind: 'story', root };
    case 'unity': return { kind: 'unity', root };
    // The manifest's own rule: `other` always carries a name.
    case 'other': return { kind: 'other', name: m.engine.name ?? 'other', root };
  }
}

export function toGameDef(manifest: GameManifest, root: string): GameDef {
  return {
    id: manifest.id,
    title: manifest.title,
    ...(manifest.framework !== undefined ? { framework: manifest.framework } : {}),
    engine: engineOf(manifest, root),
  };
}
