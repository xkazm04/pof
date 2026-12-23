/**
 * Per-task-type prompt builders for {@link buildTaskPrompt}.
 *
 * This module is a pure extraction of the former 540-line `switch` in
 * `cli-task.ts`: each task type's old `case` body lives here verbatim as a
 * focused handler, keyed by {@link CLITaskType} in {@link taskPromptHandlers}.
 * `buildTaskPrompt` computes the shared setup (`isUE5`, `knownAssetDomains`,
 * `wiringBlock`) once and dispatches through the map. The per-type logic —
 * prompt text, `registerCallback` calls, and asset logic — is unchanged, so
 * the assembled prompt for every task type is byte-for-byte identical to the
 * pre-extraction output.
 */

import type { ProjectContext } from '@/lib/prompt-context';
import type { SubModuleId } from '@/types/modules';
import {
  buildProjectContextHeader,
  getModuleDomainContext,
  getModuleName,
  getEnginePath,
} from '@/lib/prompt-context';
import { buildEvalPrompt } from '@/lib/evaluator/module-eval-prompts';
import { getModuleChecklist } from '@/lib/module-registry';
import { buildVisualCheckSection } from '@/lib/prompts/visual-check';
import { getRecipe, STEP_TO_LIFECYCLE, PROMPT_VERSION } from '@/lib/catalog/recipe';
import { trackLabel, trackHint } from '@/lib/pipeline/tracks';
import { buildAbilitySpecDraftPrompt } from '@/lib/ability/logic-prompts';
import { buildGenerateAbilityBundlePrompt } from '@/lib/ability/effect-codegen-prompt';
import { pathsForModule } from '@/lib/knowledge/module-paths';
import { buildRunTestsPrompt, buildMockStimuliPrompt } from '@/lib/prompts/ai-testing';
import { aiTestReportDir } from '@/lib/ai-testing/test-identity';
import { MIXAMO_DOWNLOAD_CONTRACT, MIXAMO_DOWNLOAD_CONTRACT_HEADING } from '@/lib/prompts/_shared';
import { buildSyncCheckPrompt } from '@/lib/prompts/level-design';
import { buildMaterialConfiguratorPrompt } from '@/lib/prompts/material-configurator';
import { buildPostProcessPrompt } from '@/lib/prompts/post-process';
import {
  buildAnimationChecklistPrompt,
  findAnimationChecklistStep,
} from '@/lib/prompts/animation-checklist';
import { logger } from '@/lib/logger';
import { normalizeProjectId } from '@/lib/project-id';

import {
  registerCallback,
  getCallback,
  buildCallbackSection,
  STATIC_VARIANT_ID,
  type CLITask,
  type CLITaskType,
  type ChecklistTask,
  type FeatureFixTask,
  type FeatureReviewTask,
  type ModuleScanTask,
  type WBPStarterTask,
  type ProcgenDungeonTask,
  type BiomeScatterTask,
  type LevelSyncTask,
  type MixamoImportTask,
  type CharacterSetupTask,
  type AudioImportTask,
  type GenerateTask,
  type EvaluateTrackTask,
  type DraftAbilitySpecTask,
  type GenerateGasEffectsTask,
  type RunAITestsTask,
  type DetectStimuliTask,
  type MaterialConfiguratorTask,
  type PostProcessTask,
} from '@/lib/cli-task';

/**
 * Shared setup computed once by {@link buildTaskPrompt} before dispatch and
 * passed to each handler — exactly the values that lived in the local scope of
 * the original `switch` (so each handler body can stay verbatim).
 */
export interface TaskPromptShared {
  /** Whether the project targets UE5 (drives domain/wiring/asset sections). */
  isUE5: boolean;
  /** Known asset domains for the task's module (empty for non-UE5). */
  knownAssetDomains: string[];
  /** Pre-assembled Wiring Requirements block ('' when not applicable or empty). */
  wiringBlock: string;
  /** Whether this task type can touch editor-only binary content — gates the tripwire. */
  touchesBinaryAssets: boolean;
}

/** A per-task-type prompt builder. Returns the fully assembled prompt string. */
export type TaskPromptHandler = (
  task: CLITask,
  ctx: ProjectContext,
  shared: TaskPromptShared,
) => string;

// ── Shared section composers (single source for the pieces every handler shares) ──

/**
 * The `## Domain Context` section — the one derivation shared by the checklist,
 * quick-action, feature-fix, and feature-review handlers (previously copied into
 * each). Returns `''` for non-UE5 projects or a module with no domain context,
 * otherwise the leading-`\n\n` block those handlers concatenate inline.
 */
function domainSection(isUE5: boolean, moduleId: SubModuleId, ueVersion: string): string {
  const domainContext = isUE5 ? getModuleDomainContext(moduleId, ueVersion) : undefined;
  return domainContext ? `\n\n## Domain Context\n${domainContext}` : '';
}

// ── Per-task-type handlers (verbatim from the former switch) ─────────────────

const checklist: TaskPromptHandler = (task, ctx, { isUE5, knownAssetDomains, wiringBlock, touchesBinaryAssets }) => {
  const ct = task as ChecklistTask;
  // The animations Setup Guide dispatches its steps as plain checklist tasks, so
  // for years only the step's bare `prompt` string shipped and the authored
  // Mixamo-retarget / commandlet-automation guidance in
  // `prompts/animation-checklist.ts` never reached a dispatched prompt. Resolve
  // the step by `itemId` and let that builder compose the body. `undefined` for
  // every other checklist item — including the `animations` roadmap items from
  // `module-registry`, which own their prompts — so they keep the generic body.
  const animStep = task.moduleId === 'animations' ? findAnimationChecklistStep(ct.itemId) : undefined;
  const header = buildProjectContextHeader(ctx, {
    knownAssetDomains,
    promptKind: 'ue-cpp',
    module: task.moduleId,
    includeBinaryTripwire: touchesBinaryAssets,
  });
  const domainBlock = domainSection(isUE5, task.moduleId, ctx.ueVersion);

  const cbId = registerCallback({
    url: `${ct.appOrigin}/api/checklist/complete`,
    method: 'POST',
    staticFields: {
      moduleId: task.moduleId,
      itemId: ct.itemId,
      projectPath: ctx.projectPath,
      // Which prompt-evolution variant this run dispatched ('static' = registry
      // default). Recorded in the completion payload so an A/B conclusion can
      // attribute the success/failure to the variant that produced it.
      promptVariantId: ct.promptVariantId ?? 'static',
    },
    schemaHint: '  "completed": true',
  });

  const itemDef = getModuleChecklist(task.moduleId).find((i) => i.id === ct.itemId);
  const visualBlock =
    isUE5 && itemDef?.visualCheck
      ? `\n\n${buildVisualCheckSection({
          projectPath: ctx.projectPath,
          appOrigin: ct.appOrigin,
          moduleId: task.moduleId,
          itemId: ct.itemId,
          ueVersion: ctx.ueVersion,
        })}`
      : '';

  const lightingBlock =
    isUE5 && itemDef?.lightingCheck
      ? `\n\n${buildVisualCheckSection({
          projectPath: ctx.projectPath,
          appOrigin: ct.appOrigin,
          moduleId: task.moduleId,
          itemId: ct.itemId,
          ueVersion: ctx.ueVersion,
          mode: 'lighting',
        })}`
      : '';

  const characterBlock =
    isUE5 && itemDef?.characterCheck
      ? `\n\n${buildVisualCheckSection({
          projectPath: ctx.projectPath,
          appOrigin: ct.appOrigin,
          moduleId: task.moduleId,
          itemId: ct.itemId,
          ueVersion: ctx.ueVersion,
          mode: 'character',
        })}`
      : '';

  // The builder emits its own routed header (same `moduleKnowledge('animations')`
  // routing + binary tripwire) plus the Domain Context line, so it replaces the
  // generic body wholesale rather than being appended to it.
  const body = animStep
    ? buildAnimationChecklistPrompt(animStep, ctx)
    : `${header}${domainBlock}\n\n## Task\n${task.prompt}`;

  const artifactBlock = checklistArtifactBlock(ct, ctx);

  return `${body}${wiringBlock}\n\n${buildCallbackSection(getCallback(cbId)!)}${visualBlock}${lightingBlock}${characterBlock}${artifactBlock}`;
};

/**
 * The synthetic catalog a checklist run's work product is filed under, so the
 * judge fleet has something to score. `entityId` is the module, `step` the
 * checklist item id.
 *
 * Checklist dispatches are the most common thing a user runs, and until now they
 * were scored ONLY by a boolean the run wrote about itself: the callback flips
 * `completed` and `/api/checklist/complete` books the trial with
 * `success = completed !== false`. A checklist writes no artifact, and the judge
 * fleet enumerates catalogs from `step-facts.json`, so no verdict could ever
 * exist for one — the A/B rail was optimising a self-report
 * (ai-registry `software-engineering/quality-gates`).
 */
export const CHECKLIST_RUNS_CATALOG_ID = 'checklist-runs';

/**
 * The SECOND `@@CALLBACK` a checklist run emits — the run's work product, filed
 * as a `checklist-runs` pipeline artifact so a judge verdict can exist for it.
 *
 * Emitted ONLY when the run was served a real prompt-evolution variant (the
 * `generate` handler gates its variant stamp the same way): a static-prompt run
 * is not a trial of anything, so the static path stays byte-identical and spends
 * nothing. `status`/`tier` ride in `staticFields` — which take precedence over
 * the model's JSON — so a run cannot mark its own work `pass`; the server
 * records it UNGRADED (no checker is registered for this catalog) and the judge
 * fleet supplies the verdict.
 */
function checklistArtifactBlock(ct: ChecklistTask, ctx: ProjectContext): string {
  if (!ct.promptVariantId || ct.promptVariantId === STATIC_VARIANT_ID) return '';

  const cbId = registerCallback({
    url: `${ct.appOrigin}/api/pipeline-artifacts`,
    method: 'POST',
    staticFields: {
      catalogId: CHECKLIST_RUNS_CATALOG_ID,
      entityId: ct.moduleId,
      step: ct.itemId,
      // Never the run's own verdict on itself.
      status: 'pending',
      tier: 'L0',
      promptVersion: PROMPT_VERSION,
      promptVariantId: ct.promptVariantId,
    },
    schemaHint:
      '  "data": {\n' +
      '    "summary": "<what you actually changed, in one or two sentences>",\n' +
      '    "filesTouched": ["<repo-relative path>", "..."],\n' +
      `    "buildOk": true,          // did ${getModuleName(ctx.projectName)} build after your change (judged from the newest Saved/Logs/*.log, NOT the exit code)\n` +
      '    "verification": "<the command or observation that proves it works — say \'none\' if you did not run one>",\n' +
      '    "gaps": "<what you did NOT do, or left unverified>"\n' +
      '  },\n' +
      '  "ueAssets": ["<UE asset path(s) you created/modified>"]',
  });

  return `\n\n${buildCallbackSection(getCallback(cbId)!)}`;
}

const quickActionOrAskClaude: TaskPromptHandler = (task, ctx, { isUE5, knownAssetDomains, wiringBlock, touchesBinaryAssets }) => {
  const header = buildProjectContextHeader(ctx, {
    knownAssetDomains,
    promptKind: 'ue-cpp',
    module: task.moduleId,
    includeBinaryTripwire: touchesBinaryAssets,
  });
  const domainBlock = domainSection(isUE5, task.moduleId, ctx.ueVersion);
  return `${header}${domainBlock}\n\n## Task\n${task.prompt}${wiringBlock}`;
};

const featureFix: TaskPromptHandler = (task, ctx, { isUE5, knownAssetDomains, wiringBlock, touchesBinaryAssets }) => {
  const ft = task as FeatureFixTask;
  const header = buildProjectContextHeader(ctx, {
    knownAssetDomains,
    promptKind: 'ue-cpp',
    module: task.moduleId,
    includeBinaryTripwire: touchesBinaryAssets,
  });
  const domainBlock = domainSection(isUE5, task.moduleId, ctx.ueVersion);
  const fileSection =
    ft.filePaths.length > 0
      ? `\n\n## Relevant Files\n${ft.filePaths.map((fp) => `- ${fp}`).join('\n')}\n\nStart by reading these files to understand the current implementation.`
      : '';
  const qualityNote =
    ft.qualityScore != null ? ` (current quality: ${ft.qualityScore}/5)` : '';

  const cbId = registerCallback({
    url: `${ft.appOrigin}/api/feature-matrix`,
    method: 'PATCH',
    staticFields: {
      moduleId: ft.moduleId,
      featureName: ft.featureName,
      status: 'improved',
      // The route is project-scoped: without the run's project the PATCH resolves
      // unscoped and 409s on the project's own row. Guarded by
      // cli-callback-scope-guard.test.ts.
      projectId: normalizeProjectId(ctx.projectPath),
    },
    schemaHint: '  "completed": true',
  });

  return `${header}${domainBlock}\n${fileSection}\n\n## Task: Improve "${ft.featureName}"\n\nCurrent status: **${ft.status}**${qualityNote}\n\n### What needs to be done\n${ft.nextSteps}\n\nImplement all the improvements listed above. Work through them methodically — read existing code first, then make targeted changes. The goal is to bring this feature to production quality (5/5).${wiringBlock}\n\n### Completion\n\nAfter you have completed **all** improvements and verified they compile correctly, mark the feature as improved. If you could not finish them, submit \`"completed": false\`: the feature then keeps its current status.\n\n${buildCallbackSection(getCallback(cbId)!)}`;
};

const featureReview: TaskPromptHandler = (task, ctx, { isUE5, touchesBinaryAssets }) => {
  const rt = task as FeatureReviewTask;
  const moduleName = getModuleName(ctx.projectName);
  const header = buildProjectContextHeader(ctx, {
    includeBuildCommand: false,
    includeRules: false,
    promptKind: 'ue-cpp',
    module: task.moduleId,
    includeBinaryTripwire: touchesBinaryAssets,
  });
  const domainBlock = domainSection(isUE5, task.moduleId, ctx.ueVersion);
  const featureList = rt.features
    .map((f, i) => `${i + 1}. **${f.featureName}** [${f.category}]: ${f.description}`)
    .join('\n');

  const cbId = registerCallback({
    url: `${rt.appOrigin}/api/feature-matrix/import`,
    method: 'POST',
    staticFields: {
      moduleId: task.moduleId,
      // The review is ABOUT the run's project: without it the import writes
      // unattributed ('') rows that list beside the project's own.
      projectId: normalizeProjectId(ctx.projectPath),
    },
    schemaHint: `  "reviewedAt": "<ISO timestamp>",
  "features": [
    {
      "featureName": "<exact name from list>",
      "category": "<category>",
      "status": "implemented|partial|missing|unknown",
      "description": "<your description of what exists>",
      "filePaths": ["${isUE5 ? 'Source/path/to/File.h' : 'src/path/to/file.ts'}"],
      "reviewNotes": "<brief explanation>",
      "qualityScore": <1-5 or null if missing>,
      "nextSteps": "<concrete actions to reach pro quality>"
    }
  ]`,
  });

  const searchInstr = isUE5
    ? `1. For each feature, search Source/${moduleName}/ for relevant C++ classes, headers, and config.`
    : `1. For each feature, search the project source code for relevant implementations.`;

  const qualityRef = isUE5
    ? '   - **5**: Pro / production-grade — robust, optimized, follows UE best practices'
    : '   - **5**: Pro / production-grade — robust, optimized, follows best practices';

  const reviewRules = isUE5
    ? `### Rules
- Do NOT modify any project files — this is a read-only review.
- Do NOT use TodoWrite or Task/Explore tools.
- Do NOT write any files to disk — submit results using the callback format below.`
    : `### Rules
- Do NOT modify any project files — this is a read-only review.
- Do NOT write any files to disk — submit results using the callback format below.`;

  return `${header}${domainBlock}

## Task: Feature Review for "${rt.moduleLabel}"

Scan the project source code and determine the implementation status of each feature listed below.

### Features to Check
${featureList}

### Instructions
${searchInstr}
2. Determine the status:
   - **implemented**: Feature is fully present and functional code exists
   - **partial**: Some parts exist but incomplete (e.g., class exists but methods are empty)
   - **missing**: No evidence of this feature in the codebase
   - **unknown**: Cannot determine
3. Record file paths (relative to project root) that contain the implementation.
4. Write brief review notes explaining your assessment.
5. Assign a **qualityScore** from 1 to 5 measuring production readiness:
   - **1**: Stub / placeholder only — no real logic
   - **2**: Basic skeleton — compiles but lacks core behavior
   - **3**: Functional — works for basic cases, needs polish
   - **4**: Solid — handles edge cases, good structure, minor gaps
${qualityRef}
   For missing features, use \`null\`.
6. Write **nextSteps**: a concise list of what is needed to reach quality 5 (pro-grade). Focus on concrete actions: missing methods, unhandled edge cases, performance gaps, best practices not yet followed. For features already at 5, write "None — production ready." For missing features, describe what needs to be built from scratch.

${reviewRules}

Include ALL features from the list, even if missing. Use the EXACT featureName strings.

${buildCallbackSection(getCallback(cbId)!)}`;
};

const moduleScan: TaskPromptHandler = (task, ctx) => {
  const st = task as ModuleScanTask;
  const moduleName = getModuleName(ctx.projectName);
  const sourcePath = `Source/${moduleName}/`;
  const passPrompts = st.passes.map((pass) =>
    buildEvalPrompt({
      moduleId: task.moduleId,
      pass,
      projectName: ctx.projectName,
      moduleName,
      sourcePath,
    }),
  );
  const combinedPassPrompt = passPrompts.join('\n\n---\n\n');
  const previousSection = st.previousFindings
    ? `\n\n## Previous Findings (for context)\nThese issues were found in a previous scan. Focus on NEW issues or verify whether these have been fixed:\n${st.previousFindings}`
    : '';

  const cbId = registerCallback({
    url: `${st.appOrigin}/api/module-scan/import`,
    method: 'POST',
    staticFields: {
      moduleId: task.moduleId,
      // The passes this scan RAN, so the server records a clean pass (and can
      // tell "no longer found" from "not re-scanned") even when it found nothing.
      passes: st.passes,
    },
    schemaHint: `  "findings": [
    {
      "pass": "${st.passes.join('|')}",
      "category": "string",
      "severity": "critical|high|medium|low",
      "file": "relative/path.h or null",
      "line": null,
      "description": "what the issue is",
      "suggestedFix": "specific fix",
      "effort": "trivial|small|medium|large"
    }
  ]`,
  });

  return `${combinedPassPrompt}${previousSection}

${buildCallbackSection(getCallback(cbId)!)}`;
};

const wbpStarter: TaskPromptHandler = (task, ctx, { touchesBinaryAssets }) => {
  const wt = task as WBPStarterTask;
  const header = buildProjectContextHeader(ctx, {
    promptKind: 'ue-cpp',
    module: task.moduleId,
    includeBinaryTripwire: touchesBinaryAssets,
  });
  const cls = wt.targetClass;
  const name = cls.replace(/^U/, '');
  const moduleName = getModuleName(ctx.projectName);
  return `${header}

## Task: Scaffold a Widget Blueprint stub for \`${cls}\`

\`${cls}\` is a C++ UUserWidget that uses \`UPROPERTY(meta=(BindWidget))\` members, so it cannot run without a companion Widget Blueprint authored in the UMG editor — and the widget tree itself cannot be created from Python. Scaffold the stub asset plus a wiring README so the operator can finish it by hand.

1. **Find and read the header** for \`${cls}\` under \`Source/\` (e.g. \`Source/${moduleName}/UI/${name}.h\`).
2. **Extract the bind targets**: every \`UPROPERTY(meta=(BindWidget))\` and \`UPROPERTY(meta=(BindWidgetOptional))\` member. Record each property name, its \`UWidget\` subtype (UProgressBar, UTextBlock, UImage, UCanvasPanel, …), and whether it is required (BindWidget) or optional (BindWidgetOptional).
3. **Create the stub WBP via the full editor.** Do NOT use \`-run=pythonscript\` — that commandlet path is unreliable for asset creation. Use the full editor with \`-ExecutePythonScript=\` instead:
   \`& "<UnrealEditor.exe>" "<the .uproject in ${ctx.projectPath}>" -ExecutePythonScript="<your script>"\`
   The Python should:
   - build \`factory = unreal.WidgetBlueprintFactory()\` and set its parent class to \`${cls}\` (\`unreal.load_class(None, "/Script/${moduleName}.${name}")\`, adjusting the module path if needed);
   - call \`unreal.AssetToolsHelpers.get_asset_tools().create_asset("WBP_${name}", "/Game/UI", unreal.WidgetBlueprint, factory)\`;
   - save the new asset. The result is an empty shell — that is expected; Python cannot author the widget tree or resolve BindWidget names.
4. **Write the wiring README** to \`Source/${moduleName}/UI/WBP_${name}.README.md\` containing:
   - the parent C++ class (\`${cls}\`) and the WBP asset path (\`/Game/UI/WBP_${name}\`);
   - a markdown table with one row per bind target: \`| Property name | Widget type | Required? | Suggested parent/slot |\`;
   - a "How to finish in the UMG editor" section: open the WBP, add each child widget using the EXACT property name (BindWidget resolves by name), parent them under a root Canvas Panel, then compile.
5. **Report** a one-paragraph summary: the WBP asset path, how many bind targets were found, and the README path.

This is a scaffold only — laying out the widget tree is the operator's manual UMG-editor step. Do not attempt the tree from Python.`;
};

const procgenDungeon: TaskPromptHandler = (task, ctx, { touchesBinaryAssets }) => {
  const pt = task as ProcgenDungeonTask;
  const header = buildProjectContextHeader(ctx, {
    promptKind: 'ue-python',
    module: task.moduleId,
    includeBinaryTripwire: touchesBinaryAssets,
  });
  const cbId = registerCallback({
    url: `${pt.appOrigin}/api/level-design/procgen-result`,
    method: 'POST',
    // Everything that describes the run AS DISPATCHED rides here, so the ledger
    // records what was actually asked for and a prompt cannot rewrite it.
    staticFields: {
      moduleId: task.moduleId,
      seed: pt.seed,
      docId: pt.docId ?? null,
      algorithm: 'ARPGLevelGenerator',
      params: { moduleId: task.moduleId, roomCountRequested: pt.roomCount },
    },
    schemaHint:
      '  "roomCount": <number of rooms the generator reported>,\n' +
      '  "mapPath": "<the map the run wrote, e.g. /Game/Maps/ProcGenDungeon>",\n' +
      '  "success": true,\n' +
      '  "failureReason": ""',
  });
  return `${header}

## Task: Generate a procedural dungeon with ARPGLevelGenerator

Run the existing placement script \`build_procgen_dungeon.py\` to bake a fresh
multi-room dungeon into \`/Game/Maps/ProcGenDungeon\` with these parameters:
- Room count: **${pt.roomCount}**
- Seed: **${pt.seed}**

Steps:
1. Find the \`.uproject\` under \`${ctx.projectPath}\` and the script at
   \`${ctx.projectPath}/Content/Python/build_procgen_dungeon.py\`.
2. Run it via the FULL editor with the params as environment variables — NOT
   \`-run=pythonscript\`. PowerShell:
   \`$env:PROCGEN_ROOMS=${pt.roomCount}; $env:PROCGEN_SEED=${pt.seed}; & "<UnrealEditor.exe>" "<.uproject>" -ExecutePythonScript="<the script path above>" -unattended -nopause -nosplash\`
3. The headless editor exits non-zero on a benign shutdown crash — judge success
   by the LOG, not the exit code. In the newest \`Saved/Logs/${getModuleName(ctx.projectName)}*.log\`, find the
   line \`[LevelGenerator] ... Generated N rooms\` and \`Baked N BlockoutRoom actors\`.
4. Submit the generated room count via the callback below.
5. **If the run FAILED, submit anyway** with \`"success": false\` and a
   \`failureReason\` naming what went wrong (the log line, the missing asset, the
   exception). A failed run is recorded as a run — staying silent erases it.

${buildCallbackSection(getCallback(cbId)!)}`;
};

const biomeScatter: TaskPromptHandler = (task, ctx, { touchesBinaryAssets }) => {
  const st = task as BiomeScatterTask;
  const header = buildProjectContextHeader(ctx, {
    promptKind: 'ue-python',
    module: task.moduleId,
    includeBinaryTripwire: touchesBinaryAssets,
  });
  const cbId = registerCallback({
    url: `${st.appOrigin}/api/level-design/scatter-result`,
    method: 'POST',
    staticFields: {
      moduleId: task.moduleId,
      seed: st.seed,
      docId: st.docId ?? null,
      algorithm: 'AARPGVegetationScatter',
      params: { moduleId: task.moduleId, density: st.density },
    },
    schemaHint:
      '  "instanceCount": <number of instances the scatter reported>,\n' +
      '  "mapPath": "<the map the run wrote, e.g. /Game/Maps/VerticalSlice>",\n' +
      '  "success": true,\n' +
      '  "failureReason": ""',
  });
  return `${header}

## Task: Scatter the arena floor with props (AARPGVegetationScatter)

Run the placement script \`scatter_biome_ue.py\` to author the biome + scatter
greybox props onto \`/Game/Maps/VerticalSlice\`'s arena floor, with:
- Density multiplier: **${st.density}**
- Seed: **${st.seed}**

Steps:
1. Find the \`.uproject\` under \`${ctx.projectPath}\` and the script at
   \`${ctx.projectPath}/Content/Python/scatter_biome_ue.py\`.
2. Run it via the FULL editor with the params as environment variables — NOT
   \`-run=pythonscript\`. PowerShell:
   \`$env:SCATTER_DENSITY=${st.density}; $env:SCATTER_SEED=${st.seed}; & "<UnrealEditor.exe>" "<.uproject>" -ExecutePythonScript="<the script path above>" -unattended -nopause -nosplash\`
3. The headless editor exits non-zero on a benign shutdown crash — judge by the
   LOG. In the newest \`Saved/Logs/${getModuleName(ctx.projectName)}*.log\`, find \`[scatter_biome] Scattered N instances\`.
4. Submit the instance count via the callback below.
5. **If the run FAILED, submit anyway** with \`"success": false\` and a
   \`failureReason\` naming what went wrong. A failed run is recorded as a run —
   staying silent erases it.

${buildCallbackSection(getCallback(cbId)!)}`;
};

/**
 * Level sync check — the one path that can write `syncReport` / `lastCodeHash`.
 *
 * The prompt body is the shared `buildSyncCheckPrompt` (so the sync instructions
 * live with the other level-design prompts); this handler only bolts on the
 * callback, exactly like its procgen/scatter neighbours above. `docId` rides in
 * `staticFields`, so the report can only ever land on the document that asked
 * for it — a prompt cannot retarget another level.
 */
const levelSync: TaskPromptHandler = (task, ctx) => {
  const lt = task as LevelSyncTask;
  const cbId = registerCallback({
    url: `${lt.appOrigin}/api/level-design/sync-result`,
    method: 'POST',
    staticFields: { moduleId: task.moduleId, docId: lt.doc.id },
    schemaHint:
      '  "status": "synced|doc-ahead|code-ahead|diverged",\n' +
      '  "codeHash": "<fingerprint of the code you compared>",\n' +
      '  "divergences": [\n' +
      '    {\n' +
      '      "roomId": "<one of the room ids above>",\n' +
      '      "roomName": "<room name>",\n' +
      '      "field": "difficulty",\n' +
      '      "docValue": "<value in the design doc>",\n' +
      '      "codeValue": "<value in the C++>",\n' +
      '      "severity": "info|warning|critical",\n' +
      '      "suggestion": "<one-line fix>"\n' +
      '    }\n' +
      '  ]',
  });
  return `${buildSyncCheckPrompt(lt.doc, ctx)}

${buildCallbackSection(getCallback(cbId)!)}`;
};

const mixamoImport: TaskPromptHandler = (task, ctx, { touchesBinaryAssets }) => {
  const mt = task as MixamoImportTask;
  const header = buildProjectContextHeader(ctx, {
    promptKind: 'ue-python',
    module: task.moduleId,
    includeBinaryTripwire: touchesBinaryAssets,
  });
  const cbId = registerCallback({
    url: `${mt.appOrigin}/api/animations/mixamo-result`,
    method: 'POST',
    staticFields: { moduleId: task.moduleId, importDir: mt.importDir },
    schemaHint: '  "importedCount": <number of animations imported + retargeted>',
  });
  return `${header}

## Task: Import + retarget Mixamo animations (mixamo_pipeline.py)

The operator has downloaded animations from Mixamo and dropped the FBX files into
a watched folder. Run the project's import/retarget pipeline over them.

${MIXAMO_DOWNLOAD_CONTRACT_HEADING}
${MIXAMO_DOWNLOAD_CONTRACT}

**Run the pipeline:**
1. Find the \`.uproject\` under \`${ctx.projectPath}\` and the script at
   \`${ctx.projectPath}/Content/Python/mixamo_pipeline.py\`.
2. Run it via the FULL editor with the import dir + target skeleton as environment
   variables — NOT \`-run=pythonscript\` (see the Interchange FBX pitfall above).
   PowerShell:
   \`$env:MIXAMO_IMPORT_DIR="${mt.importDir}"; $env:MIXAMO_TARGET_SKELETON="${mt.targetSkeleton}"; & "<UnrealEditor.exe>" "<.uproject>" -ExecutePythonScript="<the script path above>" -unattended -nopause -nosplash\`
3. The headless editor exits non-zero on a benign shutdown crash — judge by the
   LOG, not the exit code. In the newest \`Saved/Logs/${getModuleName(ctx.projectName)}*.log\`, find the pipeline's
   \`unreal.ScopedSlowTask\` progress lines and the final imported/retargeted count.
4. Submit the imported animation count via the callback below.

${buildCallbackSection(getCallback(cbId)!)}`;
};

const characterSetup: TaskPromptHandler = (task, ctx, { knownAssetDomains, touchesBinaryAssets }) => {
  const cst = task as CharacterSetupTask;
  const header = buildProjectContextHeader(ctx, {
    knownAssetDomains,
    promptKind: 'ue-python',
    module: task.moduleId,
    includeBinaryTripwire: touchesBinaryAssets,
  });
  const sourceNote =
    cst.source === 'mannequin'
      ? 'Source = **UE Mannequin** (MoverTests plugin — free, no download). Enable the `MoverTests` plugin if it is not already enabled, then trigger an asset-registry rescan of `/MoverTests` before referencing its assets (newly-enabled plugin content is invisible until rescanned).'
      : cst.source === 'mixamo'
        ? 'Source = **Mixamo**. The skeletal mesh + retargeted animations come from the Mixamo import step (see the Animations module). Use the imported mesh/skeleton paths if they differ from the defaults below.'
        : 'Source = **Custom (Blender)**. The skeletal mesh is the Blender-exported + UE-imported asset; ensure it imported at unit scale 1.0 before wiring.';

  return `${header}

## Task: Wire the slice characters (setup_characters_ue.py)

Assign the chosen rigged mesh + AnimBP to the player and enemy pawns, and apply
the enemy's contrast material — the wiring step of the character-source wizard.

${sourceNote}

**Assets to wire (use these EXACT paths — do not invent):**
- Player skeletal mesh: \`${cst.playerMesh}\`
- Enemy skeletal mesh: \`${cst.enemyMesh}\`
- Animation Blueprint: \`${cst.animBlueprint}\`
- Enemy material (strong contrast): \`${cst.enemyMaterial}\`

**Run the wiring script:**
1. Find the \`.uproject\` under \`${ctx.projectPath}\` and the script at
   \`${ctx.projectPath}/Content/Python/setup_characters_ue.py\`.
2. Run it via the FULL editor with the asset paths as environment variables —
   NOT \`-run=pythonscript\`. PowerShell:
   \`$env:CHAR_SOURCE="${cst.source}"; $env:CHAR_PLAYER_MESH="${cst.playerMesh}"; $env:CHAR_ENEMY_MESH="${cst.enemyMesh}"; $env:CHAR_ANIMBP="${cst.animBlueprint}"; $env:CHAR_ENEMY_MATERIAL="${cst.enemyMaterial}"; & "<UnrealEditor.exe>" "<.uproject>" -ExecutePythonScript="<the script path above>" -unattended -nopause -nosplash\`
3. Set the SkeletalMesh + AnimClass on the **placed instances** in the slice map,
   not only the Blueprint CDO — a Python session can bake the native default into
   the .umap and silently override the CDO at runtime. The standard mannequin
   mesh offset is (0,0,-90) with yaw -90.
4. Build if any C++ changed, then report what was wired. Verification is the
   separate "Verify character locomotes" step (an agentic screenshot + Gemini
   humanoid/pose check) — you do NOT need to add a callback here.`;
};

const audioImport: TaskPromptHandler = (task, ctx, { knownAssetDomains, touchesBinaryAssets }) => {
  const at = task as AudioImportTask;
  const header = buildProjectContextHeader(ctx, {
    knownAssetDomains,
    promptKind: 'ue-python',
    module: task.moduleId,
    includeBinaryTripwire: touchesBinaryAssets,
  });
  const cbId = registerCallback({
    url: `${at.appOrigin}/api/audio/import-result`,
    method: 'POST',
    staticFields: {
      setName: at.setName,
      eventKey: at.eventKey,
      surface: at.surface,
    },
    schemaHint: '  "assetsImported": 3,\n  "cuePath": "/Game/Audio/footstep-stone/SC_footstep_stone",\n  "wiredEvent": "AnimNotify_FootstepEffect|stone"',
  });

  const assetsArg = at.assets.map((a) => a.srcAbsPath).join(';');
  // Derive from the project's UE version so the audio-import command can never
  // name a different engine than the prompt header's `Engine:` line.
  const editorExe = `${getEnginePath(ctx.ueVersion)}\\Engine\\Binaries\\Win64\\UnrealEditor.exe`;

  return `${header}

## Task: Import audio set into UE (import_audio_set.py)

Import the **${at.setName}** set into the UE project as USoundWaves + a
randomising USoundCue, and (best-effort) wire it to the corresponding
AnimNotify.

Loop flag for this set: **${at.loop ? 'LOOPING' : 'one-shot'}** — set
\`USoundWave.looping = ${at.loop ? 'True' : 'False'}\` on every imported wave.

1. FIRST verify the importer exists: \`${ctx.projectPath}/Content/Python/import_audio_set.py\`.
   PoF does NOT ship this script. If it is absent, author it before step 2 (read
   \`AUDIO_SET_NAME\` / \`AUDIO_EVENT_KEY\` / \`AUDIO_SURFACE\` / \`AUDIO_LOOP\` /
   \`AUDIO_SOURCES\` from the environment, import each source path as a USoundWave
   under \`/Game/Audio/<set>/\`, set \`looping\` from \`AUDIO_LOOP\`, build a randomising
   USoundCue \`SC_<set>\`, best-effort wire the AnimNotify, and print the DONE line in
   step 3). Never report an import you did not actually run.
2. From the UE project root, set the env vars then run the FULL editor with
   \`-ExecutePythonScript\` (PowerShell):
   \`$env:AUDIO_SET_NAME="${at.setName}"; $env:AUDIO_EVENT_KEY="${at.eventKey ?? ''}"; $env:AUDIO_SURFACE="${at.surface ?? ''}"; $env:AUDIO_LOOP="${at.loop ? '1' : '0'}"; $env:AUDIO_SOURCES="${assetsArg}"; & "${editorExe}" "<the .uproject>" -ExecutePythonScript="Content/Python/import_audio_set.py" -unattended -nopause -nosplash\`
   The source paths above are absolute — do not re-expand them.
3. Read the script's final \`[import_audio_set] DONE\` line: it prints
   \`assetsImported=N cuePath=/Game/Audio/<set>/SC_<set> wiredEvent=<name|null>\`.
4. Submit the result via @@CALLBACK. If the import did not run, submit
   \`assetsImported: 0\` with \`cuePath: null\` — the Library reads that as UNVERIFIED,
   which is the truth; a fabricated cue path is not.

${buildCallbackSection(getCallback(cbId)!)}`;
};

/**
 * The variant-able BODY of a generate dispatch — the recipe's step prompt, without
 * the callback section. `''` when the catalog has no registered recipe (the caller
 * decides what to say about that; this stays silent so it can be called twice —
 * once to materialize the body for variant resolution, once to build the prompt).
 */
function recipeStepBody(gt: GenerateTask, ctx: ProjectContext): string {
  const recipe = getRecipe(gt.entity.catalogId);
  // The recipes are written against PoF's own module; another game hears its own.
  return recipe ? pathsForModule(recipe.buildStepPrompt(gt.entity, gt.step, ctx), getModuleName(ctx.projectName)) : '';
}

/** The variant-able body of an evaluate-track dispatch (no callback section). */
function evaluateTrackBody(et: EvaluateTrackTask): string {
  const label = trackLabel(et.trackId);
  return (
    `Evaluate the "${label}" production track for the ${et.entity.catalogId} entity "${et.entity.name}".\n\n` +
    `Track scope: ${trackHint(et.trackId)}\n\n` +
    `Assess what exists today (in the UE project + this catalog entity's data), then judge ` +
    `whether the "${label}" track is not-started / in-progress / done / blocked, and list the ` +
    `concrete next steps to bring it to a playable "done" state. Be specific about file paths, ` +
    `asset names, and which existing PoF systems to reuse.`
  );
}

/**
 * The part of a task's prompt a prompt-evolution VARIANT may replace.
 *
 * For most task types that is simply `task.prompt` (the registry/caller text). The
 * recipe-driven types (`generate`, `evaluate-track`) carry `prompt: ''` and compose
 * their body inside the handler, so serving a variant to them was impossible — the
 * swap had nothing to swap. Materializing the body here lets the dispatch path seed a
 * baseline from it and hand a served variant back through `task.prompt`, which both
 * handlers now prefer when non-empty. The callback section is deliberately NOT part of
 * the body: it is per-dispatch machinery, not prompt wording under test.
 */
export function taskVariantBody(task: CLITask, ctx: ProjectContext): string {
  if (task.type === 'generate') return recipeStepBody(task as GenerateTask, ctx);
  if (task.type === 'evaluate-track') return evaluateTrackBody(task as EvaluateTrackTask);
  if (task.type === 'material-configurator') {
    return buildMaterialConfiguratorPrompt((task as MaterialConfiguratorTask).config, ctx);
  }
  if (task.type === 'post-process') return buildPostProcessPrompt((task as PostProcessTask).config, ctx);
  return task.prompt;
}

/**
 * Material-configurator handler — the standalone builder, brought onto the rail.
 *
 * `buildMaterialConfiguratorPrompt` composes its OWN project-context header (via
 * `PromptBuilder.withProjectContext`), so this handler deliberately adds nothing:
 * no second header, no wiring block, no callback section. With no variant served
 * the returned string is byte-identical to what the old raw `sendPrompt` sent.
 */
const materialConfigurator: TaskPromptHandler = (task, ctx) => {
  const mt = task as MaterialConfiguratorTask;
  // A served prompt-evolution variant (or the pre-materialized body from
  // `taskVariantBody`) arrives on `task.prompt`; recompute only when the dispatch
  // path resolved nothing, so the static path stays byte-identical.
  return mt.prompt.trim() ? mt.prompt : buildMaterialConfiguratorPrompt(mt.config, ctx);
};

/** Post-process handler — same contract as {@link materialConfigurator}: the builder owns the whole prompt. */
const postProcess: TaskPromptHandler = (task, ctx) => {
  const pt = task as PostProcessTask;
  return pt.prompt.trim() ? pt.prompt : buildPostProcessPrompt(pt.config, ctx);
};

const generate: TaskPromptHandler = (task, ctx) => {
  const gt = task as GenerateTask;
  const recipe = getRecipe(gt.entity.catalogId);
  if (!recipe) {
    // No recipe is registered for this catalog, so there is no step prompt to
    // build. The historical fallback returns the bare entity NAME — a one-word
    // "prompt" that reads as a normal dispatch. Say so out loud; the return
    // value is unchanged so no caller behaviour shifts.
    logger.warn(
      `[buildTaskPrompt:generate] no recipe registered for catalog "${gt.entity.catalogId}" — ` +
        `dispatching the bare entity name ("${gt.entity.name}") with no step prompt or callback. ` +
        'Register the catalog recipe in src/lib/catalog/recipe.ts.',
    );
    return gt.entity.name;
  }
  // A served prompt-evolution variant (or the pre-materialized recipe body) arrives
  // on `task.prompt`; recompute only when the dispatch path resolved nothing, so the
  // static path stays byte-identical to the pre-variant output.
  const base = gt.prompt.trim() ? gt.prompt : recipeStepBody(gt, ctx);
  const cbId = registerCallback({
    url: `${gt.appOrigin}/api/catalog`,
    method: 'POST',
    staticFields: {
      action: 'transition',
      catalogId: gt.entity.catalogId,
      entityId: gt.entity.id,
      nextLifecycle: STEP_TO_LIFECYCLE[gt.step],
      // Stamp the prompt-pack version into the callback payload so the judge
      // fleet can correlate verdicts to the prompt generation that produced them.
      promptVersion: PROMPT_VERSION,
      // …and the VARIANT that was actually served, so /api/catalog can book the
      // trial for the running test this run belongs to (the recipe path's leg 2).
      // A run served the static recipe prompt is not a trial of anything, so it
      // adds NO field — the static prompt stays byte-identical to the pre-A/B one.
      ...(gt.promptVariantId && gt.promptVariantId !== STATIC_VARIANT_ID
        ? { promptVariantId: gt.promptVariantId }
        : {}),
    },
    schemaHint:
      '  "ueAssets": ["<UE asset path(s) you created/modified>"],\n' +
      '  "testResult": "pass|fail"  // only required for the verify step',
  });
  return `${base}\n\n${buildCallbackSection(getCallback(cbId)!)}`;
};

const evaluateTrack: TaskPromptHandler = (task, ctx) => {
  const et = task as EvaluateTrackTask;
  // Prefer the served variant / pre-materialized body (see `taskVariantBody`).
  const base = et.prompt.trim() ? et.prompt : evaluateTrackBody(et);
  const cbId = registerCallback({
    url: `${et.appOrigin}/api/pipeline`,
    method: 'POST',
    staticFields: {
      catalogId: et.entity.catalogId,
      entityId: et.entity.id,
      trackId: et.trackId,
    },
    schemaHint:
      '  "state": "not-started|in-progress|done|blocked",  // your assessed coverage of this track\n' +
      '  "note": "<one-line summary of current state / the key next step>"',
  });
  return `${base}\n\n${buildCallbackSection(getCallback(cbId)!)}`;
};

const draftAbilitySpec: TaskPromptHandler = (task, ctx) => {
  const dt = task as DraftAbilitySpecTask;
  const base = buildAbilitySpecDraftPrompt(dt.ref, dt.instruction);
  const cbId = registerCallback({
    url: `${dt.appOrigin}/api/ability-spec`,
    method: 'POST',
    // The POST is a slice-merge (absent = keep): a redraft keeps the authored
    // attributes/relationships/loadout but must still drop the forge provenance
    // its effects no longer come from — hence the explicit null.
    staticFields: { catalogId: dt.catalogId, entityId: dt.entityId, provenance: null },
    schemaHint:
      '  "effects": [\n' +
      '    { "id": "<id>", "name": "GE_<Name>", "duration": "instant|duration|infinite", "durationSec": 0, "cooldownSec": 0, "color": "#rrggbb", "modifiers": [{ "attribute": "Health", "operation": "add|multiply", "magnitude": 0 }], "grantedTags": [] }\n' +
      '  ],\n' +
      '  "tagRules": [\n' +
      '    { "id": "<id>", "sourceTag": "<tag>", "targetTag": "State.Dead", "type": "blocks|cancels|requires" }\n' +
      '  ]',
  });
  return `${base}\n\n${buildCallbackSection(getCallback(cbId)!)}`;
};

const generateGasEffects: TaskPromptHandler = (task, ctx, { knownAssetDomains, touchesBinaryAssets }) => {
  const gt = task as GenerateGasEffectsTask;
  const header = buildProjectContextHeader(ctx, {
    knownAssetDomains,
    promptKind: 'ue-cpp',
    module: task.moduleId,
    includeBinaryTripwire: touchesBinaryAssets,
  });
  const moduleName = getModuleName(ctx.projectName);
  const body = buildGenerateAbilityBundlePrompt(gt.ref, gt.effects, gt.tagRules, gt.scalars, moduleName);
  // Close the loop: steps 11/14 of the contract already ask for files written,
  // the manifest entry and the seeded row count — this reports them back so the
  // UI can show confirmed/failed instead of "dispatched…" forever.
  const cbId = registerCallback({
    url: `${gt.appOrigin}/api/ability-spec/codegen`,
    method: 'POST',
    staticFields: { catalogId: gt.catalogId, entityId: gt.entityId },
    schemaHint:
      `  "filesWritten": ["Source/${moduleName}/AbilitySystem/Effects/Generated/GE_Gen_<...>.h", "..."],  // every file you created or merged\n` +
      `  "buildOk": true,          // did the ${moduleName} module build (judged from the newest Saved/Logs/${moduleName}*.log, NOT the exit code)\n` +
      '  "seedRan": true,          // did seed_generated_abilities.py run headless\n' +
      '  "dataTableRows": 0,       // the N from the log line "[seed_generated_abilities] Saved … N rows"\n' +
      '  "missingTags": [],        // tags referenced but NOT declared in ARPGGameplayTags.h\n' +
      '  "reason": ""              // REQUIRED if anything above is false/0 — say exactly what failed',
  });
  return `${header}\n\n## Task\n${body}\n\n${buildCallbackSection(getCallback(cbId)!)}`;
};

const runAITests: TaskPromptHandler = (task, ctx) => {
  const rt = task as RunAITestsTask;
  const reportDir = aiTestReportDir(ctx.projectPath, rt.runId);
  const base = buildRunTestsPrompt(rt.suite, ctx, { runId: rt.runId, reportDir });
  // App-controlled: the server grades exactly these scenarios from UE's report in
  // exactly this dir — static fields win the merge, so the model cannot redirect it.
  const cbId = registerCallback({
    url: `${rt.appOrigin}/api/ai-testing`,
    method: 'POST',
    staticFields: {
      action: 'record-run-results',
      runId: rt.runId,
      reportDir,
      scenarioIds: rt.suite.scenarios.map((s) => s.id),
    },
    schemaHint:
      '  "results": [\n' +
      '    { "scenarioId": <id from the scenario list>, "status": "passed|failed|error", "output": "<your read of the result - kept as a note>" }\n' +
      '  ]',
  });
  return `${base}\n\n${buildCallbackSection(getCallback(cbId)!)}`;
};

const detectStimuli: TaskPromptHandler = (task, ctx) => {
  const dt = task as DetectStimuliTask;
  const base = buildMockStimuliPrompt(dt.scenarioDescription, dt.targetClass, ctx);
  const cbId = registerCallback({
    url: `${dt.appOrigin}/api/ai-testing`,
    method: 'POST',
    staticFields: { action: 'apply-stimuli', scenarioId: dt.scenarioId },
    schemaHint:
      '  "stimuli": [ { "id": "<unique-id>", "type": "<stimulus type>", "label": "<label>", "description": "<what it does>", "params": {} } ],\n' +
      '  "expectedActions": [ { "id": "<unique-id>", "action": "<what the BT should do>", "btNode": "", "timeoutSeconds": 5 } ]',
  });
  return `${base}\n\n${buildCallbackSection(getCallback(cbId)!)}`;
};

/**
 * Registry of per-task-type prompt builders, keyed by {@link CLITaskType}.
 *
 * `quick-action` and `ask-claude` share the same builder (they fused into one
 * `case` in the original switch). Any type not present here falls back to the
 * `default` branch in {@link buildTaskPrompt} (returns `task.prompt`).
 */
export const taskPromptHandlers: Record<CLITaskType, TaskPromptHandler> = {
  'checklist': checklist,
  'quick-action': quickActionOrAskClaude,
  'ask-claude': quickActionOrAskClaude,
  'feature-fix': featureFix,
  'feature-review': featureReview,
  'module-scan': moduleScan,
  'wbp-starter': wbpStarter,
  'procgen-dungeon': procgenDungeon,
  'biome-scatter': biomeScatter,
  'level-sync': levelSync,
  'mixamo-import': mixamoImport,
  'character-setup': characterSetup,
  'audio-import': audioImport,
  'generate': generate,
  'evaluate-track': evaluateTrack,
  'draft-ability-spec': draftAbilitySpec,
  'generate-gas-effects': generateGasEffects,
  'run-ai-tests': runAITests,
  'detect-stimuli': detectStimuli,
  'material-configurator': materialConfigurator,
  'post-process': postProcess,
};
