/**
 * `/api/council/runs` - the council runner over HTTP (`src/lib/council/runner.ts`).
 *
 *  - `POST` a `CouncilRunInput` (`{ mode, brief, seats, blind?, origin, outDir, timeoutMs?, seatTimeoutMs? }`;
 *    run default 60 min, seat default spike 40 min / others 10 min, `seatTimeoutMs` <= the run timeout), or the same with
 *    `preset: "<preset id>"` in place of `seats` (a blind run draws the preset's seats in a random order). Starts the run in the background and answers 201 with the run
 *    (`running`, outputs `pending`); poll `GET /api/council/runs/<id>`. `outDir` must be an absolute folder inside
 *    the Poof file area (`<db dir>/games/`); anything else is refused 400. Operator-guarded (it spawns CLIs).
 *    It spends model calls, so it also takes `confirmed: true`, the owner's yes: without it the answer is 400 and
 *    nothing starts. (The owner's own start in the Hall goes through `studio/submit`, where the click is the yes.)
 *  - `GET ?origin=&limit=` lists runs newest first (blind runs without seat identity).
 */
import type { NextRequest } from 'next/server';
import { apiError, apiSuccess, readJsonObject, withRoute } from '@/lib/api-utils';
import { requireOperator } from '@/lib/api-auth';
import { drawn, findPreset, seatsFrom } from '@/lib/council/presets';
import { listRuns, tryStartRun } from '@/lib/council/runner';

export const GET = withRoute(async (req: NextRequest) => {
  const sp = req.nextUrl.searchParams;
  const origin = sp.get('origin') ?? undefined;
  const limitRaw = sp.get('limit');
  const limit = limitRaw !== null ? Number(limitRaw) : undefined;
  if (limit !== undefined && (!Number.isInteger(limit) || limit < 1)) return apiError('limit must be a positive integer', 400);
  return apiSuccess({ runs: listRuns({ ...(origin ? { origin } : {}), ...(limit ? { limit } : {}) }) });
}, 'Unable to list council runs');

export const POST = withRoute(async (req: NextRequest) => {
  const denied = requireOperator(req);
  if (denied) return denied;
  const body = await readJsonObject(req);
  if (!body.ok) return body.error;
  const input: Record<string, unknown> = { ...body.data };
  if (input.preset !== undefined) {
    if (input.seats !== undefined) return apiError('give either preset or seats, not both', 400);
    const preset = typeof input.preset === 'string' ? findPreset(input.preset) : undefined;
    if (!preset) return apiError(`unknown council preset "${String(input.preset)}" (see GET /api/council/presets)`, 400);
    // A preset's order is public: a blind run in that order would name its models (A always the first one).
    input.seats = seatsFrom(input.blind === true ? drawn(preset.seats) : preset.seats);
    delete input.preset;
  }
  if (input.confirmed !== true) {
    return apiError('A council run spends model calls on the owner\'s subscriptions, so it needs the owner\'s yes. Nothing was started. '
      + 'Tell the owner the seats, the models and how long it may take; after their yes, send the same request with "confirmed": true.', 400);
  }
  delete input.confirmed;
  const r = tryStartRun(input);
  if (!r.ok) return apiError(r.error, 400);
  return apiSuccess(r.data, 201);
}, 'Unable to start the council run');
