/**
 * `FloorL0`: one game's plan (`GET /api/games/[gameId]/floor`). The derived default structure (catalog areas for a
 * catalog game, snapshot areas for a game with a status), the agent's `setStructure` override on top
 * (`./structure.ts`), and the Hall's two figures:
 *
 *  - pending decisions: measured from the decision snapshot (decisions not confirmed, locked or evidenced, over the
 *    ones that apply); `no-source` when the game has no snapshot, never 0;
 *  - working agents: the Hall's measured reading (`../hall/agents`: work-log runs + running lanes). The demo agents
 *    are dev only (`NODE_ENV !== 'production'`), taken from the approved fixture, labelled `illustrative` and kept
 *    to areas the plan draws.
 */
import { checkGameRules, ruleCounts } from '@/lib/game-status/rules';
import { RULES_ROOM } from '@/lib/game-status/ruleRoom';
import type { FloorL0, FloorL0Area } from '@/lib/floor/types';
import { floorFixture, isFixtureGameId } from '@/lib/floor/fixtures';
import { workRoomsOf } from '@/lib/workroom/workrooms';
import { CARRY_ROOM } from '@/lib/series/wire';
import { seriesForGame } from '@/lib/series/seriesDb';
import { readSeries } from '@/lib/series/seriesRead';
import { engineWord, summaryOf } from '@/lib/games/gameSummary';
import { found, type FloorBuild } from '../serve';
import { withDamage } from '../damage';
import { perRead, type FloorGame } from '../game';
import { createKeep } from '../keep';
import { lanesOf, modelSpend } from '../sources';
import { amountOf } from '@/lib/claude-terminal/spendShare';
import { buildAgents } from '../hall/agents';
import { catalogsOf } from '../l2/catalog';
import { catalogAreas } from './catalogAreas';
import { ownAreas } from './ownAreas';
import { HISTORY_ROOM, historyArea } from '../gameHistory';
import { snapshotAreas } from './snapshotAreas';
import { applyStructure, storedStructure } from './structure';
import { writtenByAgents } from './written';

/** Model spend: the studio's total, and the known share of runs that name this game (partial says what it is not). */
export function llmCostArea(game: FloorGame): FloorL0Area {
  const s = modelSpend(game.dataIds);
  const unread = 'What the studio spent on models could not be read';
  if (!s) return { id: 'llm-cost', group: 'gameplay', label: 'LLM involvement', state: 'no-source', metrics: [], note: unread, damage: unread };
  const { studio, game: own, unnamed } = s.share;
  const ofGame = !own.runs ? 'No run names this game yet'
    : `${own.runs} ${own.runs === 1 ? 'run names' : 'runs name'} this game${own.unknown ? `, ${own.unknown} with cost not known` : ''}`;
  return {
    id: 'llm-cost', group: 'gameplay', label: 'LLM involvement', state: 'partial',
    metrics: [
      { label: 'AI spend to date, all games', value: amountOf(studio), unit: 'USD' },
      ...(own.runs ? [{ label: 'AI spend in runs that name this game', value: amountOf(own), unit: 'USD' }] : []),
    ],
    note: `${ofGame}; ${unnamed.runs ? `${unnamed.runs} of ${studio.runs} runs name no game` : 'every run names its game'}. Council runs and generated voice are not in this log; what one playthrough costs is not measured yet`,
    source: 'GET /api/cli-spend',
  };
}

/** The area ids the plan draws (derived + override): the Hall links decisions to these. */
export function planAreaIds(game: FloorGame): Set<string> {
  return new Set(applyStructure(derivedAreas(game), storedStructure(game)).areas.map((a) => a.id));
}

/**
 * Areas that are a view of another area (owner, 2026-12-21: Dialogue and voice is a view of Quests). When both are
 * derived, the guest is folded into its host: no tile of its own, and the host carries the guest's figures it does
 * not already carry (by label). The guest's L1 collection still answers (`/floor/l1/dialogue`): the Quests room opens
 * it as its Dialogue lines view.
 */
export const MERGED_AREAS: Readonly<Record<string, string>> = { dialogue: 'quests' };

export function foldMergedAreas(areas: FloorL0Area[]): FloorL0Area[] {
  const ids = new Set(areas.map((a) => a.id));
  const folded = areas.filter((a) => MERGED_AREAS[a.id] && ids.has(MERGED_AREAS[a.id]));
  if (!folded.length) return areas;
  return areas.flatMap((a) => {
    if (folded.includes(a)) return [];
    const guests = folded.filter((g) => MERGED_AREAS[g.id] === a.id);
    if (!guests.length) return [a];
    const labels = new Set(a.metrics.map((m) => m.label));
    const extra = guests.flatMap((g) => g.metrics.filter((m) => !labels.has(m.label)));
    const note = [a.note, ...guests.map((g) => `${g.label} is shown inside ${a.label}`)].filter(Boolean).join('; ');
    const damage = [a.damage, ...guests.map((g) => g.damage)].filter(Boolean).join(' ');
    return [{ ...a, metrics: [...a.metrics, ...extra], ...(note ? { note: note.slice(0, 4000) } : {}), ...(damage ? { damage: damage.slice(0, 4000) } : {}) }];
  });
}

/** Shared by the plan, the Hall and the directory: counting every catalog's records is the plan's one expensive part. */
const keepAreas = createKeep<FloorL0Area[]>();

/**
 * Derived areas: the status snapshot's, the game's own collections, the sample catalogs no other area took, then LLM spend
 * and what changed in the game's folder; merged views folded.
 */
export function derivedAreas(game: FloorGame): FloorL0Area[] {
  return [...perRead(game, 'derived-areas', () => keepAreas(game, () => deriveAreas(game)))];
}

function deriveAreas(game: FloorGame): FloorL0Area[] {
  const own = ownAreas(game), named = new Set(own.map((a) => a.id));
  // A room the game's own records fill replaces a room that only says nothing fills it.
  const snap = [...snapshotAreas(game).filter((a) => !named.has(a.id)), ...own];
  const ids = new Set(snap.map((a) => a.id));
  const out = withDamage(game, foldMergedAreas([...snap, ...catalogAreas(game).filter((a) => !ids.has(a.id))]));
  const { results } = checkGameRules(game.db, game.id);
  if (results.length) {
    const { holds, broken, unknown, departed } = ruleCounts(results);
    const group = storedStructure(game)?.structure.areas.find((a) => a.id === 'vision')?.group ?? 'core';
    out.push({
      id: RULES_ROOM, label: 'Design rules', group, state: 'measured',
      metrics: [
        { label: 'hold', counts: 'rules', value: holds },
        { label: 'broken', counts: 'rules', value: broken, ...(broken ? { kind: 'alert' as const } : {}) },
        { label: 'not known', counts: 'rules', value: unknown },
        ...(departed ? [{ label: 'departed', counts: 'rules', value: departed }] : []),
      ],
      note: holds + ' hold, ' + broken + ' broken, ' + unknown + ' not known' + (departed ? ', ' + departed + ' departed' : ''),
    });
  }
  if (out.length) out.push(llmCostArea(game));
  const series = gameSeries(game);
  if (series) {
    const part = readSeries(game.db, series).parts.find((part) => part.game === game.id);
    if (part) {
      const { kept, against, 'not said': unsaid } = part.counts;
      out.push({
        id: CARRY_ROOM, label: 'Carries over', group: 'story', state: 'measured',
        metrics: [
          { label: 'kept', counts: 'entries', value: kept },
          { label: 'against', counts: 'entries', value: against, ...(against ? { kind: 'alert' as const } : {}) },
          { label: 'not said', counts: 'entries', value: unsaid },
        ],
        note: `${kept} kept, ${against} against, ${unsaid} not said`,
        source: 'Series canon',
      });
    }
  }
  return out.some((a) => a.id === HISTORY_ROOM) ? out : [...out, ...historyArea(game)];
}

const gameSeries = (game: FloorGame) => perRead(game, 'series-membership', () => seriesForGame(game.db, game.id));

export function hallFigures(game: FloorGame, areaIds: ReadonlySet<string>): FloorL0['hall'] {
  const snap = game.snapshot;
  const pendingDecisions: FloorL0['hall']['pendingDecisions'] = snap
    ? { state: 'measured', value: snap.readiness.total - snap.readiness.settled, of: snap.readiness.total, unit: 'decisions not yet settled', source: 'decision snapshot (open, asked or proposed; settled = confirmed, locked or evidenced)' }
    : { state: 'no-source', note: `${game.def.title} has no decisions recorded yet` };
  // The same reading the Hall shows (work log runs + running lanes), so the two figures cannot disagree.
  const { measured } = buildAgents(game, { demo: false, areaIds, lanes: lanesOf }).agents;
  const workingAgents: FloorL0['hall']['workingAgents'] = { state: 'measured', value: measured.value, source: measured.source };
  if (process.env.NODE_ENV !== 'production' && isFixtureGameId(game.id)) {
    const demo = floorFixture(game.id).l0.hall.workingAgents.demo;
    const agents = demo?.agents.filter((a) => areaIds.has(a.area)) ?? [];
    if (demo && agents.length) workingAgents.demo = { illustrative: true, note: demo.note, agents };
  }
  return { pendingDecisions, workingAgents };
}

function maturityOf(game: FloorGame): string | undefined {
  const snap = game.snapshot;
  if (snap) {
    const r = snap.readiness;
    // `readiness.pct` weighs proof as well as settlement, so it is never printed beside this fraction.
    return `${snap.meta.phase ?? 'in production'}; ${r.settled} of ${r.total} decisions settled${r.total ? ` (${Math.round((100 * r.settled) / r.total)}%)` : ''}`.slice(0, 4000);
  }
  const cats = catalogsOf(game);
  if (!cats.length) return undefined;
  const steps = cats.reduce((n, c) => n + c.steps.length, 0);
  return `production pipelines: ${cats.length} catalogs, ${steps} steps; no decision snapshot`;
}

export function buildL0(game: FloorGame): FloorL0 {
  const snap = game.snapshot;
  const series = gameSeries(game);
  const { groups, areas, structure } = applyStructure(derivedAreas(game), storedStructure(game));
  const written = writtenByAgents(game);
  const meta = {
    title: game.def.title,
    ...(snap?.meta.genre ? { genre: snap.meta.genre.slice(0, 600) } : {}),
    ...(snap?.meta.engine ? { engine: snap.meta.engine.slice(0, 600) } : game.def.engine.kind !== 'undecided' ? { engine: engineWord(summaryOf(game.def, false).engine) } : {}),
    ...(maturityOf(game) ? { maturity: maturityOf(game) } : {}),
    ...(snap?.meta.pitch ? { pitch: snap.meta.pitch.slice(0, 4000) } : {}),
  };
  return {
    gameId: game.id,
    asOf: game.now.toISOString(),
    meta,
    groups,
    areas,
    hall: hallFigures(game, new Set(areas.map((a) => a.id))),
    structure,
    ...workRoomsOf(game),
    ...(series ? { series: { id: series.id, title: series.title } } : {}),
    ...(written ? { written } : {}),
    ...(snap ? {
      readiness: snap.readiness,
      // `FloorL0Schema` requires an action; a problem stored without one says so instead of inventing a move.
      blockers: snap.blockers.map((b, i) => ({
        ...b, rank: b.rank ?? i + 1, ...(snap.inbox.pendingProblems?.includes(b.id) ? { answered: true as const } : {}),
        action: b.action ?? { who: b.owner ?? 'unassigned', what: unreadChoices(snap, b.id) ?? 'No action is recorded for this problem.', needsHuman: false, choices: [] },
      })),
      decisionAreas: snap.areas.map((a) => ({ id: a.id, label: a.label, dimensions: a.dimensions, counts: a.counts, status: a.status })),
    } : {}),
  };
}

const unreadChoices = (snap: NonNullable<FloorGame['snapshot']>, id: string): string | undefined =>
  snap.unreadable?.find((u) => u.what === 'problem-choices' && u.id === id)?.words;

export const l0Build: FloorBuild<FloorL0> = (game) => found(buildL0(game));
