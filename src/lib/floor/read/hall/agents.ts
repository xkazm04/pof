/**
 * The Hall's agents: the measured count of agents at work, and (development only) the labelled demo set.
 *
 * Measured = work runs in state `running` (`gs_work`) plus lanes the lane runner reads as running or building
 * (`readLanesBoard`, for every built-in id in `dataIds`; a game
 * without lane runners contributes none, and says so in `source`). A measured 0 is a real reading.
 *
 * Demo agents are invented to show the Hall alive: never in production, and every row carries `demo: true`.
 */
import { BUILT_IN_GAME_IDS, type BuiltInGameId } from '@/lib/games/types';
import type { LanesBoard } from '@/lib/games/runners/runnerTypes';
import { floorFixture, isFixtureGameId } from '@/lib/floor/fixtures';
import { dependOn } from '@/lib/floor/read/deps';
import { hasTable, type FloorGame } from '@/lib/floor/read/game';
import { lanesOf } from '@/lib/floor/read/sources';
import type { FloorHall } from '@/lib/floor/types';

export interface AgentsOpts {
  /** Default `lanesOf` (the board without git, which only its commit lines need); tests inject a board. */
  lanes?: (id: BuiltInGameId) => LanesBoard;
  /** Default `process.env.NODE_ENV !== 'production'`. */
  demo?: boolean;
  /** The plan's area ids; a demo agent whose area the plan lacks is dropped. */
  areaIds?: ReadonlySet<string>;
}

const isBuiltIn = (id: string): id is BuiltInGameId => (BUILT_IN_GAME_IDS as readonly string[]).includes(id);

/** How many lanes of a game run or build now, or undefined when it has no lane runner. */
function lanesAtWork(id: BuiltInGameId, read: (id: BuiltInGameId) => LanesBoard): number | undefined {
  const board = read(id);
  return board.configured ? board.roots.flatMap((r) => r.lanes).filter((l) => l.state === 'running' || l.state === 'building').length : undefined;
}
const said = (ask: () => unknown): string => { try { return String(ask()); } catch (e) { return e instanceof Error ? e.message : String(e); } };

export function buildAgents(game: FloorGame, opts: AgentsOpts = {}): { agents: FloorHall['agents']; used: Set<string> } {
  const used = new Set<string>();
  let running = 0;
  const notes: string[] = [];
  if (hasTable(game.db, 'gs_work')) {
    running += (game.db.prepare("SELECT count(*) n FROM gs_work WHERE game_id = ? AND state = 'running'").get(game.id) as { n: number }).n;
    used.add('db:gs_work');
    notes.push('gs_work runs in state running');
  }
  const read = opts.lanes ?? lanesOf;
  for (const id of game.dataIds.filter(isBuiltIn)) {
    try {
      dependOn(`lanes:${id}`, () => said(() => lanesAtWork(id, read)));
      const lanes = lanesAtWork(id, read);
      if (lanes === undefined) { notes.push(`${id}: no lane runner roots`); continue; }
      running += lanes;
      notes.push(`${id}: lanes running or building`);
      used.add('api:lanes');
    } catch (e) {
      notes.push(`${id}: lanes unreadable (${e instanceof Error ? e.message : String(e)})`);
    }
  }
  if (!game.dataIds.some(isBuiltIn)) notes.push('no lane runner is bound to this game');
  const demoOn = opts.demo ?? process.env.NODE_ENV !== 'production';
  const demo = demoOn && isFixtureGameId(game.id)
    ? floorFixture(game.id).hall.agents.demo.filter((a) => !opts.areaIds || opts.areaIds.has(a.area))
    : [];
  return {
    agents: {
      measured: { value: running, state: 'measured', at: game.now.toISOString(), source: notes.join('; ').slice(0, 4000) || 'nothing measures agents for this game' },
      demo: demo.map((a) => ({ ...a, demo: true as const })),
    },
    used,
  };
}
