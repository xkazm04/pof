/* eslint-disable no-console -- this is a CLI harness; stdout is its interface. */
/**
 * Strict Opus judge harness (Quality Program WS2). For each target step it fetches the stored
 * artifact, builds the versioned rubric prompt (src/lib/judge/rubrics.ts), spawns the Claude
 * Code CLI at the model-policy's judge model+effort (default opus/high) — Reading the local
 * image for media so Opus judges it with vision — parses the JSON verdict, and POSTs it to
 * /api/judge-verdicts stamped with model, effort, and RUBRIC_VERSION.
 *
 * The judge is CANON-AWARE: every prompt carries (a) the project's binding design rules for the
 * catalog (global + catalog-scoped CANON_SEED — the same canon that prefixes Produce prompts) so
 * it stops penalizing content for correctly following project law (a Unique's power in a
 * rule-changing mod, a resident audio budget within the ≤8 MB cap, the project's rarity ladder),
 * and (b) a compact projection of the entity's OTHER steps so it verifies cross-references
 * instead of flagging sibling-consistent values as "invented". Canon never lowers the bar — a
 * genuine canon violation is itself scored down. Verdicts are stamped [rubric vN+canon].
 *
 *   npx tsx scripts/judge-run.ts --catalog items [--step "Icon 2D Art"] [--limit N] [--dry]
 *   npx tsx scripts/judge-run.ts --all            # every catalog with a judgeable deliverable
 *   npx tsx scripts/judge-run.ts --catalog items --median 3   # variance-robust near the 90 line
 *   npx tsx scripts/judge-run.ts --catalog items --no-canon    # A/B: disable canon+sibling context
 *   npx tsx scripts/judge-run.ts --catalog items --no-nested      # A/B opt-out: pre-v4 sibling projection (nested projection is ON by default as of rubric v4)
 *   npx tsx scripts/judge-run.ts --catalog items --force-budget  # proceed despite a budget refusal
 *   npx tsx scripts/judge-run.ts --catalog items --rejudge       # re-judge even unchanged steps
 *   npx tsx scripts/judge-run.ts --all --concurrency 4           # bounded pool (default 4)
 *   npx tsx scripts/judge-run.ts --calibrate [--dry]             # anti-drift: score the labelled set
 *
 * CALIBRATE: `--calibrate` scores the calibration set served by GET /api/judge-calibration
 * (human labels given in the /status Evidence modal, each bound to the content hash and rubric
 * version it was given against, plus the remaining provisional seeds in
 * `src/lib/judge/calibration.ts`; labels whose content or rubric moved are listed as EXCLUDED and
 * never counted) with the same prompt/median/spend machinery as a fleet sweep and reports per-target agreement plus
 * the aggregate rate, then APPENDS the run to `~/.pof/judge-calibration.jsonl` so drift between
 * runs is comparable. It writes NOTHING to `judge_verdicts` — measuring the judge must not
 * re-grade live content as a side effect. Enforcement is scoped to NON-provisional targets (the
 * seeds are provisional; only a bench label confirms a target, and under 10 confirmed the standing
 * is UNDERSAMPLED, not a green); exit
 * code 4 means the measured rate is under `CALIBRATION_THRESHOLD`. `--dry` plans it for free.
 *
 * SKIP: a step whose stored verdict is BOUND to the content on record (same `stepContentHash`
 * under the current scheme, same rubric version) is skipped by default — the judgment already
 * exists and would cost an Opus draw to reproduce. Every skip prints its reason, so a skipped
 * step is never mistaken for a judged one. `--rejudge` forces the whole sweep.
 *
 * OPERATIONAL TRAP (2026-07-29): stripping `produceDirection` out of the judged PAYLOAD (see
 * `buildPayload`) does not move `stepContentHash` — `produceDirection` was never in
 * `contentHash.ts`'s `VOLATILE_KEYS`, so it was already counted toward the hash, and it stays
 * that way here on purpose (changing it would bump `CONTENT_HASH_SCHEME` and unbind every stored
 * hash). Nor does the strip touch `RUBRIC_VERSION`. So a verdict recorded from a CONTAMINATED
 * pre-fix payload still reads as "unchanged" (`judgeSkipDecision`, fleetPlan.ts:52-72) against the
 * unchanged artifact and is SKIPPED by default — re-baselining those contaminated verdicts after
 * this fix ships REQUIRES `--rejudge`, or the fix will look inert (nothing gets re-judged).
 *
 * SPEND: every spawn is recorded through the same `recordSpend` seam as every other CLI
 * invocation in this app (task types `judge-content` / `judge-visual`, module `judge`, one row
 * per DRAW labelled with its catalog::step [entity]), and every spawn is gated by the same
 * `evaluatePreflight` guardrail — so a configured budget can refuse this run and the Spend tab's
 * total is no longer structurally incomplete after a fleet run. Spend goes DIRECT to SQLite (the
 * script already opens the DB for the model policy), so metering adds no dev-server coupling
 * beyond the artifact/verdict fetches this harness has always needed.
 *
 * BUDGET STOP — DRAIN, NEVER KILL (stated policy, see `stopRun`): when the gate trips mid-run no
 * NEW spawn is created — `runDrainPool` claims no further target and `drawJudge` takes no further
 * draw of a step it has already begun — but draws ALREADY in flight are awaited, because a draw's
 * cost only arrives in the CLI's closing envelope and killing one would burn the tokens while
 * making them unmeasurable. So a stop can overshoot by up to CONCURRENCY draws, and the closing
 * report states it: actual spend vs the ceiling the run started with (`judgeSpendCeiling`), how
 * much was spent AFTER the stop, how many draws were drained, and how many spawns reported no
 * cost — an unmeasured spawn is not a free one, so the printed total is flagged as a FLOOR.
 */
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { appData, appOrigin, writeHeaders } from './app.mjs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BANDS, buildRubricPrompt, parseJudgeResult, RUBRIC_VERSION, type JudgeResult } from '../src/lib/judge/rubrics';
import { deliverableClassOf, type DeliverableClass } from '../src/lib/judge/dimensions';
import { judgeClassOf } from '../src/lib/judge/rejudgePlan';
import { getModelPolicy, MODEL_IDS } from '../src/lib/model-policy';
import { recordSpend, getBudgetStatus, getTaskTypeEstimate } from '../src/lib/cli-spend-db';
import { formatUsd } from '../src/lib/cli-spend/format';
import {
  judgeBudgetGate,
  judgeSpendCeiling,
  judgeSpendRecord,
  judgeTaskType,
  parseCliJsonRun,
  summarizeJudgeSpend,
  type CliRunMetrics,
  type JudgeSpendTotals,
  type JudgeTaskType,
} from '../src/lib/judge/spendMeter';
import {
  DEFAULT_JUDGE_CONCURRENCY,
  indexVerdicts,
  judgeSkipDecision,
  runDrainPool,
  verdictKey,
  type PriorVerdict,
} from '../src/lib/judge/fleetPlan';
import {
  appendCalibrationRun,
  bandOf,
  buildCalibrationRun,
  calibrationDrift,
  calibrationKey,
  CALIBRATION_THRESHOLD,
  evaluateCalibration,
  latestCalibrationRun,
  readCalibrationHistory,
  type CalibrationTarget,
} from '../src/lib/judge/calibration';
import { calibrationTargetsFromResponse } from '../src/lib/judge/calibrationLabels';
import { getStepFact, isSyntheticEntity } from '../src/lib/status/statusModel';
import { canonContextFor } from '../src/lib/catalog/canon/canonContext';
import { CANON_SEED } from '../src/lib/catalog/canon/canon-seed';
import { buildSiblingContext } from '../src/lib/judge/siblingContext';
import { stripNonContent } from '../src/lib/judge/payload';
import { stepContentHash } from '../src/lib/judge/contentHash';
import { STORED_FINDINGS_CAP } from '../src/components/layout-lab/steps/ux/judgeVerdictRecord';
import { runOutcome, storeVerdict, tallyOutcomes, type JudgeOutcome } from './judge/recordVerdict';
import stepFacts from '../src/lib/status/step-facts.json';

/** All catalog ids (for --all), from the authoritative step-facts map. */
function allCatalogs(): string[] {
  return [...new Set((stepFacts as { steps: { catalogId: string }[] }).steps.map((s) => s.catalogId))].sort();
}

const ORIGIN = appOrigin(['POF_JUDGE_ORIGIN']);
const arg = (k: string) => { const i = process.argv.indexOf(`--${k}`); return i >= 0 ? (process.argv[i + 1]?.startsWith('--') ? '' : process.argv[i + 1]) : undefined; };
const has = (k: string) => process.argv.includes(`--${k}`);
const DRY = has('dry');
/** Draws per step; the median is recorded. Odd values only (2 would tie-break downward). */
const MEDIAN = Math.max(1, Number(arg('median') ?? 1));
/** A/B escape hatch: judge canon-blind (no canon, no sibling context) to measure canon's effect. */
const NO_CANON = has('no-canon');
/** Operator override: proceed even when the budget guardrail refuses. Never the default. */
const FORCE_BUDGET = has('force-budget');
/** Re-judge every target, including steps whose stored verdict still binds to their content. */
const REJUDGE = has('rejudge');
/** Opt-out: exclude bounded nested objects from the sibling projection (default ON as of rubric v4 — Task 4 A/Bs this). */
const NO_NESTED = has('no-nested');
/** In-flight judge spawns. Bounded — each worker holds a real Claude CLI process. */
const CONCURRENCY = Math.max(1, Number(arg('concurrency') ?? DEFAULT_JUDGE_CONCURRENCY));
/** Anti-drift mode: score the calibration bench's set (GET /api/judge-calibration) and report agreement. */
const CALIBRATE = has('calibrate');

type Artifact = { entityId: string; step: string; status: string; data: Record<string, unknown> };

// ── Spend metering ───────────────────────────────────────────────────────────
/** Running totals so a fleet run's cost is attributable per step AND in aggregate. */
const spend: JudgeSpendTotals = { costUsd: 0, spawns: 0, unknownCost: 0 };
/** Set once the budget guardrail refuses mid-run; stops scheduling further spawns. */
let budgetStop: string | null = null;
/** What had been spent at the INSTANT the gate tripped — the baseline every overshoot is measured from. */
let spendAtStop: JudgeSpendTotals | null = null;
/** The headroom this run started with (min of the configured daily/monthly remainders), if any. */
let runCeilingUsd: number | null = null;

/**
 * Trip the budget stop.
 *
 * STOP POLICY — DRAIN, NEVER KILL (stated, not incidental). From here on no NEW spawn is
 * created: `runDrainPool` stops claiming targets and `drawJudge` stops taking further draws of
 * a step it has already begun. Draws ALREADY in flight are awaited to completion, because a
 * judge draw's cost only arrives in the CLI's closing JSON envelope — killing one would still
 * burn the tokens while making them unmeasurable, and a half-read stdout could be parsed into a
 * partial verdict. So the ceiling can be overshot by up to CONCURRENCY draws, and that overshoot
 * is MEASURED (`spendAtStop`) and REPORTED at the end rather than implied away.
 */
function stopRun(reason: string): void {
  if (budgetStop) return; // first stop wins — later refusals are the same event
  budgetStop = reason;
  spendAtStop = { ...spend };
}

/**
 * Ask the shared pre-flight guardrail whether this class of judge spawn may run, reading the
 * live budget + this task type's historical average from SQLite. A headless harness has nobody
 * to answer a confirm dialog, so a `warn` is a hard refusal unless `--force-budget`.
 */
function budgetGate(taskType: JudgeTaskType): { refuse: boolean; reasons: string[] } {
  const b = getBudgetStatus();
  const gate = judgeBudgetGate({
    taskType,
    estimate: getTaskTypeEstimate(taskType),
    budget: {
      dailyExceeded: b.dailyExceeded,
      monthlyExceeded: b.monthlyExceeded,
      dailyRemainingUsd: b.dailyRemainingUsd,
      monthlyRemainingUsd: b.monthlyRemainingUsd,
    },
  });
  return { refuse: gate.refuse && !FORCE_BUDGET, reasons: gate.reasons };
}

/** Persist one spawn's cost through the app's single spend seam. Never throws. */
function meter(taskType: JudgeTaskType, label: string, m: CliRunMetrics): void {
  spend.spawns += 1;
  spend.costUsd += m.costUsd;
  if (!m.costKnown) spend.unknownCost += 1;
  try {
    // Cost is attributable per run, not one opaque total: the label names the exact
    // catalog::step [entity] draw this spawn paid for.
    recordSpend(judgeSpendRecord(taskType, label, m));
  } catch (e) {
    console.error('  ! spend not recorded:', e instanceof Error ? e.message : e);
  }
}

async function fetchArtifacts(catalogId: string): Promise<Artifact[]> {
  const stored = await appData(`${ORIGIN}/api/pipeline-artifacts?catalogId=${catalogId}`);
  return (stored?.artifacts ?? stored ?? []) as Artifact[];
}

/**
 * Stored verdicts for a catalog, indexed by (entity, step, judge class). This is what makes the
 * skip decision possible: each row carries the `content_hash` of the content it judged.
 * A fetch failure yields an EMPTY index — degrading to "judge everything" (the old behaviour),
 * never to "skip everything".
 */
async function fetchVerdictIndex(catalogId: string): Promise<Map<string, PriorVerdict>> {
  try {
    const j = await (await fetch(`${ORIGIN}/api/judge-verdicts?catalogId=${catalogId}`)).json();
    const rows = (j.data ?? []) as Array<PriorVerdict & { entityId: string; step: string }>;
    return indexVerdicts(Array.isArray(rows) ? rows : []);
  } catch {
    return new Map();
  }
}

/** Extract the judge payload for a deliverable class. Returns null if not judgeable here. */
function buildPayload(cls: DeliverableClass, art: Artifact, tmpDir: string): { payload: string; imageFile?: string } | null {
  const d = art.data ?? {};
  if (cls === 'text-config') {
    return { payload: '```json\n' + JSON.stringify(stripNonContent(d), null, 2) + '\n```' };
  }
  if (cls === '2d-art' || cls === 'ui-glyph' || cls === 'ui-sheet' || cls === 'ui-diagram' || cls === '3d-mesh') {
    const gh = d.genHistory as { batches?: { candidates?: { id?: string; swatch?: string; imageUrl?: string }[] }[]; selectedId?: string } | undefined;
    const cands = gh?.batches?.flatMap((b) => b.candidates ?? []) ?? [];
    const sel = cands.find((c) => c.id === gh?.selectedId) ?? cands[0];

    // (a) An image EMBEDDED in the candidate as a data-URL swatch — how the early gap-loop
    // batches injected gated art.
    const m = typeof sel?.swatch === 'string' ? sel.swatch.match(/^url\(data:image\/(\w+);base64,(.+)\)$/) : null;
    if (m) {
      const file = join(tmpDir, `${art.entityId}__${cls}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`);
      writeFileSync(file, Buffer.from(m[2], 'base64'));
      return { payload: `Use the Read tool to view the image at:\n${file}\nThen judge it.`, imageFile: file };
    }

    // (b) An image SERVED from the generated library — how `/api/pipeline-artifacts/bind-icons`
    // records art. The judge must be able to see that art too, or every library-bound step
    // silently drops out of judging ("no judgeable payload") while looking judged on the map.
    // The URL is mapped back to its own allow-listed directory, never to an arbitrary path.
    const served = typeof sel?.imageUrl === 'string' ? sel.imageUrl : null;
    const icon = served?.match(/^\/api\/visual-gen\/icon\/([^/?#]+)$/);
    const asset = served?.match(/^\/api\/visual-gen\/asset\/([^/?#]+)$/);
    const hit = icon ? ['icons', icon[1]] : asset ? ['triposr', asset[1]] : null;
    if (hit) {
      const onDisk = join(process.cwd(), 'generated', hit[0], decodeURIComponent(hit[1]));
      if (existsSync(onDisk)) {
        return { payload: `Use the Read tool to view the image at:\n${onDisk}\nThen judge it.`, imageFile: onDisk };
      }
    }
    return null;
  }
  return null; // audio → human judge; skip in this harness
}

/**
 * Spawn the Claude CLI headless at the policy model+effort; return the final text WITH its
 * metered cost/usage.
 *
 * `--output-format json` (was `text`) is what makes the spawn meterable — the envelope carries
 * `total_cost_usd` / `usage` / `duration_ms` alongside the same final `result` text the judge
 * parser has always read. Nothing about the prompt, model, effort or rubric changes.
 *
 * `--dangerously-skip-permissions` is REQUIRED here, not incidental: a media judgment feeds the
 * judge a `Read` instruction for a temp PNG this script just wrote (see `buildPayload`), and
 * stdin is the prompt pipe — there is no interactive channel to approve the tool call on. The
 * spawn is otherwise read-only (judge a file, print JSON) and now fully metered.
 */
function runClaude(prompt: string, modelId: string, effort: string): Promise<CliRunMetrics> {
  return new Promise((resolve, reject) => {
    const args = ['-p', '-', '--model', modelId, '--effort', effort, '--output-format', 'json', '--dangerously-skip-permissions'];
    const child = spawn('claude', args, { shell: true });
    let out = '', err = '';
    child.stdout.on('data', (d) => (out += d));
    child.stderr.on('data', (d) => (err += d));
    child.on('error', reject);
    child.on('close', (code) => (code === 0 || out ? resolve(parseCliJsonRun(out)) : reject(new Error(`claude exit ${code}: ${err.slice(0, 300)}`))));
    child.stdin.write(prompt); child.stdin.end();
  });
}

type Plan =
  | { kind: 'none' }
  | { kind: 'note'; text: string }
  | { kind: 'judge'; cls: DeliverableClass };

/**
 * Decide, WITHOUT spawning anything, what should happen to one artifact. Cheap and pure enough
 * to run over every row of every catalog — which is what lets `--dry` report the exact spawn
 * count a real run would make.
 */
function planOne(catalogId: string, art: Artifact, classFilter: Set<string> | null, verdicts: Map<string, PriorVerdict>): Plan {
  if (isSyntheticEntity(art.entityId)) return { kind: 'note', text: `${catalogId}::${art.step} [${art.entityId}] — test fixture, not content` };
  const fact = getStepFact(catalogId, art.step);
  const cls = deliverableClassOf(fact?.deliverable ?? '', catalogId, art.step);
  if (!cls) return { kind: 'none' };
  if (classFilter && !classFilter.has(cls)) return { kind: 'none' };

  const decision = judgeSkipDecision({
    data: art.data,
    prior: verdicts.get(verdictKey(art.entityId, art.step, judgeClassOf(cls))),
    rubricVersion: RUBRIC_VERSION,
    force: REJUDGE,
  });
  // Skipping is VISIBLE: the reason is printed, so a skipped step can never read as a judged one.
  if (decision.skip) return { kind: 'note', text: `SKIP ${catalogId}::${art.step} [${art.entityId}] — ${decision.reason}` };
  return { kind: 'judge', cls };
}

/** The rubric prompt for one artifact, or null when this step has no judgeable payload. */
function prepareJudge(catalogId: string, art: Artifact, cls: DeliverableClass, entityArtifacts: Artifact[], tmpDir: string): { prompt: string; imageFile?: string; canon: boolean; sibling: boolean } | null {
  const payload = buildPayload(cls, art, tmpDir);
  if (!payload) return null;

  // Canon-aware context: the catalog's binding design rules + the entity's sibling steps. Text
  // configs get the sibling cross-reference surface; media steps only get canon (their siblings
  // are images/data the text projection can't summarize usefully).
  const canonContext = NO_CANON ? undefined : canonContextFor(CANON_SEED, catalogId) || undefined;
  const siblingContext = NO_CANON || cls !== 'text-config'
    ? undefined
    : buildSiblingContext(entityArtifacts.filter((a) => a.entityId === art.entityId).map((a) => ({ step: a.step, data: a.data ?? {} })), art.step, { includeNested: !NO_NESTED }) || undefined;

  const prompt = buildRubricPrompt(cls, {
    subject: `${catalogId} :: ${art.step} (entity ${art.entityId})`,
    payload: payload.payload,
    canonContext,
    siblingContext,
  });
  return { prompt, imageFile: payload.imageFile, canon: !!canonContext, sibling: !!siblingContext };
}

/**
 * Draw the judge and keep the MEDIAN score.
 *
 * A single strict-judge draw has ~+/-5 run-to-run variance, so a step whose true quality sits
 * near the 90 line flaps across it between judgings. --median N draws N times and keeps the
 * MEDIAN (never the max: best-of-N would silently inflate every borderline cell into green).
 * Every spawn is metered here, so both the fleet sweep and `--calibrate` pay through one seam.
 *
 * A budget stop is honoured BETWEEN draws (see {@link stopRun}): the draw in flight is drained,
 * but the 2nd/3rd draw of a `--median 3` step is not yet in flight and is therefore never
 * started. Without this, one stop could still buy CONCURRENCY x MEDIAN more Opus draws. The
 * step then reports a median of fewer draws — visible in the `[median-of-N]` tag, not hidden.
 */
async function drawJudge(prompt: string, taskType: JudgeTaskType, label: string, policy: { cliModel: string; effort: string }): Promise<{ res: JudgeResult | null; scores: number[]; costUsd: number; cutShort: boolean }> {
  const draws: JudgeResult[] = [];
  let costUsd = 0;
  let taken = 0;
  for (let i = 0; i < MEDIAN; i++) {
    if (i > 0 && budgetStop) break; // a draw not yet started is not in flight — do not start it
    const m = await runClaude(prompt, policy.cliModel, policy.effort);
    taken++;
    meter(taskType, `${label} draw ${i + 1}/${MEDIAN}`, m);
    costUsd += m.costUsd;
    const res = parseJudgeResult(m.text);
    if (res) draws.push(res);
  }
  const sorted = [...draws].sort((a, b) => a.score - b.score);
  return {
    res: sorted.length ? sorted[Math.floor((sorted.length - 1) / 2)] : null,
    scores: sorted.map((d) => d.score),
    costUsd,
    cutShort: taken < MEDIAN,
  };
}

async function judgeOne(catalogId: string, art: Artifact, cls: DeliverableClass, entityArtifacts: Artifact[], tmpDir: string, policy: { cliModel: string; effort: string; modelId: string }): Promise<JudgeOutcome> {
  const prep = prepareJudge(catalogId, art, cls, entityArtifacts, tmpDir);
  if (!prep) return { skipped: `${catalogId}::${art.step} — no judgeable ${cls} payload` };
  if (DRY) return { dry: `${catalogId}::${art.step} [${cls}] canon=${prep.canon ? 'y' : 'n'} sib=${prep.sibling ? 'y' : 'n'} → ${prep.imageFile ?? 'text'} (${prep.prompt.length} chars)` };

  // Every spawn is gated then metered. The gate is re-read per step (not once per run) so a
  // budget crossed mid-fleet actually STOPS the remaining spawns instead of only the first one.
  const taskType = judgeTaskType(cls);
  const gate = budgetGate(taskType);
  if (gate.refuse) {
    stopRun(`budget guardrail refused ${taskType}: ${gate.reasons.join(' ')} — re-run with --force-budget to override`);
    return { error: `${catalogId}::${art.step} — REFUSED by budget guardrail` };
  }

  const drawn = await drawJudge(prep.prompt, taskType, `${catalogId}::${art.step} [${art.entityId}]`, policy);
  const costTag = ` ${formatUsd(drawn.costUsd)}${drawn.cutShort ? ' (draws cut short by the budget stop)' : ''}`;
  if (!drawn.res) return { error: `${catalogId}::${art.step} — no parseable verdict in ${MEDIAN} draw(s)${costTag}` };
  const res = drawn.res;
  // Verdict follows the MEDIAN score, not the drawn verdict of that sample.
  const verdict: 'pass' | 'fail' = res.score >= BANDS.shippable ? 'pass' : 'fail';
  const spread = drawn.scores.length > 1 ? ` [median-of-${drawn.scores.length}: ${drawn.scores.join(',')}]` : '';

  const judge = judgeClassOf(cls);
  const canonTag = NO_CANON ? '' : '+canon';
  // Persist the median draw's per-dimension scores (WS2) so the detail views can show WHERE
  // the asset is weak, not just the aggregate. Absent/empty → omitted (column stays NULL).
  const dimensions = res.dimensions && Object.keys(res.dimensions).length ? res.dimensions : undefined;
  const body = {
    catalogId, entityId: art.entityId, step: art.step, judge,
    verdict, score: res.score,
    findings: `[rubric v${RUBRIC_VERSION}${canonTag}]${spread} ${res.findings} FIX: ${res.fix}`.slice(0, STORED_FINDINGS_CAP),
    model: policy.modelId, effort: policy.effort, rubricVersion: RUBRIC_VERSION,
    // The content this judge READ. Without it the route binds to whatever is on record when the
    // POST lands, minutes later, and a re-produce in between would inherit this verdict as current.
    contentHash: stepContentHash(art.data ?? {}),
    ...(dimensions ? { dimensions } : {}),
  };
  const line = `${verdict.toUpperCase()} ${res.score} ${catalogId}::${art.step} [${cls}]${spread}${costTag}`;
  const refused = await storeVerdict(ORIGIN, writeHeaders(), body);
  return refused ? { error: `${line} (NOT STORED: ${refused})` } : { verdict: line };
}

// ── Calibration (--calibrate) ────────────────────────────────────────────────
/**
 * Score the calibration bench's targets and report how far the judge sits from the human.
 *
 * The set comes from GET /api/judge-calibration through `calibrationTargetsFromResponse` — the
 * confirmed, content-bound store labels plus the remaining provisional seeds. There is NO fallback
 * to the seed constant: a run that could not read the confirmed labels would silently measure
 * against none of them, so an unreachable or malformed read stops the run (exit 1).
 *
 * This is the mode the calibration module's threshold claim rests on: without it, `CALIBRATION`
 * and `computeAgreement` had ZERO consumers and the documented "guard test enforces 85%" was a
 * claim nothing could check — while the judge's verdicts really do downgrade a step to `fail`.
 *
 * It reuses the fleet's own machinery deliberately: the SAME `prepareJudge` prompt (canon +
 * sibling context, honouring `--no-canon` / `--no-nested`), the SAME `drawJudge` median policy,
 * and the SAME `budgetGate` + `meter` spend seam — a calibration draw is a real Opus draw and is
 * billed like one. It records NOTHING to `judge_verdicts`: calibration is measurement of the
 * judge, not a judgment of the content (a verdict written here would re-grade live steps as a
 * side effect of an audit). The run IS appended to the calibration history so drift between runs
 * is comparable rather than scrolling past in a terminal.
 *
 * Returns the process exit code: 4 when the measured rate is under the threshold.
 */
async function calibrate(tmpDir: string, policy: { cliModel: string; effort: string; modelId: string }): Promise<number> {
  const scores: Record<string, number> = {};
  const unscored: Record<string, string> = {};
  let body: unknown;
  try {
    body = await (await fetch(`${ORIGIN}/api/judge-calibration`)).json();
  } catch (e) {
    console.error(`calibrate: calibration labels unreachable at ${ORIGIN} (${e instanceof Error ? e.message : String(e)}) — is the dev server running?`);
    return 1;
  }
  const loaded = calibrationTargetsFromResponse(body);
  if (!loaded.ok) { console.error(`calibrate: ${loaded.error}`); return 1; }
  const calTargets = loaded.data.targets;
  const byCatalog = new Map<string, CalibrationTarget[]>();
  for (const t of calTargets) byCatalog.set(t.catalogId, [...(byCatalog.get(t.catalogId) ?? []), t]);
  const confirmed = calTargets.filter((t) => !t.provisional).length;

  console.log(
    `calibrate: ${calTargets.length} target(s), ${confirmed} with a CONFIRMED human label ` +
    `(${calTargets.length - confirmed} provisional), threshold ${(CALIBRATION_THRESHOLD * 100).toFixed(0)}%, ` +
    `median-of-${MEDIAN} — verdicts are NOT recorded (measurement only)`,
  );
  for (const x of loaded.data.excluded) {
    console.log(`  EXCLUDED ${x.key} — human ${x.label}: ${x.reason} (not counted; re-label it in the /status Evidence modal)`);
  }

  for (const [catalogId, targets] of byCatalog) {
    // An unreachable catalog is reported AS unreachable, never as "no stored artifact" — a
    // calibration that could not read the content must not read like content that is missing.
    let fetchError: string | null = null;
    const arts = budgetStop ? [] : await fetchArtifacts(catalogId).catch((e: unknown) => {
      fetchError = `artifacts unreachable at ${ORIGIN} (${e instanceof Error ? e.message : String(e)}) — is the dev server running?`;
      return [] as Artifact[];
    });
    for (const t of targets) {
      const key = calibrationKey(t);
      const tag = t.provisional ? ' (provisional)' : '';
      if (budgetStop) { unscored[key] = 'budget guardrail stopped the run before this target'; continue; }
      if (fetchError) { unscored[key] = fetchError; console.log(`  UNSCORED ${key} — ${fetchError}`); continue; }
      const art = arts.find((a) => a.entityId === t.entityId && a.step === t.step);
      if (!art) { unscored[key] = 'no stored artifact'; console.log(`  UNSCORED ${key} — no stored artifact`); continue; }
      const cls = deliverableClassOf(getStepFact(catalogId, t.step)?.deliverable ?? '', catalogId, t.step);
      if (!cls) { unscored[key] = 'step has no judgeable deliverable class'; console.log(`  UNSCORED ${key} — no judgeable deliverable class`); continue; }
      const prep = prepareJudge(catalogId, art, cls, arts, tmpDir);
      if (!prep) { unscored[key] = `no judgeable ${cls} payload`; console.log(`  UNSCORED ${key} — no judgeable ${cls} payload`); continue; }
      if (DRY) { unscored[key] = 'dry run — not drawn'; console.log(`  DRY ${key} [${cls}] human ${t.label}${tag} → ${prep.imageFile ?? 'text'} (${prep.prompt.length} chars)`); continue; }

      const taskType = judgeTaskType(cls);
      const gate = budgetGate(taskType);
      if (gate.refuse) {
        stopRun(`budget guardrail refused ${taskType}: ${gate.reasons.join(' ')} — re-run with --force-budget to override`);
        unscored[key] = 'refused by the budget guardrail';
        continue;
      }
      const drawn = await drawJudge(prep.prompt, taskType, `calibration ${key}`, policy);
      if (!drawn.res) { unscored[key] = `no parseable verdict in ${MEDIAN} draw(s)`; console.log(`  UNSCORED ${key} — no parseable verdict in ${MEDIAN} draw(s) ${formatUsd(drawn.costUsd)}`); continue; }
      scores[key] = drawn.res.score;
      const band = bandOf(drawn.res.score);
      const spread = drawn.scores.length > 1 ? ` [median-of-${drawn.scores.length}: ${drawn.scores.join(',')}]` : '';
      console.log(`  ${band === t.label ? 'AGREE   ' : 'DISAGREE'} ${key} — human ${t.label}${tag}, judge ${band} (${drawn.res.score})${spread} ${formatUsd(drawn.costUsd)}`);
    }
  }

  const prev = latestCalibrationRun();
  const run = buildCalibrationRun({
    targets: calTargets, scores, unscored,
    rubricVersion: RUBRIC_VERSION, model: policy.modelId, effort: policy.effort,
    spend: { costUsd: spend.costUsd, spawns: spend.spawns, unknownCost: spend.unknownCost },
  });
  const verdict = evaluateCalibration(run, RUBRIC_VERSION);
  console.log(`calibration: ${verdict.message}`);
  for (const d of run.overall.disagreements) console.log(`  disagreement: ${d.key} — human ${d.human}, judge ${d.judge} (${d.score})`);
  console.log(`  scored ${run.overall.scored}/${run.overall.total}; ${run.confirmed.scored} confirmed target(s) back the enforced rate`);
  // Calibration draws are real Opus draws — reported against the ceiling like any fleet run.
  if (!DRY) {
    const report = summarizeJudgeSpend({ totals: spend, ceilingUsd: runCeilingUsd, atStop: spendAtStop, stopReason: budgetStop });
    for (const line of report.lines) console.log('  ' + line);
  }

  if (DRY) {
    console.log('  (dry run — nothing was judged and nothing was persisted)');
    return 0;
  }
  const saved = appendCalibrationRun(run);
  if (saved.ok) console.log(`  persisted → ${saved.data} (${readCalibrationHistory().length} run(s) on record)`);
  else console.error(`  ! NOT PERSISTED — ${saved.error}; this run exists only in the output above`);

  const drift = calibrationDrift(prev, run);
  if (prev) {
    const delta = drift.rateDelta === null ? 'n/a' : `${drift.rateDelta >= 0 ? '+' : ''}${(drift.rateDelta * 100).toFixed(0)}pp`;
    const pp = (d: number | null) => (d === null ? 'n/a' : `${d >= 0 ? '+' : ''}${(d * 100).toFixed(0)}pp`);
    const rubricNote = drift.rubricChanged ? ` -> v${run.rubricVersion} (RUBRIC CHANGED: deltas cross a ruler change)` : '';
    console.log(`  drift vs ${prev.ranAt} (rubric v${prev.rubricVersion}${rubricNote}): rate ${delta}, confirmed (enforced) rate ${pp(drift.confirmedRateDelta)}, ${drift.moved.length} target(s) changed band${drift.setChanged.length ? `, ${drift.setChanged.length} target(s) entered/left the set` : ''}`);
    for (const m of drift.moved) console.log(`    ${m.key}: ${m.from ?? 'unscored'} (${m.fromScore ?? '—'}) → ${m.to ?? 'unscored'} (${m.toScore ?? '—'})`);
  }
  if (budgetStop) console.error(`STOPPED — ${budgetStop}`);
  return verdict.belowThreshold ? 4 : 0;
}

async function main() {
  const pol = getModelPolicy('judge-content'); // judge-visual shares this policy today
  const policy = { cliModel: pol.model, modelId: MODEL_IDS[pol.model], effort: pol.effort };
  const tmpDir = join(tmpdir(), 'pof-judge'); mkdirSync(tmpDir, { recursive: true });

  const catalogs = has('all') ? allCatalogs() : arg('catalog') ? [arg('catalog') as string] : [];
  const stepFilter = arg('step');
  const entityFilter = arg('entity');
  const classFilter = arg('classes') ? new Set(arg('classes')!.split(',')) : null;
  const limit = arg('limit') ? Number(arg('limit')) : Infinity;

  console.log(`judge: model=${policy.cliModel} effort=${policy.effort} rubric=v${RUBRIC_VERSION}${NO_CANON ? '' : '+canon'} ${CALIBRATE ? 'mode=calibrate' : `catalogs=${catalogs.length}`} classes=${classFilter ? [...classFilter].join('+') : 'all'} dry=${DRY} concurrency=${CONCURRENCY} skip-unchanged=${REJUDGE ? 'off (--rejudge)' : 'on'}`);

  // Up-front budget gate — refuse the whole fleet before the first Opus spawn rather than
  // discovering the ceiling halfway through it. A dry run never spawns, so it is never gated.
  if (!DRY) {
    for (const t of ['judge-content', 'judge-visual'] as JudgeTaskType[]) {
      const g = budgetGate(t);
      if (g.refuse) {
        console.error(`REFUSED — ${t}: ${g.reasons.join(' ')}`);
        console.error('Raise the budget (Spend tab) or re-run with --force-budget.');
        process.exit(3);
      }
    }
  }

  // The headroom this run starts with, so the end-of-run report can state spend AGAINST a
  // ceiling instead of as a bare number that reads as "within budget".
  if (!DRY) {
    const b = getBudgetStatus();
    runCeilingUsd = judgeSpendCeiling({
      dailyExceeded: b.dailyExceeded,
      monthlyExceeded: b.monthlyExceeded,
      dailyRemainingUsd: b.dailyRemainingUsd,
      monthlyRemainingUsd: b.monthlyRemainingUsd,
    });
  }

  // Calibration is its own sweep (the hand-labelled targets, not a catalog filter), so it runs
  // AFTER the up-front budget gate and instead of the fleet loop.
  if (CALIBRATE) {
    const code = await calibrate(tmpDir, policy);
    if (code) process.exit(code);
    return;
  }

  const total = { judged: 0, notRecorded: 0 };
  let skipped = 0;
  let drainedAtStop = 0;
  let unstarted = 0;
  const t0 = Date.now();
  for (const c of catalogs) {
    if (budgetStop) break;
    const allArts = await fetchArtifacts(c); // full set — sibling context needs every step of an entity
    const verdicts = await fetchVerdictIndex(c); // what has already been judged, and of what content
    const toJudge = allArts.filter((a) => (stepFilter ? a.step === stepFilter : true) && (entityFilter ? a.entityId === entityFilter : true));

    // ── Plan (no spawns) ───────────────────────────────────────────────────
    // Deciding first is what lets `--limit` count real work and the pool schedule only targets
    // that will actually spawn — a skipped step must not consume a limit slot.
    const targets: { art: Artifact; cls: DeliverableClass }[] = [];
    for (const a of toJudge) {
      const p = planOne(c, a, classFilter, verdicts);
      if (p.kind === 'none') continue;
      if (p.kind === 'note') {
        console.log('  ' + p.text);
        if (p.text.startsWith('SKIP ')) skipped++;
        continue;
      }
      if (total.judged + total.notRecorded + targets.length >= limit) break;
      targets.push({ art: a, cls: p.cls });
    }

    // ── Judge (bounded, drain-on-stop pool) ────────────────────────────────
    // These are real Claude CLI processes, so fan-out is capped at CONCURRENCY — the same
    // ceiling the deep-eval engine uses. Results keep input order, so output reads as before.
    // On a budget stop the pool claims nothing further and DRAINS what is in flight (policy in
    // `stopRun`); it reports how many draws that was, which is the overshoot the ceiling could
    // not prevent.
    const pool = await runDrainPool(targets, CONCURRENCY, async (t) => judgeOne(c, t.art, t.cls, allArts, tmpDir, policy), {
      stopRequested: () => budgetStop !== null,
    });
    drainedAtStop = Math.max(drainedAtStop, pool.drainedAtStop);
    unstarted += pool.unstarted;
    for (const res of pool.results) {
      if (!res) continue;
      console.log('  ' + (res.verdict ?? res.skipped ?? res.dry ?? res.error));
    }
    const t = tallyOutcomes(pool.results);
    total.judged += t.judged;
    total.notRecorded += t.notRecorded;
  }
  const skipLine = skipped
    ? `, ${skipped} skipped (verdict still bound to unchanged content — re-run with --rejudge to force)`
    : '';
  const unstartedLine = unstarted ? `, ${unstarted} target(s) never started` : '';
  const outcome = runOutcome(total);
  console.log(`done — ${outcome.line}${skipLine}${unstartedLine} in ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  // Spend is reported against the ceiling, with any overshoot named — a run that blew past a
  // configured budget must not print a line that reads as if the budget held.
  if (!DRY) {
    const report = summarizeJudgeSpend({
      totals: spend,
      ceilingUsd: runCeilingUsd,
      atStop: spendAtStop,
      drainedAtStop,
      stopReason: budgetStop,
    });
    for (const line of report.lines) console.log('  ' + line);
  }
  if (budgetStop) {
    console.error(`STOPPED — ${budgetStop}`);
    process.exit(3);
  }
  // A target without a verdict on record is work still owed: the caller must be able to see it and run it again.
  if (outcome.exitCode) process.exit(outcome.exitCode);
}
main().catch((e) => { console.error('FATAL', e); process.exit(1); });
