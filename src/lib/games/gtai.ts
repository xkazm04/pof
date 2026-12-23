import type { GameDef } from './types';

/**
 * GTAI: Uprising, a top-down open-city crime sandbox in the GTA 2 mould: a rogue factory robot takes hitman contracts from
 * underground robot bosses, steals and drives vehicles, causes mayhem, and answers to police wanted heat. About 5 hours,
 * Steam. The engine is Godot 4.7.2, locked by the owner on 2026-11-02 after the overnight UE/Godot/Unity spike
 * (games/gtai/history/STATE-2026-11-12.md). `root` is the game's own repo, resolved against the PoF repo root;
 * `POF_GAME_ROOT_GTAI` overrides it (`gameRoot.ts`).
 */
const RECORDS: readonly string[] = [
  'quests', 'factions', 'zone-map', 'spellbook', 'bestiary', 'characters', 'progression-curves', 'props',
  'vendors', 'status-effects', 'combat-map', 'player-movement', 'dialog-trees', 'music', 'character-pipeline', 'hud-elements',
  'screen-flow', 'input-schemes', 'icon-sets', 'materials', 'vfx', 'ambient', 'cutscenes', 'state-graph',
  'currencies', 'save-points', 'tutorial-beats', 'achievements', 'story-arcs', 'contracts',
];

export const GTAI_GAME: GameDef = {
  id: 'gtai',
  title: 'GTAI: Uprising',
  canonProfiles: ['gtai'],
  records: RECORDS,
  // The repo was renamed with the game's title; a machine has one name or the other.
  engine: { kind: 'godot', version: '4.7.2', root: '../gtai', otherRoots: ['../rtai'] },
  designDir: 'games/gtai',
  runners: {
    roots: ['../gtai-night', '../gtai-night-noir', '../gtai-day-d5', '../gtai-day-pof', '../gtai-eve'],
    masters: '../gtai-masters',
  },
  // `gtai-eve` is gone; the decisions folder now sits in the masters repo. A folder not yet on disk reads as an
  // empty board (configured, nothing open). The runner roots above are gone too: `runnersConfig.ts` falls back to
  // the newest 3 night roots from `nights.glob` when none of them is on disk.
  decisions: { root: '../gtai-masters/decisions' },
  nights: { glob: '../gtai-n*', pageDir: ['page', 'page-draft'] },
  art: { root: 'games/gtai/art-direction' },
  voice: true,
  // Studio threads: worktrees beside the night lanes, cut from main; the gitignored native DLLs and the
  // git-excluded override.cfg (secondary-monitor placement) are copied from the main checkout.
  studio: {
    worktrees: '../gtai-wt',
    base: 'main',
    pageRoot: '../gtai-studio',
    prepFrom: '../gtai',
    prep: ['project/override.cfg', 'project/native/bin'],
  },
  combatLab: {
    tables: { weapons: 'project/data/tables/weapons.json', melee: 'project/data/tables/rivet_melee.json', enemies: 'project/data/tables/enemies.json', powers: 'project/data/tables/powers.json' },
    // The arena lane's per-session telemetry JSON: its brief names no folder, so every plausible one is read.
    telemetryDirs: ['evidence/arena', 'project/data/telemetry', 'project/data/arena_telemetry', 'project/dev/arena/telemetry', 'build/telemetry', 'build/arena/telemetry', 'build/evidence/telemetry'],
    stationsDir: 'project/data/tables/arena_stations',
    laneRoots: ['gtai-eve'],
    userData: { appDataFolder: 'RTAI Uprising', telemetryDirs: ['arena', 'arena/telemetry', 'telemetry', 'logs/arena'] },
  },
};
