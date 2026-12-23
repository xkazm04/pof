/**
 * Unified CLI task abstraction.
 *
 * Every CLI invocation — checklist run, quick action, ask-claude, feature fix,
 * feature review — is represented as a CLITask. The TaskFactory methods handle
 * context injection and prompt assembly so callers never build prompts manually.
 */

import type { SubModuleId } from '@/types/modules';
import type { ProjectContext } from '@/lib/prompt-context';
import { type FeatureDefinition, getWiringAssets } from '@/lib/feature-definitions';
import { formatWiringRequirements } from '@/lib/knowledge/wiring-requirements';
import type { EvalPass } from '@/lib/evaluator/module-eval-prompts';
import { knownAssetDomainsForModule } from '@/lib/knowledge/ue-known-assets';
import type { StoredCatalogEntity } from '@/lib/catalog/types';
import type { GenerationStep } from '@/lib/catalog/recipe';
import type { PipelineTrackId } from '@/lib/pipeline/tracks';
import type { AbilityRef } from '@/lib/ability/logic-prompts';
import type { EditorEffect, TagRule } from '@/lib/ability/spec';
import type { TestSuite } from '@/types/ai-testing';
import type { LevelDesignDocument } from '@/types/level-design';
import type { MaterialConfiguratorConfig } from '@/lib/legacy-types/material-configurator/types';
import type { PostProcessStackSpec } from '@/lib/post-process-studio/stack-spec';
import { taskPromptHandlers } from '@/lib/cli-task-handlers';
import { logger } from '@/lib/logger';

// ── Task callback system ────────────────────────────────────────────────────

/**
 * Structured callback descriptor — replaces embedded curl commands.
 *
 * When a task has a callback, the prompt tells Claude to emit a JSON block
 * wrapped in a `@@CALLBACK:<id>` marker. The terminal intercepts the output,
 * validates the JSON, merges `staticFields`, and POSTs it to `url`.
 */
export interface TaskCallback {
  /** Unique callback ID (auto-generated) */
  id: string;
  /** API endpoint to POST results to */
  url: string;
  /** HTTP method (default POST) */
  method: 'POST' | 'PATCH';
  /** Static fields merged into the payload before submission (e.g. moduleId) */
  staticFields: Record<string, unknown>;
  /** Human-readable description of the expected JSON shape for the prompt */
  schemaHint: string;
}

let _callbackCounter = 0;

/** In-memory callback registry — keyed by callback ID */
const _callbackRegistry = new Map<string, TaskCallback>();

/**
 * Cap on live client callbacks. Every buildTaskPrompt registers one (previews too) and
 * terminal runs settle server-side, so entries rarely leave via resolveCallback; the oldest
 * are evicted past this bound (a Resubmit of a payload older than the cap reports
 * "Unknown callback").
 */
export const CALLBACK_REGISTRY_MAX = 500;

/** Number of callbacks currently registered (test/diagnostic probe). */
export function callbackRegistrySize(): number {
  return _callbackRegistry.size;
}

/** Register a callback and return its ID. */
export function registerCallback(cb: Omit<TaskCallback, 'id'>): string {
  const id = `cb-${Date.now()}-${++_callbackCounter}`;
  const entry: TaskCallback = { ...cb, id };
  _callbackRegistry.set(id, entry);
  // Map iterates in insertion order: the first key is the oldest registration.
  while (_callbackRegistry.size > CALLBACK_REGISTRY_MAX) {
    const oldest = _callbackRegistry.keys().next().value;
    if (oldest === undefined) break;
    _callbackRegistry.delete(oldest);
  }
  return id;
}

/** Look up a registered callback by ID. Returns undefined if not found. */
export function getCallback(id: string): TaskCallback | undefined {
  return _callbackRegistry.get(id);
}

/** Remove a callback after it has been resolved. */
export function removeCallback(id: string): void {
  _callbackRegistry.delete(id);
}

/**
 * Build the prompt section that tells Claude how to submit structured results.
 * Replaces the old embedded curl commands with a marker-based system.
 *
 * Exported for the per-task-type handlers in `cli-task-handlers.ts`, which
 * assemble the callback section the same way the inline `switch` cases did.
 */
export function buildCallbackSection(cb: TaskCallback): string {
  const staticNote = Object.keys(cb.staticFields).length > 0
    ? `\nThe following fields will be added automatically — do NOT include them:\n${Object.entries(cb.staticFields).map(([k, v]) => `- \`${k}\`: \`${JSON.stringify(v)}\``).join('\n')}`
    : '';

  return `## Submission

After completing your work, submit the results by outputting a JSON block wrapped in callback markers.

**Format:**
\`\`\`
@@CALLBACK:${cb.id}
{
${cb.schemaHint}
}
@@END_CALLBACK
\`\`\`
${staticNote}

**Rules:**
- Output valid JSON between the markers — no comments, no trailing commas
- The markers MUST appear on their own lines, exactly as shown
- The system will automatically submit this to the API — do NOT use curl
- You will see a confirmation message once the submission succeeds`;
}

/**
 * The wire format of a task callback: a `@@CALLBACK:<id>` line, a JSON body, and
 * a closing `@@END_CALLBACK` line (see {@link buildCallbackSection}). This single
 * regex is the **one source of truth** for the marker format — both the client
 * terminal (here) and the server-side `awaitCallback` (cli-service) parse through
 * {@link parseCallbackMarker}, so the format can never drift between the two paths.
 *
 * - `<id>` is any non-whitespace run — `cb-…` from {@link registerCallback}, or
 *   `step-…` from the one-shot routes — so the prefix is intentionally unconstrained.
 * - The body is everything up to the closing marker; surrounding whitespace and the
 *   trailing newline are tolerated and trimmed off.
 *
 * Both readers share it: {@link parseCallbackMarker} picks the first valid marker (server-side
 * `awaitCallback` only wants one), while {@link parseAllCallbackMarkers} iterates
 * every marker in a run (the client resolves them all — no marker is silently lost).
 */
const CALLBACK_MARKER_SRC = String.raw`@@CALLBACK:(\S+)\s*\n([\s\S]*?)\s*@@END_CALLBACK`;

/**
 * The confirmation status of a run's structured callback(s), threaded into the
 * task-completion signal as ADDITIVE truth (it never blocks or delays completion):
 * - `confirmed` — every emitted marker resolved (its API POST succeeded);
 * - `failed`    — at least one marker was emitted but its POST failed / was rejected;
 * - `missing`   — no marker was emitted at all (Claude never reported its result).
 */
export type CallbackStatus = 'confirmed' | 'failed' | 'missing';

/** A parsed `@@CALLBACK…@@END_CALLBACK` marker. */
export interface ParsedCallbackMarker {
  /** The callback id from the marker line (e.g. `cb-…`, `step-…`). */
  callbackId: string;
  /** The raw JSON text between the markers, trimmed. */
  payload: string;
  /** The parsed JSON body, or `null` if `payload` was not valid JSON. */
  data: unknown;
}

/** A model often wraps the body in a Markdown code fence; the fence is not part of the JSON. */
function unfence(body: string): string {
  const trimmed = body.trim();
  const fenced = /^```[a-z0-9]*[ \t]*\r?\n([\s\S]*)\n[ \t]*```$/i.exec(trimmed);
  return fenced ? fenced[1].trim() : trimmed;
}

/** One regex match as a marker; `data` is null when the body is not JSON. */
function readMarker(match: RegExpMatchArray): ParsedCallbackMarker {
  const payload = unfence(match[2]);
  let data: unknown = null;
  try {
    data = JSON.parse(payload);
  } catch {
    data = null;
  }
  return { callbackId: match[1], payload, data };
}

/**
 * Parse a `@@CALLBACK…@@END_CALLBACK` marker out of assistant output text.
 *
 * Returns the first marker whose body is valid JSON, so a corrected block after a
 * malformed one counts. With none valid it returns the first marker with `data: null`
 * (its raw `payload` is kept for a retry), and `null` when no marker is present.
 */
export function parseCallbackMarker(text: string): ParsedCallbackMarker | null {
  const markers = parseAllCallbackMarkers(text);
  return markers.find((m) => m.data !== null) ?? markers[0] ?? null;
}

/**
 * Extract a callback payload from assistant output text.
 * Returns { callbackId, payload } if found, or null. Thin projection over
 * {@link parseCallbackMarker} for callers that re-parse the raw payload
 * themselves (e.g. {@link resolveCallback}, which merges static fields first).
 */
export function extractCallbackPayload(text: string): { callbackId: string; payload: string } | null {
  const marker = parseCallbackMarker(text);
  if (!marker) return null;
  return { callbackId: marker.callbackId, payload: marker.payload };
}

/**
 * Parse EVERY `@@CALLBACK…@@END_CALLBACK` marker out of assistant output.
 *
 * A single run can legitimately emit more than one marker; the single-match
 * {@link parseCallbackMarker} sees only the first, so a client that resolves just
 * that one silently drops the rest. This iterates all of them (global regex), in
 * document order. Returns `[]` when none are present.
 */
export function parseAllCallbackMarkers(text: string): ParsedCallbackMarker[] {
  return [...text.matchAll(new RegExp(CALLBACK_MARKER_SRC, 'g'))].map(readMarker);
}

/**
 * Extract every callback payload from assistant output text. Thin projection over
 * {@link parseAllCallbackMarkers} for callers (e.g. the terminal) that re-parse the
 * raw payload themselves via {@link resolveCallback}. Returns `[]` when none found.
 */
export function extractAllCallbackPayloads(text: string): { callbackId: string; payload: string }[] {
  return parseAllCallbackMarkers(text).map((m) => ({ callbackId: m.callbackId, payload: m.payload }));
}

/**
 * The ids of every `@@CALLBACK:<id>` marker a prompt asks Claude to emit, in order,
 * de-duplicated. The terminal declares the matching registry descriptors with the
 * query POST so the server that owns the run can settle them (run-callbacks.ts).
 */
export function callbackIdsIn(prompt: string): string[] {
  const ids = [...prompt.matchAll(/@@CALLBACK:(\S+)/g)].map((m) => m[1]);
  return [...new Set(ids)];
}

/** Outcome of one callback POST. */
export type CallbackPostResult = { success: boolean; error?: string; data?: unknown };

/**
 * Parse a marker's raw payload and merge the descriptor's static fields over it
 * (they take precedence — prevents prompt injection overriding moduleId etc.).
 * The one merge rule, shared by the client Resubmit path and the server settlement.
 */
export function mergeCallbackBody(
  staticFields: Record<string, unknown>,
  rawPayload: string,
): { ok: true; body: Record<string, unknown> } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(unfence(rawPayload));
  } catch {
    return { ok: false, error: 'Invalid JSON in callback payload' };
  }
  // The contract is a JSON OBJECT: null / an array / a primitive would spread into
  // the static fields alone (or index keys) and post as if Claude had reported.
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Callback payload must be a JSON object' };
  }
  return { ok: true, body: { ...(parsed as Record<string, unknown>), ...staticFields } };
}

/**
 * Headers for a callback POST. The server-side settlement (run-callbacks.ts) is a header-less
 * caller of the operator-guarded write routes, so when `POF_OPERATOR_TOKEN` is configured it
 * presents the same token; a browser (no `process.env` secret) sends none and stays same-origin.
 */
function callbackHeaders(): Record<string, string> {
  const token = typeof window === 'undefined' ? process.env.POF_OPERATOR_TOKEN : undefined;
  return { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

/** POST (or PATCH) one merged callback body and read the `{ success }` API envelope. */
export async function postCallbackBody(
  req: { url: string; method: TaskCallback['method']; body: Record<string, unknown> },
  signal?: AbortSignal,
): Promise<CallbackPostResult> {
  try {
    const res = await fetch(req.url, {
      method: req.method,
      headers: callbackHeaders(),
      body: JSON.stringify(req.body),
      ...(signal ? { signal } : {}),
    });
    const json = await res.json();
    if (json.success) return { success: true, data: json.data };
    return { success: false, error: json.error || 'API returned failure' };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : 'Network error' };
  }
}

/**
 * Resolve a callback from the CLIENT registry: parse the payload, merge static
 * fields, POST to the URL. Terminal runs are settled server-side (run-callbacks.ts);
 * this remains for the host's Resubmit of a failed payload and for server routes
 * that registered their own callbacks. Removes the callback from the registry on success.
 */
export async function resolveCallback(
  callbackId: string,
  rawPayload: string,
): Promise<CallbackPostResult> {
  const cb = _callbackRegistry.get(callbackId);
  if (!cb) return { success: false, error: `Unknown callback: ${callbackId}` };

  const merged = mergeCallbackBody(cb.staticFields, rawPayload);
  if (!merged.ok) return { success: false, error: merged.error };

  const out = await postCallbackBody({ url: cb.url, method: cb.method, body: merged.body });
  if (out.success) _callbackRegistry.delete(callbackId);
  return out;
}

// ── Task types ──────────────────────────────────────────────────────────────

export type CLITaskType =
  | 'checklist'
  | 'quick-action'
  | 'ask-claude'
  | 'feature-fix'
  | 'feature-review'
  | 'module-scan'
  | 'wbp-starter'
  | 'procgen-dungeon'
  | 'biome-scatter'
  | 'level-sync'
  | 'mixamo-import'
  | 'character-setup'
  | 'audio-import'
  | 'generate'
  | 'evaluate-track'
  | 'draft-ability-spec'
  | 'generate-gas-effects'
  | 'run-ai-tests'
  | 'detect-stimuli'
  | 'material-configurator'
  | 'post-process';

/** Task types that generate or modify UE code and therefore get a Wiring Requirements section. */
const WIRING_TASK_TYPES = new Set<CLITaskType>(['checklist', 'quick-action', 'feature-fix']);

/**
 * Task types whose work can author or depend on editor-only binary content
 * (WBP/ABP/.umap/BehaviorTree/MaterialFunction/SkeletalMesh) — the only prompts
 * the Binary Content Wall tripwire belongs on. Read-only reviews/scans,
 * app-only assessments, audio import (SoundWaves/SoundCue are code-authorable),
 * and pure-C++ GAS codegen are excluded.
 */
const BINARY_ASSET_TASK_TYPES = new Set<CLITaskType>([
  'checklist', 'quick-action', 'ask-claude', 'feature-fix', 'wbp-starter',
  'procgen-dungeon', 'biome-scatter', 'mixamo-import', 'character-setup', 'generate',
]);

export interface CLITask {
  type: CLITaskType;
  /** The raw user/system prompt (before context injection) */
  prompt: string;
  /** Module this task belongs to */
  moduleId: SubModuleId;
  /** Human-readable label for the CLI tab */
  label: string;
  /** Called when the task stream completes */
  onComplete?: (success: boolean) => void;
  /**
   * The prompt-evolution variant this dispatch resolved to (or `'static'` for
   * the registry default). Set by the dispatch resolver so the callback payload
   * can record which variant actually ran — closing the A/B loop. Not set by the
   * TaskFactory; it is stamped at dispatch/preview time.
   */
  promptVariantId?: string;
}

/**
 * The sentinel `promptVariantId` a run records when it used the static registry /
 * recipe prompt. Declared here (not in `prompt-evolution/dispatch-resolve`, which
 * re-exports it) so the per-task-type handlers can recognise "no experiment ran"
 * without importing the resolver — that import direction is already taken.
 */
export const STATIC_VARIANT_ID = 'static';

/**
 * Extended checklist task — carries the checklist item id for progress tracking.
 */
export interface ChecklistTask extends CLITask {
  type: 'checklist';
  itemId: string;
  appOrigin: string;
}

/**
 * Extended feature-fix task — carries file paths and quality metadata.
 */
export interface FeatureFixTask extends CLITask {
  type: 'feature-fix';
  featureName: string;
  status: string;
  nextSteps: string;
  filePaths: string[];
  qualityScore: number | null;
  appOrigin: string;
}

/**
 * Extended feature-review task — carries feature definitions and callback URL.
 */
export interface FeatureReviewTask extends CLITask {
  type: 'feature-review';
  moduleLabel: string;
  features: FeatureDefinition[];
  appOrigin: string;
}

/**
 * Extended module-scan task — runs eval passes (structure/quality/performance).
 */
export interface ModuleScanTask extends CLITask {
  type: 'module-scan';
  passes: EvalPass[];
  previousFindings?: string;
  appOrigin: string;
}

/**
 * Extended WBP-starter task — scaffolds a stub Widget Blueprint + a wiring README
 * for a BindWidget-coupled C++ widget class (folder-04 §6 / Phase 2b).
 */
export interface WBPStarterTask extends CLITask {
  type: 'wbp-starter';
  /** The C++ UUserWidget subclass to scaffold a companion WBP for (e.g. UARPGHUDWidget). */
  targetClass: string;
  appOrigin: string;
}

/**
 * Procgen-dungeon task — runs the env-parameterized build_procgen_dungeon.py via
 * the full editor and reports the generated room count through a callback.
 */
export interface ProcgenDungeonTask extends CLITask {
  type: 'procgen-dungeon';
  roomCount: number;
  seed: number;
  /** The level design doc this run belongs to — persisted with the run row. */
  docId?: number | null;
  appOrigin: string;
}

/**
 * Biome-scatter task — runs scatter_biome_ue.py via the full editor to populate
 * the arena floor with props and reports the instance count through a callback.
 */
export interface BiomeScatterTask extends CLITask {
  type: 'biome-scatter';
  density: number;
  seed: number;
  /** The level design doc this run belongs to — persisted with the run row. */
  docId?: number | null;
  appOrigin: string;
}

/**
 * Level-sync task — compares one level design document against the C++ it
 * generated and reports the verdict + field-level divergences through a
 * callback, which is what makes `code-ahead` / `diverged` reachable at all.
 *
 * The doc is carried whole: the prompt lists the rooms and their linked files,
 * and `docId` rides in the callback's staticFields so the report can only ever
 * land on the document that asked for it.
 */
export interface LevelSyncTask extends CLITask {
  type: 'level-sync';
  doc: LevelDesignDocument;
  appOrigin: string;
}

/**
 * Generation task (folder-09) — drives one recipe step for a catalog entity and
 * reports the produced UE assets + lifecycle transition back to /api/catalog.
 */
export interface GenerateTask extends CLITask {
  type: 'generate';
  entity: StoredCatalogEntity;
  step: GenerationStep;
  appOrigin: string;
}

/**
 * Evaluate-track task (ECW Phase 13b) — asks Claude to assess one production
 * track (logic/ai/art/animation/audio/vfx/test) of a catalog entity, then
 * writes the assessed state back to /api/pipeline via @@CALLBACK so the
 * pipeline node updates without the operator setting it by hand.
 */
export interface EvaluateTrackTask extends CLITask {
  type: 'evaluate-track';
  entity: StoredCatalogEntity;
  trackId: PipelineTrackId;
  appOrigin: string;
}

/**
 * Draft-ability-spec task (ECW Option B2) — asks Claude to propose a starter
 * EnrichedAbilitySpec (GameplayEffects + tag rules) for a catalog ability, then
 * writes effects[]/tagRules[] back to /api/ability-spec via @@CALLBACK so the
 * rich editors populate. App-side only; no UE files touched.
 */
export interface DraftAbilitySpecTask extends CLITask {
  type: 'draft-ability-spec';
  catalogId: string;
  entityId: string;
  ref: AbilityRef;
  instruction: string;
  appOrigin: string;
}

/**
 * Generate-gas-effects task (ECW Option B3a) — hands Claude an ability's authored
 * effects + an authoring contract; Claude writes buildable UGameplayEffect
 * subclasses additively into the UE project's Effects/Generated/, then builds the
 * PoF module and reports. Callback-free (verification is the build/-abslog, like
 * character-setup). No UE files are authored app-side.
 */
export interface GenerateGasEffectsTask extends CLITask {
  type: 'generate-gas-effects';
  ref: AbilityRef;
  effects: EditorEffect[];
  tagRules: TagRule[];
  /** Optional entity scalars (catalog data) — AbilityManaCost + the canonical-damage guard. */
  scalars?: { manaCost?: number; cooldown?: number; damage?: number };
  /** Spec the codegen result is reported back onto (callback staticFields). */
  catalogId: string;
  entityId: string;
  appOrigin: string;
}

/**
 * Run-AI-tests task — builds + runs the suite's UE automation tests in one boot
 * that writes UE's report to `aiTestReportDir(projectPath, runId)`; the @@CALLBACK
 * (staticFields runId/reportDir/scenarioIds) makes /api/ai-testing grade every
 * scenario from that report — the CLI's own status is kept only as a note.
 */
export interface RunAITestsTask extends CLITask {
  type: 'run-ai-tests';
  suite: TestSuite;
  appOrigin: string;
  /** App-chosen run id (`newAiTestRunId()`): names the report dir UE writes and the app grades from. */
  runId: string;
}

/**
 * Detect-stimuli task — parses a scenario's natural-language description into
 * MockStimulus/ExpectedAction arrays and writes them back to the scenario via
 * @@CALLBACK (the "Auto-detect" sparkles button).
 */
export interface DetectStimuliTask extends CLITask {
  type: 'detect-stimuli';
  scenarioId: number;
  scenarioDescription: string;
  targetClass: string;
  appOrigin: string;
}

/**
 * Mixamo-import task — runs the project's mixamo_pipeline.py via the FULL editor
 * to import + retarget the FBX files the operator dropped into a watched folder,
 * and reports how many animations landed through a callback.
 */
export interface MixamoImportTask extends CLITask {
  type: 'mixamo-import';
  /** Absolute path to the watched folder the operator dropped Mixamo FBX into. */
  importDir: string;
  /** Target skeleton content path to retarget onto (default SK_Mannequin). */
  targetSkeleton: string;
  appOrigin: string;
}

/** A rigged-character source PoF knows how to wire (character-source wizard, §1). */
export type CharacterSource = 'mannequin' | 'mixamo' | 'blender';

/**
 * Character-setup task — the wiring step of the character-source wizard (§1).
 * Runs the project's setup_characters_ue.py via the FULL editor to assign the
 * chosen skeletal mesh + AnimBP to the player/enemy and apply the enemy's
 * contrast material. No callback — verification is the separate §6 character
 * Gemini gate (the ac-6 checklist item).
 */
export interface CharacterSetupTask extends CLITask {
  type: 'character-setup';
  source: CharacterSource;
  playerMesh: string;
  enemyMesh: string;
  animBlueprint: string;
  enemyMaterial: string;
  appOrigin: string;
}

/**
 * Material-configurator task — the Materials module's "Generate" button.
 *
 * The configurator used to build its prompt with `buildMaterialConfiguratorPrompt`
 * and hand the finished string to a raw `sendPrompt`, which put it OUTSIDE the
 * `CLITask` rail: prompt-evolution could not resolve a variant for it, the A/B
 * machinery could never test it, and `TaskPromptInspector` could not preview it.
 * As a task it composes through the one path (`buildTaskPrompt` → the handler),
 * so what the preview shows is what dispatches.
 *
 * The handler returns the builder's output VERBATIM (no callback section, no
 * wiring block): the builder already emits its own project-context header, so
 * the static dispatch is byte-identical to the pre-task one.
 */
export interface MaterialConfiguratorTask extends CLITask {
  type: 'material-configurator';
  config: MaterialConfiguratorConfig;
}

/** FNV-1a (32-bit), hex. Deterministic and dependency-free — used only to key a
 *  configuration, never for security. */
function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

/**
 * The prompt-evolution variant key for a material-configurator dispatch.
 *
 * The composed prompt EMBEDS the configuration (surface, output type, selected
 * features, every parameter's default/min/max/step), so a variant seeded for one
 * configuration must never be served to another — that would dispatch the wrong
 * material's specification under a right-looking key. Same reasoning as the
 * `generate` key ending in the entity id. The readable prefix keeps the key
 * greppable; the digest is what makes it exact.
 */
export function materialConfiguratorVariantKey(config: MaterialConfiguratorConfig): string {
  const params = Object.keys(config.params)
    .sort()
    .map((k) => {
      const p = config.params[k];
      return `${k}=${p.name}:${p.defaultValue}:${p.min}:${p.max}:${p.step}`;
    })
    .join('|');
  // A live parent (absent = the key is unchanged) — its path and the parameter set the prompt names.
  const pm = config.parentMaterial;
  const parent = pm
    ? `|parent=${pm.path}:${[pm.scalars.map((s) => s.name), pm.vectors, pm.textures, pm.switches].map((n) => n.join(',')).join(':')}`
    : '';
  const shape = `${config.outputType}|${config.surfaceType}|${[...config.features].sort().join(',')}|${params}${parent}`;
  return `material-configurator::${config.outputType}::${config.surfaceType}::${fnv1a(shape)}`;
}

/**
 * Post-process task — Recipe Studio "Generate C++" and Materials "Compile".
 * Same three-part move as {@link MaterialConfiguratorTask}: `config` is the
 * stack's one spec (`toStackSpec`), the handler returns `buildPostProcessPrompt`
 * VERBATIM (it emits its own header), so the rail adds no second header.
 */
export interface PostProcessTask extends CLITask {
  type: 'post-process';
  config: PostProcessStackSpec;
}

/**
 * The prompt-evolution variant key for a post-process dispatch. The prompt
 * embeds every enabled effect's live values, the resolution and the budget, so
 * the digest covers exactly those inputs (cost + budget derive from them).
 */
export function postProcessVariantKey(spec: PostProcessStackSpec): string {
  const effects = spec.effects
    .map((e) => `${e.id}:${e.params.map((p) => `${p.ueProperty}=${p.value}[${p.min},${p.max}]`).join(',')}`)
    .join('|');
  const shape = `${spec.resolution}|${spec.presetName ?? ''}|${effects}|off:${[...spec.disabled].sort().join(',')}`;
  return `post-process::${spec.resolution}::${fnv1a(shape)}`;
}

/**
 * Reference to one source clip on disk for the audio-import dispatch (folder-05 §7).
 */
export interface AudioImportAssetRef {
  filename: string;
  srcAbsPath: string;
}

/**
 * Audio-import task — runs Content/Python/import_audio_set.py to create
 * USoundWaves + a randomising USoundCue under /Game/Audio/<setName>/ from a
 * set's variation clips. Callback POSTs { assetsImported, cuePath, wiredEvent }
 * to /api/audio/import-result.
 */
export interface AudioImportTask extends CLITask {
  type: 'audio-import';
  setName: string;
  eventKey: string | null;
  surface: string | null;
  /**
   * The set's `loopable` flag. Documented as "applied at UE import
   * (USoundWave.looping)" but it never reached the task, so the Library's "· loop"
   * badge was decorative. Threaded through to the dispatch env + the prompt.
   */
  loop: boolean;
  assets: AudioImportAssetRef[];
  appOrigin: string;
}

// ── Prompt assembly ─────────────────────────────────────────────────────────

/**
 * Stamped at the head of a prompt whose task type has NO registered handler.
 * Grep-able in a terminal transcript and assertable in tests — a degraded
 * dispatch must never be mistaken for a normal one.
 */
export const UNKNOWN_TASK_TYPE_MARKER = '@@UNKNOWN_TASK_TYPE';

/** The human explanation rendered under {@link UNKNOWN_TASK_TYPE_MARKER}. */
export const UNKNOWN_TASK_TYPE_NOTE =
  'No prompt handler is registered for this task type, so the raw prompt below was dispatched WITHOUT project context, UE knowledge, wiring requirements, or a result callback. Treat any result as unverified.';

/**
 * Assembles the final enriched prompt for a CLITask.
 *
 * This is the single code path for all prompt building. Every task type
 * gets the project context header + domain context. Specialised task types
 * add their own sections.
 */
export function buildTaskPrompt(task: CLITask, ctx: ProjectContext): string {
  const isUE5 = !ctx.dynamicContext?.projectType || ctx.dynamicContext.projectType === 'ue5';

  const knownAssetDomains = isUE5 ? knownAssetDomainsForModule(task.moduleId) : [];

  // formatWiringRequirements now returns '' when there is nothing concrete to
  // say (no module assets) — so guard the block instead of always wrapping it.
  const wiringText =
    isUE5 && WIRING_TASK_TYPES.has(task.type)
      ? formatWiringRequirements({ moduleAssets: getWiringAssets(task.moduleId) })
      : '';
  const wiringBlock = wiringText ? `\n\n${wiringText}` : '';

  const touchesBinaryAssets = isUE5 && BINARY_ASSET_TASK_TYPES.has(task.type);

  const handler = taskPromptHandlers[task.type];
  if (!handler) {
    // A task type with no registered handler used to fall back SILENTLY to the
    // raw `task.prompt` — dispatching with no project context, no knowledge
    // injection, and no callback, indistinguishable from a normal run. Fail
    // loudly instead: warn on the server/console AND stamp the prompt so the
    // degraded dispatch is visible in the terminal transcript.
    logger.warn(
      `[buildTaskPrompt] no prompt handler registered for task type "${task.type}" — ` +
        'dispatching the RAW task.prompt with NO project context, knowledge, wiring, or callback. ' +
        'Register a handler in src/lib/cli-task-handlers.ts.',
    );
    return `${UNKNOWN_TASK_TYPE_MARKER}:${task.type}\n${UNKNOWN_TASK_TYPE_NOTE}\n\n${task.prompt}`;
  }
  return handler(task, ctx, { isUE5, knownAssetDomains, wiringBlock, touchesBinaryAssets });
}

// ── Task factory ────────────────────────────────────────────────────────────

export const TaskFactory = {
  /** Create a task from a roadmap checklist "Run" button */
  checklist(moduleId: SubModuleId, itemId: string, prompt: string, label: string, appOrigin: string): ChecklistTask {
    return { type: 'checklist', moduleId, itemId, prompt, label, appOrigin };
  },

  /** Create a task from a quick-action button click */
  quickAction(moduleId: SubModuleId, prompt: string, label: string): CLITask {
    return { type: 'quick-action', moduleId, prompt, label };
  },

  /** Create a task from the "Ask Claude" free-text input */
  askClaude(moduleId: SubModuleId, prompt: string, label: string): CLITask {
    return { type: 'ask-claude', moduleId, prompt, label };
  },

  /** Create a task from a feature review "Fix" button */
  featureFix(
    moduleId: SubModuleId,
    feature: { featureName: string; status: string; nextSteps: string; filePaths: string[]; qualityScore: number | null },
    label: string,
    appOrigin: string,
  ): FeatureFixTask {
    return {
      type: 'feature-fix',
      moduleId,
      prompt: feature.nextSteps,
      label,
      featureName: feature.featureName,
      status: feature.status,
      nextSteps: feature.nextSteps,
      filePaths: feature.filePaths,
      qualityScore: feature.qualityScore,
      appOrigin,
    };
  },

  /** Create a task for feature review (single module or batch) */
  featureReview(
    moduleId: SubModuleId,
    moduleLabel: string,
    features: FeatureDefinition[],
    appOrigin: string,
    label: string,
  ): FeatureReviewTask {
    return {
      type: 'feature-review',
      moduleId,
      prompt: '', // assembled by buildTaskPrompt
      label,
      moduleLabel,
      features,
      appOrigin,
    };
  },

  /** Create a task for module scan (structure/quality/performance eval) */
  moduleScan(
    moduleId: SubModuleId,
    passes: EvalPass[],
    appOrigin: string,
    label: string,
    previousFindings?: string,
  ): ModuleScanTask {
    return {
      type: 'module-scan',
      moduleId,
      prompt: '', // assembled by buildTaskPrompt
      label,
      passes,
      appOrigin,
      previousFindings,
    };
  },

  /** Create a task for the WBP-starter tool (scaffold a stub WBP for a BindWidget C++ class) */
  wbpStarter(moduleId: SubModuleId, targetClass: string, appOrigin: string, label: string): WBPStarterTask {
    return {
      type: 'wbp-starter',
      moduleId,
      prompt: '', // assembled by buildTaskPrompt
      label,
      targetClass,
      appOrigin,
    };
  },

  /** Create a task that runs the parameterized build_procgen_dungeon.py via the editor */
  procgenDungeon(
    moduleId: SubModuleId,
    params: { roomCount: number; seed: number; docId?: number | null },
    appOrigin: string,
    label: string,
  ): ProcgenDungeonTask {
    return {
      type: 'procgen-dungeon',
      moduleId,
      prompt: '', // assembled by buildTaskPrompt
      label,
      roomCount: params.roomCount,
      seed: params.seed,
      docId: params.docId ?? null,
      appOrigin,
    };
  },

  /**
   * Create a task that compares one level design doc against its generated C++
   * and submits the verdict + divergences through a validated callback.
   */
  levelSync(
    moduleId: SubModuleId,
    doc: LevelDesignDocument,
    appOrigin: string,
    label: string,
  ): LevelSyncTask {
    return {
      type: 'level-sync',
      moduleId,
      prompt: '', // assembled by buildTaskPrompt
      label,
      doc,
      appOrigin,
    };
  },

  /** Create a task that runs scatter_biome_ue.py via the editor */
  scatterBiome(
    moduleId: SubModuleId,
    params: { density: number; seed: number; docId?: number | null },
    appOrigin: string,
    label: string,
  ): BiomeScatterTask {
    return {
      type: 'biome-scatter',
      moduleId,
      prompt: '', // assembled by buildTaskPrompt
      label,
      density: params.density,
      seed: params.seed,
      docId: params.docId ?? null,
      appOrigin,
    };
  },

  /** Create a task that imports + retargets dropped Mixamo FBX via mixamo_pipeline.py */
  mixamoImport(
    moduleId: SubModuleId,
    params: { importDir: string; targetSkeleton: string },
    appOrigin: string,
    label: string,
  ): MixamoImportTask {
    return {
      type: 'mixamo-import',
      moduleId,
      prompt: '', // assembled by buildTaskPrompt
      label,
      importDir: params.importDir,
      targetSkeleton: params.targetSkeleton,
      appOrigin,
    };
  },

  /** Create the wiring-step task of the character-source wizard (setup_characters_ue.py) */
  characterSetup(
    moduleId: SubModuleId,
    params: {
      source: CharacterSource;
      playerMesh: string;
      enemyMesh: string;
      animBlueprint: string;
      enemyMaterial: string;
    },
    appOrigin: string,
    label: string,
  ): CharacterSetupTask {
    return {
      type: 'character-setup',
      moduleId,
      prompt: '', // assembled by buildTaskPrompt
      label,
      source: params.source,
      playerMesh: params.playerMesh,
      enemyMesh: params.enemyMesh,
      animBlueprint: params.animBlueprint,
      enemyMaterial: params.enemyMaterial,
      appOrigin,
    };
  },

  /**
   * Create an audio-import task — wires a set's variation clips into UE as
   * USoundWaves + a randomising USoundCue under /Game/Audio/<setName>/.
   */
  importAudioSet(
    params: { setName: string; eventKey?: string | null; surface?: string | null; loop?: boolean; assets: AudioImportAssetRef[] },
    appOrigin: string,
    label = 'Audio Import',
  ): AudioImportTask {
    return {
      type: 'audio-import',
      moduleId: 'audio',
      prompt: '',
      label,
      setName: params.setName,
      eventKey: params.eventKey ?? null,
      surface: params.surface ?? null,
      loop: params.loop ?? false,
      assets: params.assets,
      appOrigin,
    };
  },

  /**
   * Create a material-configurator task (Materials → Configure → Generate).
   * `prompt: ''` — the body is composed by the handler from `config`, exactly
   * like the recipe-driven types, so a served variant can replace it.
   */
  materialConfigurator(
    moduleId: SubModuleId,
    config: MaterialConfiguratorConfig,
    label: string,
  ): MaterialConfiguratorTask {
    return { type: 'material-configurator', moduleId, prompt: '', label, config };
  },

  /** Create a post-process task from the stack's spec (`toStackSpec`); the handler composes the body. */
  postProcess(moduleId: SubModuleId, config: PostProcessStackSpec, label: string): PostProcessTask {
    return { type: 'post-process', moduleId, prompt: '', label, config };
  },

  /** Create a generation task for one recipe step of a catalog entity (folder-09). */
  generate(
    moduleId: SubModuleId,
    entity: StoredCatalogEntity,
    step: GenerationStep,
    appOrigin: string,
    label: string,
  ): GenerateTask {
    return { type: 'generate', moduleId, prompt: '', label, entity, step, appOrigin };
  },

  /** Create a track-evaluation task (ECW Phase 13b) — assesses one production
   *  track and writes the assessed state back to /api/pipeline via callback. */
  evaluateTrack(
    moduleId: SubModuleId,
    entity: StoredCatalogEntity,
    trackId: PipelineTrackId,
    appOrigin: string,
    label: string,
  ): EvaluateTrackTask {
    return { type: 'evaluate-track', moduleId, prompt: '', label, entity, trackId, appOrigin };
  },

  /** Create a draft-ability-spec task (ECW B2) — proposes a starter GAS spec and
   *  writes effects[]/tagRules[] back to /api/ability-spec via callback. */
  draftAbilitySpec(
    moduleId: SubModuleId,
    params: { catalogId: string; entityId: string; ref: AbilityRef; instruction?: string },
    appOrigin: string,
    label: string,
  ): DraftAbilitySpecTask {
    return {
      type: 'draft-ability-spec',
      moduleId,
      prompt: '',
      label,
      catalogId: params.catalogId,
      entityId: params.entityId,
      ref: params.ref,
      instruction: params.instruction ?? '',
      appOrigin,
    };
  },

  /** Create a run-ai-tests task — runs the suite's automation tests into the run's
   *  report dir; the callback makes /api/ai-testing grade every scenario from UE's report. */
  runAITests(moduleId: SubModuleId, suite: TestSuite, appOrigin: string, label: string, runId: string): RunAITestsTask {
    return { type: 'run-ai-tests', moduleId, prompt: '', label, suite, appOrigin, runId };
  },

  /** Create a detect-stimuli task — parses a scenario description into
   *  stimuli/expectedActions and writes them back via callback. */
  detectStimuli(
    moduleId: SubModuleId,
    params: { scenarioId: number; scenarioDescription: string; targetClass: string },
    appOrigin: string,
    label: string,
  ): DetectStimuliTask {
    return {
      type: 'detect-stimuli',
      moduleId,
      prompt: '',
      label,
      scenarioId: params.scenarioId,
      scenarioDescription: params.scenarioDescription,
      targetClass: params.targetClass,
      appOrigin,
    };
  },

  /** Create a generate-gas-effects task (ECW B3a/B3b) — Claude writes buildable
   *  UGameplayEffect C++ + a UGA_Gen_* wiring ability into the additive Generated/ folders. */
  generateGasEffects(
    moduleId: SubModuleId,
    params: {
      ref: AbilityRef;
      effects: EditorEffect[];
      tagRules: TagRule[];
      scalars?: { manaCost?: number; cooldown?: number; damage?: number };
      /** Required — the codegen callback reports its result onto this spec. */
      catalogId: string;
      entityId: string;
    },
    appOrigin: string,
    label: string,
  ): GenerateGasEffectsTask {
    return {
      type: 'generate-gas-effects',
      moduleId,
      prompt: '',
      label,
      ref: params.ref,
      effects: params.effects,
      tagRules: params.tagRules,
      scalars: params.scalars,
      catalogId: params.catalogId,
      entityId: params.entityId,
      appOrigin,
    };
  },
};
