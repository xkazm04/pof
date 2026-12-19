/**
 * `POST /api/games/[gameId]/status/write` `{ op, ...fields }` - the agent's door into the project status
 * (`requireOperator`). The game must resolve (a built-in or a registered game, `resolveGame`). `op` names the
 * `@/lib/game-status/writes` operation; the rest of the body is its input:
 *  - `writeDecision`  `{ dimension, action, value?, proposal?, reason?, source?, by?, evidence? }`
 *  - `openProblem`    `{ id?, kind, dimension, severity, title, detail?, cause?, owner?, action?, by? }`
 *  - `fixProblem`     `{ id, note?, by? }`
 *  - `addEvidence`    `{ dimension, name, passed, runRef?, checked?, by? }`
 *  - `importAssets`   `{ assets: [...], by? }`
 *  - `setMeta`        `{ pitch?, genre?, engine?, phase?, launchAt?, launchLabel?, milestones?, by? }`
 *  - `setView`        `{ target, room?, hall?, clear?, by? }` (blocks: `ViewBlockSchema` in `@pof-std/contracts`)
 *  - `setProduction`  `{ acts?, characters?, inventory?, by? }` (each part replaces that part; `ProductionSchema`)
 *  - `logWork`        `{ id?, title?, state, room?, note?, by? }` (start a work run, or move one by id)
 * A refused or failed write answers an error envelope (400 / 404 / 409 / 500) and changes nothing.
 */
import type { NextRequest } from 'next/server';
import { requireOperator } from '@/lib/api-auth';
import { apiError, apiSuccess } from '@/lib/api-utils';
import { isWellFormedGameId } from '@/lib/games/types';
import { resolveGame } from '@/lib/games/registered/registeredGames';
import {
  addEvidence, fixProblem, importAssets, openProblem, setMeta, setView, writeDecision,
  type AssetInput, type DecisionWrite, type MetaInput, type ProblemInput, type ViewInput, type WriteResult,
} from '@/lib/game-status/writes';
import { logWork, setProduction, type ProductionInput, type WorkInput } from '@/lib/game-status/productionWrites';

type Ctx = { params: Promise<{ gameId: string }> };

const STATUS_WRITE_OPS = ['writeDecision', 'openProblem', 'fixProblem', 'addEvidence', 'importAssets', 'setMeta', 'setView', 'setProduction', 'logWork'] as const;

type Body = Record<string, unknown>;

const HANDLERS: Record<(typeof STATUS_WRITE_OPS)[number], (gameId: string, b: Body) => WriteResult<unknown>> = {
  writeDecision: (g, b) => writeDecision(g, b as unknown as DecisionWrite),
  openProblem: (g, b) => openProblem(g, b as unknown as ProblemInput),
  fixProblem: (g, b) => fixProblem(g, b as unknown as { id: string; note?: string; by?: string }),
  addEvidence: (g, b) => addEvidence(g, b as unknown as { dimension: string; name: string; passed: boolean }),
  importAssets: (g, b) => importAssets(g, b.assets as AssetInput[], typeof b.by === 'string' ? { by: b.by } : {}),
  setMeta: (g, b) => setMeta(g, b as MetaInput),
  setView: (g, b) => setView(g, b as unknown as ViewInput),
  setProduction: (g, b) => setProduction(g, b as ProductionInput),
  logWork: (g, b) => logWork(g, b as unknown as WorkInput),
};

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const denied = requireOperator(req);
    if (denied) return denied;
    const { gameId } = await ctx.params;
    if (!isWellFormedGameId(gameId)) return apiError('Unknown game', 404);
    const game = resolveGame(gameId);
    if (!game.ok) return apiError(game.error, 404);
    const b = (await req.json().catch(() => null)) as Body | null;
    if (!b || typeof b !== 'object' || Array.isArray(b)) return apiError('body must be a JSON object', 400);
    const op = b.op;
    if (typeof op !== 'string' || !(STATUS_WRITE_OPS as readonly string[]).includes(op)) {
      return apiError(`op must be one of: ${STATUS_WRITE_OPS.join(', ')}`, 400);
    }
    const input: Body = { ...b };
    delete input.op;
    const r = HANDLERS[op as (typeof STATUS_WRITE_OPS)[number]](gameId, input);
    if (!r.ok) return apiError(r.error, r.status);
    return apiSuccess(r.data);
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'status write failed', 500);
  }
}
