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

## Task briefs and code that left with the engine side

Poof stopped driving Unreal on 2026-12-23 ([floor-first-scope.md](../../architecture/floor-first-scope.md)). What was hard-won is on
[pitfalls.md](pitfalls.md) and [review-checks.md](review-checks.md); these files hold the rest, in git only. Read one with
`git show before-floor-first:<path>`.

| File | What is there |
|---|---|
| `src/lib/module-registry.ts` | Every sub-module's checklist. Each item's `prompt` is a full UE5 task brief; physics, save/load, input and multiplayer know-how lives here. |
| `src/lib/feature-definitions.ts` | The per-module feature dependency graph (cross-module edges written `moduleId::feature`) and the curriculum order. |
| `src/lib/genre-evolution-engine.ts` | The 8 ARPG sub-genres: identity, trigger patterns and their extra checklist items (poise, bonfires, style rank, affixes, sockets, cover, companions, tactical pause, POIs, mounts, meta-progression, room graphs, crafting, gathering), each with concrete numbers. |
| `src/lib/prompts/animation-checklist.ts` | The animation task briefs. |
| `src/lib/packaging/**` | UAT command generation, preflight, size verdicts and the nightly scheduler. |
| `src/lib/blueprint-cpp-codegen*`, `src/lib/blueprint-transpiler/`, `src/lib/replication-scaffolder.ts` | The Blueprint to C++ node mapping and replication emission. |
| `src/lib/catalog/canon/canon-seed.ts` | The art, game and project rules of the PoF ARPG sample. |

## Working with the engine

| Page | Covers |
|---|---|
| [headless-and-tests.md](headless-and-tests.md) | Launching the editor without hands, automation tests in one boot, the five levels of proof, several sessions on one project |
| [editor-mcp.md](editor-mcp.md) | Epic's MCP server in 5.8: connect, call, what it covers, the gaps `ue/PoFToolset` fills |
| [video-to-animation.md](video-to-animation.md) | Prompt to video to motion on Manny, with the five fixes that made it run |

## Area pages (harvested from code that is being deleted)

| Page | Covers | Entries | UE-specific / neutral |
|---|---|---|---|
| [pitfalls.md](pitfalls.md) | Traps found by running into them, most of them silent; what cannot be authored from code | 57 | 57 / 0 |
| [review-checks.md](review-checks.md) | Structure, quality and performance checks for 16 game systems; assets made in the editor; assets that ship with the engine | 16 systems | 16 / 0 |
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
