# UE5 knowledge: index

Poof is retiring its legacy module shell (`src/components/modules/**`, `src/components/layout/**`) together with the libs and prompt
builders that only that shell uses. Some of that code holds game-development know-how that exists nowhere else. This folder keeps
it as prose, with numbers, so the code can be deleted without losing it.

- **Engine-neutral rules** found during the harvest were also proposed to the ai-registry as leads. The registry's `/intake`
  decides which ones survive there. They stay here too, because a lead is not yet a standard.
- **Every entry cites its source** as `path:line` at commit **`4c2bf1b4f`**, so `git show 4c2bf1b4f:<path>` recovers the original
  code after deletion. Some cited files were moving within the tree while this folder was written, and the commit-pinned path
  still resolves.

Tags used on every area page: **[UE]** for UE5-specific facts, **[N]** for engine-neutral facts.

## Live sources: read the file, not a copy

These files stay live (the harness, pof-mcp, deep-eval and prompt builders use them), so they are indexed here by pointer only. A
copy would drift.

| File | What is there |
|---|---|
| `src/lib/knowledge/ue-gotchas.ts` | 57 UE pitfalls with symptom, cause and fix. `MODULE_GOTCHA_DOMAINS` scopes them per module, and `formatGotchas(kind, module)` injects them into prompts as `## Known UE Pitfalls`. |
| `src/lib/module-registry.ts` | Every sub-module's checklist. Each item's `prompt` is a full UE5 task brief. Also holds quick actions and the authored `knowledgeTips` (37 modules carry them), which `buildProjectContextHeader` injects. Physics, save/load, input and multiplayer know-how lives here, not in their views. |
| `src/lib/feature-definitions.ts` | `MODULE_PREREQUISITES` (the module curriculum order), the per-module feature dependency graph (cross-module edges written `moduleId::feature`), `CHECKLIST_FEATURE_MAP` and `MODULE_WIRING_ASSETS` (the binary assets a module needs wired in UE). |
| `src/lib/evaluator/module-eval-prompts.ts` | 15 `MODULE_CONTEXTS` (what a reviewer must check per module) and the 4 review passes ground-truth → structure → quality → performance, plus `combat-trace` for `arpg-combat`. |
| `src/lib/knowledge/ue-known-assets.ts` | Real UE asset paths per domain and the enemy contrast materials, injected as `## Known Project Assets`. |
| `src/lib/genre-evolution-engine.ts` | The 8 ARPG sub-genres: identity, trigger patterns and their extra checklist items (poise, bonfires, style rank, affixes, sockets, cover, companions, tactical pause, POIs, mounts, meta-progression, room graphs, crafting, gathering), each with concrete numbers. |
| `src/lib/prompts/animation-checklist.ts` | The live animation checklist prompt builder. |
| `src/lib/packaging/**` | UAT command generation, preflight, size verdicts and the nightly scheduler. pof-mcp's packaging tools call it. |
| `src/lib/blueprint-cpp-codegen*`, `src/lib/blueprint-transpiler/`, `src/lib/replication-scaffolder.ts` | The Blueprint → C++ node mapping and replication emission, served through `/api/blueprint-transpiler`. |

## Area pages (harvested from code that is being deleted)

| Page | Covers | Entries | UE-specific / neutral |
|---|---|---|---|
| [audio.md](audio.md) | Event-system architecture, voice budget and stealing, reverb/occlusion/attenuation tables, emitters, MetaSound layers, room → audio derivation | 42 | 18 / 23 (+1 untagged defect note) |
| [materials.md](materials.md) | 8 effect patterns, generated C++ shape, shading model per surface, PBR defaults, cost and master/instance workflow, style-transfer contract | 30 (22 rules + 8 pattern rows) | 20 / 10 |
| [ui-hud.md](ui-hud.md) | Menu-flow architecture and lint, HUD theme apply and defaults, health-bar FSM and pulse, damage numbers, inventory UMG set | 32 | 17 / 15 |
| [level-design.md](level-design.md) | Pacing lint, gate/key solvability, streaming residency, procgen algorithms and parameters, UE hand-off | 35 | 3 / 32 |
| [ai-behavior.md](ai-behavior.md) | Custom EQS generators and tests with defaults, cost ordering, reference pipelines, cover and flank scoring, squad director, AI test freshness | 22 (15 rules + 7 part rows) | 12 / 10 |
| [animation.md](animation.md) | Headless anim-asset commandlet, Mixamo import and retarget, AnimInstance and montage runtime, notifies, state priorities, combo numbers | 23 | 16 / 7 |
| [packaging-build.md](packaging-build.md) | Cook-flag mapping and three UAT pitfalls, cook-log handling, preflight, smoke test, nightly chain, size budgets | 17 | 7 / 10 |
| [localization.md](localization.md) | QA severities and ship gate, pseudo-locale expansion bands, per-surface character budgets, UE source hazards, loc-key rule | 16 | 5 / 11 |
| [profiling.md](profiling.md) | Tick/thread/draw-call/memory/GC thresholds, overall score, bottleneck rule, A/A perf gate | 13 | 3 / 10 |
| [game-systems.md](game-systems.md) | Multiplayer replication scaffolding, quest taxonomy, Blueprint transpile fidelity rules; physics, save and input carried nothing extra | 12 | 7 / 5 |
| [items-and-loot.md](items-and-loot.md) | Item-DNA roller: rarity → affix count, effective weight, mutation, coherence and god roll, evolution, breeding | 8 | 0 / 8 |
| [tooling-heuristics.md](tooling-heuristics.md) | Planner effort and impact scoring, combined health, insight rules, scan score (Poof tooling, not UE) | 12 | 0 / 12 |

How the counts were taken (2026-12-19): with grep, counting the numbered entries that start with a bold lead (`^N. **`) and the
tagged table rows. The UE/neutral split counts the **[UE]** and **[N]** tags on those entries. `items-and-loot.md` and
`tooling-heuristics.md` carry no tags because every entry on them is engine-neutral.

The genre genome templates and archetypes are on their own page: [../genre-templates/README.md](../genre-templates/README.md).

## Intentionally dropped, and why

- **Codegen scaffolding.** "Create these .h/.cpp files", `GENERATE_ALL_DIRECTLY`, required-files lists. These describe how a
  prompt asked for output, not how UE works. The class shapes that carry a design decision (the audio manager/router split, the
  menu navigation stack, the squad director) were kept.
- **JSON output schemas and `@@CALLBACK` plumbing.** This is task transport, and the live `cli-task` system owns it.
- **UI copy, layout, colours and interaction code.** The React views themselves.
- **Store, DB, fetch and polling glue** in the libs.
- **`src/lib/prompts/prompt-knowledge-summary.ts`.** It only inspects a composed prompt for section headers and holds no domain
  knowledge.
- **Preview-only constants** that have no effect in game, such as slider caps that exist only to fit a drawing, or squad-preview
  rotation steps.
- **Values already in a live source above.** For example, the `genre-evolution-engine` checklist prompts and the module-registry
  checklists. They are indexed by pointer, never copied.

## Known defects found while harvesting

These are bugs in the code being deleted. They are recorded so nobody reuses the pattern:

- **Audio crossfade clamp.** `FAmbientLayerConfig.CrossfadeDuration` has `ClampMax = 1.0` but a default of 1.5
  (`src/lib/audio-codegen.ts:758-759`).
- **Audio reverb early delay.** `UReverbEffect.EarlyDelay` is never applied (`audio-codegen.ts:532-538`).
- **Audio zone crossfade.** The `EnterZone` crossfade is a TODO (`audio-codegen.ts:954`).
- **Blend-space speeds.** The two animation steps give different Idle/Walk/Run speeds: 0/200/600 vs 0/150/375
  (`src/components/modules/content/animations/AnimationChecklist/constants.ts:100,136`).
