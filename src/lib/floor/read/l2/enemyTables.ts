/**
 * Server-only: the game's own enemy tables, raw. The combat lab (`readCombatLab`) flattens a row for its grid and folds
 * deeper objects away, so a combat sheet reads the file itself: the same file the Combat lab reads (`GameCombatLab.tables.
 * enemies`, the first configured folder that holds it), and the tables beside it that place an enemy in the game (waves,
 * the prologue stage, the arena, the endless street, the enemy register). A table that is not there is absent, not empty.
 */
import path from 'node:path';
import { builtInGame } from '@/lib/games/registry';
import { gameRootFor } from '@/lib/games/gameRoot';
import { resolveSources } from '@/lib/games/combatLab/combatSources';
import { readJsonFile } from '@/lib/floor/door';
import { dependOn } from '../deps';
import type { FloorGame } from '../game';
import { lanesOf } from '../sources';
import { arr, obj } from './catalog';

export type Raw = Record<string, unknown>;

export interface EnemyTables {
  /** The game id whose configuration named the tables. */
  gameId: string;
  /** The table's path inside the game folder. */
  file: string;
  rows: Raw[];
  weapons: Raw;
  squad: Raw;
  /** A sibling table by file name without extension, when it is on disk. */
  sibling: (name: string) => Raw | undefined;
}

export const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

export function enemyTables(game: FloorGame): EnemyTables | undefined {
  for (const id of game.dataIds) {
    const cfg = builtInGame(id)?.combatLab;
    const rel = cfg?.tables.enemies;
    if (!cfg || !rel) continue;
    const from = () => resolveSources(cfg, gameRootFor(id), lanesOf(id), 'auto')?.selected.filter((s) => !s.telemetryDirs) ?? [];
    const roots = from();
    dependOn(`enemy-tables:${id}`, () => from().map((s) => s.root).join('|'), roots.map((s) => s.root).join('|'));
    for (const s of roots) {
      const abs = path.join(s.root, rel);
      const doc = readJsonFile(abs);
      const root = doc.ok ? obj(doc.data) : undefined;
      const rows = arr(root?.archetypes).map(obj).filter((r): r is Raw => !!r && typeof r.id === 'string');
      if (!root || !rows.length) continue;
      const dir = path.dirname(abs);
      return {
        gameId: id, file: rel, rows, weapons: obj(root.weapons) ?? {}, squad: obj(root.squad) ?? {},
        sibling: (name) => { const r = readJsonFile(path.join(dir, `${name}.json`)); return r.ok ? obj(r.data) : undefined; },
      };
    }
  }
  return undefined;
}
