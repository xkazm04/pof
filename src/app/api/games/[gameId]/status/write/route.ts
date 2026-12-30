/**
 * `POST /api/games/[gameId]/status/write` `{ op, ...fields }` - the agent's door into the project status
 * (`requireOperator`). The game must resolve (`routeGame`). `op` names the
 * `@/lib/game-status/writes` operation; the rest of the body is its input:
 *  - `writeDecision`  `{ dimension, action, value?, proposal?, reason?, source?, by?, evidence? }`
 *  - `openProblem`    `{ id?, kind, dimension, severity, title, detail?, cause?, owner?, action?, by? }`
 *  - `fixProblem`     `{ id, note?, by? }`
 *  - `addEvidence`    `{ dimension | quest, name, passed, runRef?, checked?, by? }`
 *  - `importAssets`   `{ assets: [...], by? }` (GIF and audio facts measured from the files first; `data.mediaFacts` reports it, `data.homes` whose files they are)
 *  - `setMeta`        `{ pitch?, genre?, engine?, phase?, launchAt?, launchLabel?, milestones?, by? }`
 *  - `setView`        `{ target, room?, hall?, clear?, by? }` (blocks: `ViewBlockSchema` in `@pof-std/contracts`)
 *  - `setProduction`  `{ acts?, characters?, inventory?, metrics?, by? }` (each part replaces that part; `ProductionSchema`)
 *  - `logWork`        `{ id?, title?, state, room?, note?, by?, thoughtId? }` (plan or start a work run, or move one by id)
 *  - `recordMetric`   `{ id, label?, kind?, value, unit?, target?, better?, device?, note?, at?, by? }` (one tech indicator)
 *  - `submitPart`     `{ thoughtId, partIndex, items, title?, by? }` (a thought's current part; `@/lib/dispatch/thoughtStore`)
 *  - `thoughtProgress` `{ thoughtId, note, by? }` (a heartbeat while a part runs)
 *  - `setRecipe`      `{ thoughtId, recipe, by? }` (the recipe fitted to the game, part 0 of a fit)
 *  - `finishThought`  `{ thoughtId, commit?, checks?, by? }` (a session thought's end; `@/lib/dispatch/sessionFinish`)
 *  - `setStructure`   `pof.floor-structure/1` `{ groups, areas, reason, by? }` or `{ clear: true, reason, by? }` (the Floor Plan's areas)
 *  - `setLore`        `pof.lore/1` `{ asOf, characters, places, timeline, ..., by? }` (the Codex / lore room; Poof counts it)
 *  - `changeLore`     `{ lore: { asOf, characters?, ..., gaps?, sources?, remove? }, by? }` (some entries of the stored lore)
 *  - `setSurvey`      `pof.survey/1` `{ items: [{ l1, file, boundsM, ... }], by? }` (zone and arena map captures)
 *  - `setRecords`     `{ collection, label?, one?, group?, about?, parts?, records?, by? }` (the game's own records; `@/lib/game-status/records`)
 *  - `changeRecords` `{ changes, reason?, by? }` (patch the current records)
 *  - `removeRecords`  `{ collection, ids | all: true, reason, by?, basedOn? }`
 *  - `takeOver`      `{ from: { game, collection, ids | all }, collection?, as?, why?, by? }`
 *  - `settleDrift`   `{ collection, id, field, sourceAt, action, why?, by? }`
 *  - `setRules`       `{ rules, by? }` (checks the saved rules against the current records)
 *  - `removeRules`    `{ ids, reason, by? }`
 *  - `departRule`     `{ rule, reason, by? }` (records a departure from the inherited rule read as `series~<id>`)
 *  - `recordCombat`   `{ id, title, file, note?, by? }` (a combat test's result file, read live for the Combat lab; `@/lib/game-status/combat`)
 *  - `removeCombat`   `{ id, reason, by? }`
 *  - `looked`        `{ nodes, note?, by? }` (review a node of the game net)
 *  - `report`        `{ title, made, task?, by? }` (log completed work and return follow-up findings)
 * A refused or failed write answers an error envelope (400 / 404 / 409 / 500) and changes nothing.
 */
import { markLooked, report, writeImpact } from '@/lib/game-net/writes';
import { statusGateRefusal } from '@/lib/game-status/gate';
import type { NextRequest } from 'next/server';
import { requireOperator } from '@/lib/api-auth';
import { apiError, apiFault, apiSuccess } from '@/lib/api-utils';
import { routeGame } from '@/lib/game-status/routeGame';
import {
  addEvidence, fixProblem, importAssets, openProblem, setMeta, setView, writeDecision,
  type AssetInput, type DecisionWrite, type MetaInput, type ProblemInput, type ViewInput, type WriteResult,
} from '@/lib/game-status/writes';
import { addQuestEvidence, type QuestEvidenceInput } from '@/lib/game-status/questEvidence';
import { logWork, recordMetric, setProduction, type MetricInput, type ProductionInput, type WorkInput } from '@/lib/game-status/productionWrites';
import { setRecipe, submitPart, thoughtProgress } from '@/lib/dispatch/thoughtStore';
import { handInRefusal } from '@/lib/dispatch/handIn';
import { sessionBrief } from '@/lib/dispatch/sessionBrief';
import { finishThought } from '@/lib/dispatch/sessionFinish';
import { setStructure, setSurvey } from '@/lib/game-status/floorWrites';
import { setLore } from '@/lib/game-status/loreWrites';
import { changeLore } from '@/lib/game-status/loreChange';
import { changeRecords, setRecords } from '@/lib/floor/read/recordsAnswer';
import { removeRules, setRulesAndCheck } from '@/lib/game-status/rules';
import { departRule } from '@/lib/series/seriesRules';
import { removeRecords } from '@/lib/game-status/records';
import { settleDrift, takeOver } from '@/lib/series/takeOver';
import { recordCombat, removeCombat } from '@/lib/game-status/combat';
import { withMeasuredMedia } from '@/lib/game-status/mediaFacts';
import { storedAsset } from '@/lib/game-status/stamps';
import type { FinishThoughtBody, SetRecipeBody, SubmitPartBody, ThoughtProgressBody } from '@pof-std/contracts';

type Ctx = { params: Promise<{ gameId: string }> };

const STATUS_WRITE_OPS = ['writeDecision', 'openProblem', 'fixProblem', 'addEvidence', 'importAssets', 'setMeta', 'setView', 'setProduction', 'logWork', 'recordMetric', 'submitPart', 'thoughtProgress', 'setRecipe', 'finishThought', 'setStructure', 'setLore', 'changeLore', 'setSurvey', 'setRecords', 'changeRecords', 'removeRecords', 'takeOver', 'settleDrift', 'setRules', 'removeRules', 'departRule', 'recordCombat', 'removeCombat', 'looked', 'report'] as const;

type Body = Record<string, unknown>;

const HANDLERS: Record<(typeof STATUS_WRITE_OPS)[number], (gameId: string, b: Body) => WriteResult<unknown> | Promise<WriteResult<unknown>>> = {
  writeDecision: (g, b) => writeImpact(g, 'writeDecision', () => writeDecision(g, b as unknown as DecisionWrite)),
  openProblem: (g, b) => openProblem(g, b as unknown as ProblemInput),
  fixProblem: (g, b) => fixProblem(g, b as unknown as { id: string; note?: string; by?: string }),
  addEvidence: (g, b) => (b.quest !== undefined ? addQuestEvidence(g, b as unknown as QuestEvidenceInput)
    : addEvidence(g, b as unknown as { dimension: string; name: string; passed: boolean })),
  // GIF and audio facts are measured from the files before the write (`mediaFacts.ts`); the answer says what was not.
  importAssets: async (g, b) => {
    const { assets, report } = await withMeasuredMedia(g, b.assets, { stored: (id) => storedAsset(g, id) });
    const r = importAssets(g, assets as AssetInput[], typeof b.by === 'string' ? { by: b.by } : {});
    return r.ok ? { ...r, data: { ...r.data, mediaFacts: report } } : r;
  },
  setMeta: (g, b) => setMeta(g, b as MetaInput),
  setView: (g, b) => setView(g, b as unknown as ViewInput),
  setProduction: (g, b) => setProduction(g, b as ProductionInput),
  logWork: (g, b) => logWork(g, b as unknown as WorkInput),
  recordMetric: (g, b) => recordMetric(g, b as unknown as MetricInput),
  // A picture or sound the owner could not be shown refuses the part. A session thought whose part runs on by itself gets the next part's brief in the same answer.
  submitPart: (g, b) => {
    const unseen = handInRefusal(g, b);
    if (unseen) return { ok: false, error: unseen, status: 400 };
    const r = submitPart(g, b as unknown as SubmitPartBody);
    const brief = r.ok && r.data.next === 'continue' ? sessionBrief(g, r.data.thought.id) : undefined;
    return r.ok && brief ? { ...r, data: { ...r.data, brief } } : r;
  },
  thoughtProgress: (g, b) => thoughtProgress(g, b as unknown as ThoughtProgressBody),
  setRecipe: (g, b) => setRecipe(g, b as unknown as SetRecipeBody),
  finishThought: (g, b) => finishThought(g, b as unknown as FinishThoughtBody),
  setStructure: (g, b) => setStructure(g, b),
  setLore: (g, b) => setLore(g, b),
  changeLore: (g, b) => writeImpact(g, 'changeLore', () => changeLore(g, b)),
  setSurvey: (g, b) => setSurvey(g, b),
  setRecords: (g, b) => writeImpact(g, 'setRecords', () => setRecords(g, b)),
  changeRecords: (g, b) => writeImpact(g, 'changeRecords', () => changeRecords(g, b)),
  removeRecords: (g, b) => writeImpact(g, 'removeRecords', () => removeRecords(g, b)),
  takeOver: (g, b) => writeImpact(g, 'takeOver', () => takeOver(g, b)),
  settleDrift: (g, b) => writeImpact(g, 'settleDrift', () => settleDrift(g, b)),
  setRules: (g, b) => setRulesAndCheck(g, b),
  removeRules: (g, b) => removeRules(g, b),
  departRule: (g, b) => departRule(g, b),
  looked: (g, b) => markLooked(g, b),
  report: (g, b) => report(g, b),
  recordCombat: (g, b) => recordCombat(g, b),
  removeCombat: (g, b) => removeCombat(g, b),
};

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const denied = requireOperator(req);
    if (denied) return denied;
    const g = await routeGame(ctx);
    if (!g.ok) return g.res;
    const { gameId } = g;
    const b = (await req.json().catch(() => null)) as Body | null;
    if (!b || typeof b !== 'object' || Array.isArray(b)) return apiError('body must be a JSON object', 400);
    const op = b.op;
    if (typeof op !== 'string' || !(STATUS_WRITE_OPS as readonly string[]).includes(op)) {
      return apiError(`op must be one of: ${STATUS_WRITE_OPS.join(', ')}`, 400);
    }
    const input: Body = { ...b };
    delete input.op;
    const handler = HANDLERS[op as (typeof STATUS_WRITE_OPS)[number]];
    const owner = (op === 'looked' || op === 'settleDrift') && typeof input.by === 'string' && input.by.trim() === 'owner';
    if (owner) {
      const refusal = statusGateRefusal(req.headers);
      if (refusal) return apiError(refusal, 403);
    }
    const r = owner && op === 'looked' ? markLooked(gameId, input, { owner: true })
      : await handler(gameId, input);
    if (!r.ok) return apiError(r.error, r.status);
    return apiSuccess(r.data);
  } catch (e) {
    return apiFault(e, 'status write failed');
  }
}
