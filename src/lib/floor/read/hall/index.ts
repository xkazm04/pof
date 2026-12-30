/**
 * `FloorHall` (`GET /api/games/[gameId]/floor/hall`): everything waiting for the owner in one game, the server port of
 * the prototype's `derivations/hall/stage-hall.mjs` over the live stores. Pieces: `decisions.ts`, `explorations.ts`,
 * `voice.ts`, `operations.ts`, `council.ts`, `agents.ts`; this file assembles them and names every source a row cites (`sources`).
 *
 * Honesty: a game with no status snapshot has no decision source (`game.decisions.state = 'no-source'`), never a 0;
 * an answer is shown only as recorded; only `agents.demo` is invented, every row says `demo: true`, never in production.
 */
import type { FloorGame } from '@/lib/floor/read/game';
import { loreBroken } from '@/lib/floor/read/sources';
import { storedStructure } from '@/lib/floor/read/l0/structure';
import type { FloorHall } from '@/lib/floor/types';
import { buildDecisions, hallAreas, hallDecisionStates } from './decisions';
import { buildExplorations } from './explorations';
import { buildVoice } from './voice';
import { buildOperations } from './operations';
import { buildCouncil, settleCouncil } from './council';
import { buildAgents, type AgentsOpts } from './agents';
import { buildHoles } from './holes';
import { buildTakes } from './takes';

export interface HallOpts extends AgentsOpts {
  /** The Studio file area (tests); default `~/.pof/games/<id>/explore`. */
  exploreDir?: string;
}

/** Every source key a Hall row may cite in `src[]`. */
export const HALL_SOURCES: Readonly<Record<string, { kind: string; ref: string }>> = {
  'api:status': { kind: 'api-get', ref: 'GET /api/games/<id>/status (pof.status-snapshot/4): effective decision states, readiness, areas, blocker ranks' },
  'contract:dimensions': { kind: 'code', ref: '@pof-std/contracts DEFAULT_DIMENSIONS: areas, decisions, questions, who, dependsOn' },
  'db:gs_decisions': { kind: 'db', ref: 'gs_decisions: stored decision rows (answer, proposal, decided_by, decided_at)' },
  'db:gs_history': { kind: 'db', ref: 'gs_history: append-only history lines, all of them (the snapshot keeps the newest 200)' },
  'db:gs_problems': { kind: 'db', ref: 'gs_problems: problems with their action { who, what, needsHuman, choices }' },
  'db:gs_inbox': { kind: 'db', ref: "gs_inbox: the owner's clicks delivered to the agent (pending, applied, failed, expired)" },
  'db:gs_work': { kind: 'db', ref: 'gs_work: work runs logged by agents or the owner' },
  'db:gs_thoughts': { kind: 'db', ref: 'gs_thoughts + gs_thought_parts: owner thoughts with their fitted recipe' },
  'db:gs_evidence': { kind: 'db', ref: 'gs_evidence: evidence lines per decision (a check whose newest result fails is a failing gate)' },
  'db:gs_assets': { kind: 'db', ref: 'gs_assets.media_json: registered media facts (audio peaks measured at ingest)' },
  'db:studio': { kind: 'db', ref: 'studio_explorations / studio_rounds / studio_variants / studio_requests (files via GET /api/games/<id>/studio/file)' },
  'db:voice': { kind: 'db', ref: 'voice_voices / voice_cast_rounds / voice_cast_candidates / voice_lines / voice_takes (audio via GET /api/games/<id>/voice/audio)' },
  'db:council': { kind: 'db', ref: 'council_runs / council_outputs: council runs and what their seats reported (GET /api/council/runs/<id>)' },
  'db:judge_verdicts': { kind: 'db', ref: 'judge_verdicts: the latest verdict per catalog entity and step' },
  'api:lanes': { kind: 'file', ref: 'the state files of the night lanes (readLanesBoard): lanes running or building' },
  'derived:links': { kind: 'derived', ref: "decision subject -> plan area ids (the prototype's staging rule), filtered to the plan's areas" },
};

/** The plan's area ids when an agent set the structure; otherwise undefined (links are then omitted, never guessed). */
function structureAreaIds(game: FloorGame): ReadonlySet<string> | undefined {
  const s = storedStructure(game);
  return s && new Set(s.structure.areas.map((a) => a.id));
}

/** The snapshot's meta words (absent ones omitted). */
function metaOf(m: { pitch?: string; genre?: string; engine?: string; phase?: string }): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of ['pitch', 'genre', 'engine', 'phase'] as const) if (m[k]) out[k] = m[k] as string;
  return out;
}

function gameInfo(game: FloorGame): FloorHall['game'] {
  const snap = game.snapshot;
  const out: FloorHall['game'] = {
    title: game.def.title,
    areas: (snap?.areas ?? []).map((a) => ({ id: a.id, label: a.label, dimensions: a.dimensions, counts: { ...a.counts }, status: a.status })),
  };
  if (snap) {
    out.meta = metaOf(snap.meta);
    out.readiness = { ...snap.readiness };
  } else {
    out.decisions = { state: 'no-source', note: `${game.def.title} has not shared its decisions with Poof yet, so nobody can say how many are open.` };
  }
  return out;
}

export function buildHall(game: FloorGame, opts: HallOpts = {}): FloorHall {
  const areaIds = opts.areaIds ?? structureAreaIds(game);
  // First: a council that finished, or that nothing works on any more, is settled before its question is read.
  settleCouncil(game);
  const ex = buildExplorations(game, { exploreDir: opts.exploreDir });
  const dec = buildDecisions(game, { areaIds, explorationsByDim: ex.byDim, studioQuestionByDim: ex.questionByDim, optionsByDim: ex.optionsByDim });
  const voice = buildVoice(game);
  const ops = buildOperations(game);
  const council = buildCouncil(game);
  const agents = buildAgents(game, { ...opts, areaIds });
  const holes = buildHoles(game);
  const takes = buildTakes(game);
  const used = new Set([...dec.used, ...ex.used, ...voice.used, ...ops.used, ...council.used, ...agents.used]);
  const sources = Object.fromEntries([...used].sort().filter((k) => HALL_SOURCES[k]).map((k) => [k, HALL_SOURCES[k]]));
  return {
    gameId: game.id,
    asOf: game.now.toISOString(),
    game: gameInfo(game),
    areas: hallAreas(),
    decisionStates: hallDecisionStates(),
    decisions: dec.decisions,
    explorations: ex.explorations,
    voice: voice.voice,
    ...(holes ? { holes } : {}),
    ...(loreBroken(game) ? { loreUnread: true as const } : {}),
    ...(takes ? { takes } : {}),
    operations: [...ops.operations, ...council.operations],
    agents: agents.agents,
    sources,
  };
}
