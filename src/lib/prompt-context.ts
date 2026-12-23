/**
 * Shared project-context builder for all CLI prompts.
 *
 * Single source of truth for project metadata, engine paths, build commands,
 * CLI rules, and past build error memory. All prompt builders import from
 * here to avoid divergence.
 */

import type { SubModuleId } from '@/types/modules';
import type { ErrorCategory, ErrorContextEntry } from '@/types/error-memory';
import type { PromptKind } from '@/lib/knowledge/types';
import { formatGotchas } from '@/lib/knowledge/ue-gotchas';
import { formatBinaryContentTripwire } from '@/lib/knowledge/binary-content';
import { formatKnownAssets } from '@/lib/knowledge/ue-known-assets';
import { formatKnowledgeTips } from '@/lib/knowledge/knowledge-tips';
import { formatGenrePlaybook } from '@/lib/knowledge/genre-playbook';
import { getEngineFacts, DEFAULT_UE_VERSION, type EngineFacts } from '@/lib/engine-facts';

export interface ProjectContext {
  projectName: string;
  projectPath: string;
  ueVersion: string;
  /** Dynamically scanned project state (classes, plugins, deps). Optional — omit if no scan data. */
  dynamicContext?: DynamicProjectContext | null;
}

export type ProjectType = 'ue5' | 'nextjs' | 'generic';

/** Result of scanning the actual project files on disk. */
export interface DynamicProjectContext {
  scannedAt: string;
  projectType: ProjectType;
  // UE5 fields (populated when projectType === 'ue5')
  classes: { name: string; prefix: string; headerPath: string }[];
  plugins: { name: string; enabled: boolean }[];
  buildDependencies: { module: string; type: 'public' | 'private' }[];
  sourceFileCount: number;
  // Web-app fields (populated when projectType !== 'ue5')
  framework?: string;
  apiRoutes?: string[];
  databaseType?: string;
  // MCP fields (populated when .mcp.json detected in project root)
  hasMcp?: boolean;
  mcpServerNames?: string[];
  mcpInstructions?: string;
}

/**
 * Derive the UE module name from the project name.
 * In UE5, the default module shares the project name.
 */
export function getModuleName(projectName: string): string {
  return projectName || 'MyProject';
}

/**
 * Derive the API export macro from the module name.
 * UE convention: MODULE_API (e.g., Did → DID_API).
 */
export function getAPIMacro(moduleName: string): string {
  return `${moduleName.toUpperCase()}_API`;
}

/**
 * Derive the UE engine install path from the UE version string (e.g., "5.5.4" → "UE_5.5").
 * Supports both installed builds (Epic Games Launcher) and source builds.
 */
export function getEnginePath(ueVersion: string): string {
  const parts = ueVersion.split('.');
  const majorMinor = parts.length >= 2 ? `${parts[0]}.${parts[1]}` : ueVersion;
  return `C:\\Program Files\\Epic Games\\UE_${majorMinor}`;
}

/**
 * Returns the minimum required MSVC toolchain version for a given UE version.
 *
 * A thin projection over the version-keyed {@link getEngineFacts} — the engine
 * facts module is the single source of truth, including the explicit 5.8 branch
 * (`14.44`, the lowest family that is both above 5.8's banned 14.39–14.43 range
 * and in its `PreferredVisualCppVersions`). 5.7 → 14.44; 5.4–5.6 → 14.38;
 * 5.0–5.3 → 14.34.
 *
 * Throws on an out-of-range or unparseable version rather than silently
 * bucketing it into the oldest toolchain — a 6.0 input has no known mapping and
 * must fail loudly, not masquerade as 14.34.
 */
export function getRequiredMSVCVersion(ueVersion: string): string {
  return getEngineFacts(ueVersion).msvc;
}

/**
 * Build the full build command for UnrealBuildTool.
 */
export function getBuildCommand(enginePath: string, moduleName: string, projectPath: string): string {
  const ubt = `"${enginePath}\\Engine\\Binaries\\DotNET\\UnrealBuildTool\\UnrealBuildTool.exe"`;
  const proj = `"-Project=${projectPath}\\${moduleName}.uproject"`;
  return `${ubt} ${moduleName}Editor Win64 Development ${proj} -WaitMutex`;
}

/**
 * Formats the dynamically scanned project state into a compact prompt section.
 * Groups classes by prefix (A=Actors, U=Objects, F=Structs, E=Enums).
 */
function formatDynamicContext(dc: DynamicProjectContext, moduleName: string): string {
  const lines: string[] = [];
  lines.push(`\n\n## Existing Project State (scanned from disk)`);
  lines.push(`- Source files: ${dc.sourceFileCount} (.h/.cpp)`);

  // Group classes by UE prefix
  if (dc.classes.length > 0) {
    const actors = dc.classes.filter((c) => c.prefix === 'A');
    const objects = dc.classes.filter((c) => c.prefix === 'U');
    const structs = dc.classes.filter((c) => c.prefix === 'F');
    const enums = dc.classes.filter((c) => c.prefix === 'E');
    const other = dc.classes.filter((c) => !c.prefix);

    lines.push(`- Total classes/types: ${dc.classes.length}`);
    if (actors.length > 0) {
      lines.push(`- Actors (A*): ${actors.map((c) => c.name).join(', ')}`);
    }
    if (objects.length > 0) {
      lines.push(`- UObjects (U*): ${objects.map((c) => c.name).join(', ')}`);
    }
    if (structs.length > 0) {
      lines.push(`- Structs (F*): ${structs.map((c) => c.name).join(', ')}`);
    }
    if (enums.length > 0) {
      lines.push(`- Enums (E*): ${enums.map((c) => c.name).join(', ')}`);
    }
    if (other.length > 0) {
      lines.push(`- Other types: ${other.map((c) => c.name).join(', ')}`);
    }
  } else {
    lines.push(`- No UCLASS/USTRUCT/UENUM types found yet in Source/${moduleName}/`);
  }

  // Build.cs dependencies
  if (dc.buildDependencies.length > 0) {
    const pub = dc.buildDependencies.filter((d) => d.type === 'public').map((d) => d.module);
    const priv = dc.buildDependencies.filter((d) => d.type === 'private').map((d) => d.module);
    if (pub.length > 0) lines.push(`- Build.cs public deps: ${pub.join(', ')}`);
    if (priv.length > 0) lines.push(`- Build.cs private deps: ${priv.join(', ')}`);
  }

  // Plugins
  if (dc.plugins.length > 0) {
    const enabled = dc.plugins.filter((p) => p.enabled).map((p) => p.name);
    if (enabled.length > 0) lines.push(`- Enabled plugins: ${enabled.join(', ')}`);
  }

  // Instructions for Claude
  lines.push('');
  lines.push('IMPORTANT: The classes listed above already exist. Do NOT recreate them. Instead, extend or use them. If you need a new class, check this list first to avoid duplicates.');

  return lines.join('\n');
}

// ── Module-specific domain context ──────────────────────────────────────────
// Merges the 19 prompt constants from core-engine, content, and game-systems
// into a single lookup keyed by moduleId (including genre sub-modules).
//
// Engine-version claims are NOT literals here — every one of them is read from
// the version-keyed `engine-facts` module and selected by the PROJECT's actual
// UE version, so a project upgrade upgrades the framing (see `engine-facts.ts`).

function buildDomainContext(f: EngineFacts): Record<string, string> {
  return {
    // Content modules (6) — from CONTENT_PROMPTS
    'models': 'You are helping with 3D model import pipelines, procedural mesh generation, and data table setup in UE5.',
    'animations': 'You are helping create animation systems including AnimBP, locomotion states, montages, and notifies in UE5.',
    'materials': `You are helping create material systems including dynamic materials, post-process effects, and shaders in UE5. On UE ${f.version}: ${f.substrate}`,
    'level-design': `You are helping with level design systems including living design documents, room/encounter flow, spawn systems, difficulty arcs, and bidirectional design-to-code synchronization in UE5. On UE ${f.version}: ${f.pcg} ${f.megaLights}`,
    'ui-hud': 'You are helping create UI/HUD systems using UMG in UE5 C++ including menus, HUD elements, and inventory UI.',
    'audio': 'You are helping create spatial audio systems including audio volumes with reverb/attenuation/occlusion, sound emitter placement, Sound Cue randomization, sound pooling managers, and natural-language soundscape-to-code generation in UE5.',

    // Game Systems modules (7) — from GAME_SYSTEMS_PROMPTS
    'ai-behavior': `You are helping create AI/NPC behavior systems including behavior trees, ${f.stateTree}, EQS, perception, combat AI, and scenario-based unit testing using UE5 Automation Framework with mock stimuli in UE5.`,
    'physics': 'You are helping set up physics and collision systems including profiles, materials, projectiles, and destruction in UE5.',
    'multiplayer': `You are helping implement multiplayer systems including replication, RPCs, and session management in UE5. On UE ${f.version}: ${f.iris} Note: this is one of the most challenging areas.`,
    'save-load': 'You are helping create save/load systems using USaveGame with auto-save and slot management in UE5.',
    'input-handling': 'You are helping set up input handling with Enhanced Input System including rebinding and gamepad support in UE5.',
    'dialogue-quests': 'You are helping create dialogue and quest systems with data-driven content and quest tracking in UE5.',
    'packaging': 'You are helping with build configuration, automation, and versioning for shipping UE5 games.',

    // Core Engine — aRPG genre sub-modules (12)
    // Mapped to the most relevant CORE_ENGINE_PROMPTS + cross-domain context
    'arpg-character': 'You are helping create UE5 C++ gameplay classes (GameMode, Character, Controller, GameInstance, etc.) for an action RPG. Focus on ACharacter subclasses, movement components, camera setup, and Enhanced Input integration.',
    'arpg-animation': 'You are helping create animation systems including AnimBP, locomotion states, montages, and notifies in UE5 for an action RPG. Focus on combat animation state machines, hit-react montages, and blend spaces.',
    'arpg-gas': 'You are helping integrate UE5 APIs including Gameplay Ability System, Enhanced Input, Navigation System, and other engine subsystems. Focus on GAS: AbilitySystemComponent, AttributeSets, GameplayEffects, GameplayTags, and ability activation.',
    'arpg-combat': 'You are helping implement game logic systems including state machines, scoring, and win/lose conditions in UE5 C++ for an action RPG. Focus on melee attack combos, hit detection, damage calculation, and combat state management.',
    'arpg-enemy-ai': 'You are helping create AI/NPC behavior systems including behavior trees, EQS, perception, combat AI, and scenario-based unit testing using UE5 Automation Framework with mock stimuli in UE5. Focus on enemy AI controllers, aggro, patrol, and attack patterns.',
    'arpg-inventory': 'You are helping implement game logic systems including state machines, scoring, and win/lose conditions in UE5 C++ for an action RPG. Focus on inventory data structures, item data assets, equipment slots, and stack management.',
    'arpg-loot': 'You are helping implement game logic systems including state machines, scoring, and win/lose conditions in UE5 C++ for an action RPG. Focus on loot tables, weighted random drops, rarity tiers, and world item spawning.',
    'arpg-ui': 'You are helping create UI/HUD systems using UMG in UE5 C++ including menus, HUD elements, and inventory UI for an action RPG. Focus on health/mana bars, ability hotbar, inventory grid, and floating damage numbers.',
    'arpg-progression': 'You are helping implement game logic systems including state machines, scoring, and win/lose conditions in UE5 C++ for an action RPG. Focus on XP gain, level-up systems, skill point allocation, and ability unlock trees.',
    'arpg-world': 'You are helping with level design systems including living design documents, room/encounter flow, spawn systems, difficulty arcs, and bidirectional design-to-code synchronization in UE5 for an action RPG. Focus on zone layouts, enemy placement, boss arenas, and level streaming.',
    'arpg-save': 'You are helping create save/load systems using USaveGame with auto-save and slot management in UE5 for an action RPG. Focus on serializing character progression, inventory state, world state, and quest progress.',
    'arpg-polish': 'You are helping set up debugging tools including custom log categories, debug draw helpers, and console commands for UE5. Also helping optimize UE5 game performance including object pooling, tick optimization, and async loading.',
  };
}

/** One resolved DOMAIN_CONTEXT map per engine version (the map is pure in `facts`). */
const _domainContextByVersion = new Map<string, Record<string, string>>();

/**
 * Get the domain-specific context string for a module, or undefined if none exists.
 *
 * `ueVersion` selects the engine framing (see `engine-facts.ts`). Callers on the
 * prompt path pass `ctx.ueVersion` so the module's role description states the
 * truth for the project's ACTUAL engine; callers with no project in hand fall
 * back to {@link DEFAULT_UE_VERSION}.
 */
export function getModuleDomainContext(
  moduleId: SubModuleId,
  ueVersion: string = DEFAULT_UE_VERSION,
): string | undefined {
  const facts = getEngineFacts(ueVersion);
  let map = _domainContextByVersion.get(facts.version);
  if (!map) {
    map = buildDomainContext(facts);
    _domainContextByVersion.set(facts.version, map);
  }
  return map[moduleId];
}

// ── Error memory formatting ─────────────────────────────────────────────────

/** Plain-English labels for error_memory `category` values — also used by the
 *  Error Memory dashboard so prompt + UI share one humanized vocabulary. */
export const CATEGORY_LABELS: Record<ErrorCategory, string> = {
  'missing-include': 'Missing #include',
  'unresolved-external': 'Linker / unresolved external',
  'gc-issue': 'Garbage Collection',
  'type-mismatch': 'Type mismatch',
  'missing-module-dep': 'Missing Build.cs dependency',
  'uclass-macro': 'UCLASS macro',
  'forward-declaration': 'Incomplete type / forward decl',
  'linker-duplicate': 'Duplicate symbol',
  'syntax': 'Syntax error',
  'access-specifier': 'Access specifier',
  'generated-header': '.generated.h issue',
  'other': 'Build error',
};

/**
 * Formats past build errors into a compact prompt section.
 * Only included when there are relevant errors to warn about.
 */
function formatErrorMemory(errors: ErrorContextEntry[]): string {
  if (errors.length === 0) return '';

  const lines: string[] = [];
  lines.push('\n\n## Past Build Errors (avoid repeating these)');
  lines.push('The following errors have occurred previously in this project. Proactively avoid them:');

  for (const err of errors) {
    const label = CATEGORY_LABELS[err.category] || err.category;
    const codeStr = err.errorCode ? ` [${err.errorCode}]` : '';
    lines.push(`- **${label}**${codeStr}: ${err.fixDescription} (${err.occurrences} past occurrence${err.occurrences !== 1 ? 's' : ''})`);
  }

  return lines.join('\n');
}

/**
 * Options for the shared project context header.
 */
interface ContextHeaderOptions {
  /** Include the build command section (default: true) */
  includeBuildCommand?: boolean;
  /** Include the full rules block (default: true) */
  includeRules?: boolean;
  /** Extra rules to append after the standard ones */
  extraRules?: string[];
  /** Past build errors relevant to this task — injected as warnings */
  errorMemory?: ErrorContextEntry[];
  /** The kind of prompt — drives which UE pitfalls + tripwire are injected (default: 'ue-cpp' in the UE branch) */
  promptKind?: PromptKind;
  /** Module id, so the UE pitfalls block is scoped to this module's domains (see formatGotchas). Omitted → conservative superset. */
  module?: string;
  /**
   * Whether to emit the Binary Content Wall tripwire. It is only relevant when
   * the task can author or depend on editor-only graph/asset content
   * (WBP/ABP/.umap/BehaviorTree/MaterialFunction/SkeletalMesh). Defaults to true
   * for any UE kind (recipes/ability-forge author such assets); task handlers
   * pass an explicit value from the task-type rule (see BINARY_ASSET_TASK_TYPES).
   */
  includeBinaryTripwire?: boolean;
  /** Known-asset domains to inject (e.g. ['character','animation']). Empty/omitted → nothing injected. */
  knownAssetDomains?: string[];
  /** Genre playbook id (e.g. 'browser-arpg', see docs/knowledge/genres) whose rules ride along. Omitted/unknown → nothing injected. */
  genre?: string;
}

/**
 * Builds a context header for web-app projects (Next.js, generic).
 * Replaces UE5 metadata with framework, database, and API route information.
 */
function buildWebAppContextHeader(
  ctx: ProjectContext,
  opts: ContextHeaderOptions = {},
): string {
  const dc = ctx.dynamicContext!;
  const { includeRules = true, extraRules = [] } = opts;

  const typeLine = dc.framework
    ? `${dc.framework} Web Application`
    : dc.projectType === 'nextjs' ? 'Next.js Web Application' : 'Web Application';

  let header = `## Project Context
- Project: "${ctx.projectName}" at ${ctx.projectPath}
- Type: ${typeLine}`;

  if (dc.databaseType) {
    header += `\n- Database: ${dc.databaseType}`;
  }

  // MCP tools take priority over raw API endpoints
  if (dc.hasMcp && dc.mcpInstructions) {
    header += `\n\n${dc.mcpInstructions}`;
  } else if (dc.apiRoutes && dc.apiRoutes.length > 0) {
    header += '\n\n## Available API Endpoints\nThe project exposes these REST API routes for data access:';
    const routes = dc.apiRoutes;
    for (let i = 0; i < routes.length; i += 4) {
      const chunk = routes.slice(i, i + 4);
      header += `\n- ${chunk.join(', ')}`;
    }
  }

  if (includeRules) {
    const rules: string[] = [];
    if (dc.hasMcp) {
      rules.push('CRITICAL: Do NOT use Read, Edit, Write, Bash, or Glob tools.');
      rules.push('NEVER read source code, mock data, API routes, or config files.');
      rules.push('NEVER investigate "how things work" — everything you need is in the MCP tools.');
      rules.push('ONLY use MCP tools for reading and writing project data.');
      rules.push('If a tool call fails, report the error to the user — do NOT debug the system.');
      rules.push('The project_id is pre-configured in the MCP server — you do NOT need to pass it to most tools (it auto-fills).');
    } else if (dc.apiRoutes && dc.apiRoutes.length > 0) {
      rules.push('Access project data through the API endpoints listed above, NOT by searching the codebase for data files.');
      rules.push('The database contains the actual content data. Mock data files (if any) are for development seeding — do not treat them as the source of truth.');
      rules.push('Your CWD is the project root. You may explore the project structure if needed.');
    } else {
      rules.push('Your CWD is the project root. You may explore the project structure if needed.');
    }
    rules.push(...extraRules);
    header += '\n\n## Rules\n' + rules.map((r) => `- ${r}`).join('\n');
  }

  // Browser/web games are 'nextjs'/'generic' projects: they take the genre playbook too.
  const genreRules = formatGenrePlaybook(opts.genre);
  if (genreRules) header += `\n\n${genreRules}`;

  return header;
}

/**
 * Builds the shared project context header used by all prompt types.
 *
 * This is the single source of truth for project metadata formatting.
 * All prompt builder functions should call this instead of formatting their own.
 *
 * Branches based on `ctx.dynamicContext.projectType`:
 * - 'ue5' or missing → UE5 C++ context (default, backward-compatible)
 * - 'nextjs' / 'generic' → web-app context with API routes
 */
export function buildProjectContextHeader(
  ctx: ProjectContext,
  opts: ContextHeaderOptions = {},
): string {
  // Branch: non-UE5 projects get a web-app-specific header
  if (ctx.dynamicContext?.projectType && ctx.dynamicContext.projectType !== 'ue5') {
    return buildWebAppContextHeader(ctx, opts);
  }

  const {
    includeBuildCommand = true,
    includeRules = true,
    extraRules = [],
    errorMemory = [],
    promptKind = 'ue-cpp',
  } = opts;

  const moduleName = getModuleName(ctx.projectName);
  const apiMacro = getAPIMacro(moduleName);
  const enginePath = getEnginePath(ctx.ueVersion);
  const buildCmd = getBuildCommand(enginePath, moduleName, ctx.projectPath);

  const msvcVersion = getRequiredMSVCVersion(ctx.ueVersion);

  let header = `## Project Context
- Project: "${moduleName}" at ${ctx.projectPath}
- UE Version: ${ctx.ueVersion}
- Module: ${moduleName} | API export macro: ${apiMacro}
- Source root: Source/${moduleName}/
- Engine: ${enginePath}
- Required MSVC toolchain: ${msvcVersion}+`;

  // Append dynamically scanned project state if available
  if (ctx.dynamicContext) {
    header += formatDynamicContext(ctx.dynamicContext, moduleName);
  }

  // Append past build error warnings if available
  if (errorMemory.length > 0) {
    header += formatErrorMemory(errorMemory);
  }

  if (includeBuildCommand) {
    header += `\n\n## Build Command\n${buildCmd}`;
  }

  if (includeRules) {
    const rules = [
      'Do NOT use TodoWrite or Task/Explore tools — all context is provided above.',
      'Do NOT explore the project structure. Your CWD is the project root.',
      `Source files live under Source/${moduleName}/.`,
      `Include paths: same-directory → \`#include "FileName.h"\`, cross-directory → \`#include "SubDir/FileName.h"\` (relative to Source/${moduleName}/).`,
      'UBA error code 9666 is normal — those actions retry without UBA and succeed.',
      ...(includeBuildCommand
        ? [
            'ALWAYS verify the build compiles after creating or modifying C++ files using the build command above.',
            'Quote ALL paths containing spaces in shell commands.',
            'If the build fails, read the error, fix the code, and rebuild — do not give up.',
          ]
        : []),
      ...extraRules,
    ];

    header += '\n\n## Rules\n' + rules.map((r) => `- ${r}`).join('\n');
  }

  const gotchas = formatGotchas(promptKind, opts.module);
  if (gotchas) header += `\n\n${gotchas}`;

  // The binary tripwire only belongs on prompts whose task can touch editor-only
  // asset content; default on for any UE kind, but task handlers gate it by type.
  const includeBinaryTripwire = opts.includeBinaryTripwire ?? true;
  if (includeBinaryTripwire) {
    const tripwire = formatBinaryContentTripwire(promptKind);
    if (tripwire) header += `\n\n${tripwire}`;
  }

  const knownAssets = formatKnownAssets(opts.knownAssetDomains ?? [], getModuleName(ctx.projectName));
  if (knownAssets) header += `\n\n${knownAssets}`;

  // Recover the module's authored KnowledgeTips (best-practice + feasibility) into
  // the prompt — display-only until now, they reach a task only when a module is
  // in context (scoped by promptKind, empty for `web`).
  const tips = formatKnowledgeTips(opts.module, promptKind);
  if (tips) header += `\n\n${tips}`;

  // Genre playbook rules (mined from fresh GitHub game repos) — only when the caller names a genre.
  const genreRules = formatGenrePlaybook(opts.genre);
  if (genreRules) header += `\n\n${genreRules}`;

  return header;
}

