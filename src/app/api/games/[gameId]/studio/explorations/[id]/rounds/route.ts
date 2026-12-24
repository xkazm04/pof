/**
 * `POST /api/games/[gameId]/studio/explorations/[id]/rounds` - the agent adds a round of variants
 * (`requireOperator`). Body: `{ direction, by?: 'agent' | 'council', blind?, councilRunId?, variants: [{ kind, summary,
 * body?, files?, copyFrom?, source?, recommended? }] }` (1..12 variants, labelled A, B, ... in order; `recommended: true`
 * marks the agent's recommendation, shown as a quiet badge).
 *
 * Files: `copyFrom` lists absolute files or folders inside the game folder or the Studio file area; they are copied
 * into `<round>/<label>/` (a folder's contents; `node_modules`, `.git` and links are skipped) and `files`, when given,
 * names them relative to that folder (default: every copied file, `index.html` first). Without `copyFrom`, `files`
 * must already be in the round folder. A spike's first file is its entry `.html`; an image variant needs a file.
 * Answers 201 `{ exploration }`, with `notShown` `[{ option, file, why }]` when the owner will not be able to open
 * some file (the round is still added), and `leftOut` `['<option>/<file>']` for files of a copied folder that were not
 * copied because their names say they hold secrets. The owner's override is not made here: it goes through `submit`.
 */
import type { NextRequest } from 'next/server';
import { requireOperator } from '@/lib/api-auth';
import { apiError, apiSuccess, readJsonObject } from '@/lib/api-utils';
import { exploreRoot } from '@/lib/decision-studio/fileArea';
import { notShownIn } from '@/lib/decision-studio/optionFiles';
import { studioGame } from '@/lib/decision-studio/routeHelpers';
import { settledNotice } from '@/lib/decision-studio/settledNotice';
import { addRound, type RoundInput } from '@/lib/decision-studio/studio';

type Ctx = { params: Promise<{ gameId: string; id: string }> };

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const g = await studioGame(ctx);
    if (!g.ok) return g.res;
    const denied = requireOperator(req);
    if (denied) return denied;
    const { id } = await ctx.params;
    const body = await readJsonObject(req);
    if (!body.ok) return body.error;
    const b = body.data;
    const by = b.by === undefined ? 'agent' : b.by;
    if (by !== 'agent' && by !== 'council') return apiError('by must be agent or council (an owner round comes from submit)', 400);
    const input: RoundInput = {
      direction: b.direction as string,
      by,
      ...(b.blind !== undefined ? { blind: b.blind as boolean } : {}),
      ...(b.councilRunId !== undefined ? { councilRunId: b.councilRunId as string } : {}),
      variants: b.variants as RoundInput['variants'],
    };
    const r = addRound(g.gameId, id, input);
    if (!r.ok) return apiError(r.error, r.status);
    const notShown = notShownIn(exploreRoot(g.gameId), g.gameId, r.data.id, r.data.rounds.at(-1) ?? { id: '', variants: [] });
    return apiSuccess({ exploration: r.data, ...(notShown.length ? { notShown } : {}), ...(r.leftOut ? { leftOut: r.leftOut } : {}), ...settledNotice(g.gameId, r.data.dimension) }, 201);
  } catch (e) {
    return apiError(e instanceof Error ? e.message : 'adding the round failed', 500);
  }
}
