# cRPG / Fallout style - field playbook
> Mined 2026-12-17 from 10 repos created since 2026-12-03. Evidence = owner/repo:path. Snapshot of a two-week window, not a canon.

**Headline caveat:** this window contains almost no original cRPG game code. Nine of ten repos are ports, recompilations, mod
managers, launchers or "Fallout-themed" utilities; only one (chillfool/testLCC) is a from-scratch cRPG prototype. Findings about
cRPG design therefore come mostly from (a) that one prototype, (b) a heavily UX-extended Fallout 2 engine fork, and (c) a
Fallout-skinned progression/economy app. Treat the playbook as thin and partly indirect.

## Sample
| repo | stack | verdict | what it is |
|---|---|---|---|
| chillfool/testLCC | UE 5.8 C++ + Blueprints | partial | isometric cRPG prototype: click-move, NPC dialogue, quest checkpoints, inventory, equipment slots, 3D preview |
| haha2345/fallout2-handheld | C++20 engine fork (fallout2-ce), SDL2/Android, Python tools | solid (as engine port) | Fallout 2 Android handheld port: gamepad UI, quest tracker, VATS/combat aids, autosave ring, 20+ C++ tests |
| frank13Gamer/Pip-link-g2 | TypeScript/Vite, Android Kotlin helper | solid (as app) | Fallout-themed task manager: tasks become quests, XP/caps/perks/SPECIAL/HP/RAD on smart glasses |
| equilerex/jookoi-fallout2-modder | Python/JS tooling, docs | partial | AI-agent skill + dependency-graph viewer + findings ledger for Fallout 2 script modding |
| ttom795/Fallout_Android | C, Vulkan, static recompilation | partial | unofficial Android port of FO3/FNV (needs user's game files) |
| YottaImoto/F3NX | C++, ReXGlue recompiler, deko3d | partial | Fallout 3 Xbox 360 recompiled for Switch (needs user's game files) |
| kal558/newvegas-smart-pro | Python build scripts, PortMaster | partial | FNV on Linux handhelds via clean-room engine + converter pipeline |
| kal558/fallout3-smart-pro | Python build scripts | partial | same pipeline for FO3 (near-identical tree) |
| FunkyPlay/FunkyLauncher | C#/.NET | partial | modlist installer/launcher (Fallout 4, Cyberpunk, Starfield) |
| pondcocoonclass/fallout-4-manager | HTML/CSS landing page | hollow | marketing page for a mod manager; README-heavy, little code evidence |
| YannyOh/radio-off-line-download | binary installer only | hollow / unverifiable | README + prebuilt `RadioOffLine-Setup.exe`; no source |

Counts: 10 read in some depth (RADIO OFF LINE only by README); solid 2, partial 7, hollow 2 (one overlaps "unverifiable").

## Design patterns that recur
- **Quest = named checkpoints with a completion flag, advanced by items or dialogue.** testLCC models a quest as an asset with an initial checkpoint, a map of checkpoints, each listing required items, a next checkpoint and a completion flag; progress stores only the current checkpoint plus items submitted so far. Why it works: quest state is a tiny, saveable, validatable graph. (chillfool/testLCC:Source/testLCC/CRPGQuestProgressComponent.cpp, CRPGQuestProgressComponent.h)
- **Tasks-as-quests with main/side tiers.** Pip-link maps real to-dos onto Fallout framing: main quest pays 25 XP / 25 caps, side 10/10, focus session 15 caps, daily objective 5; prices expressed in "how many quests does a Stimpak cost" (50 caps = 2 main quests). Why: reward tiers anchored to effort make the economy legible. (frank13Gamer/Pip-link-g2:docs/economy.md, src/progression.ts)
- **Perks gated by level AND an attribute threshold, with PAUSED state instead of loss.** Ten perks, each with a required level and optional [SPECIAL index, min] requirement; a perk whose attribute later drops becomes PAUSED rather than removed. Why: reversible gating avoids punishing state bugs. (frank13Gamer/Pip-link-g2:src/progression.ts)
- **Level = 1 + floor(xp/100), unlock points = level-1-perks owned.** A flat linear curve is trivially testable and explainable. (frank13Gamer/Pip-link-g2:src/progression.ts)
- **Interaction-by-proximity: click NPC -> path to them -> dialogue on arrival.** The move component emits a finished-with-result event and the interact step listens to it. (chillfool/testLCC:Source/testLCC/ClickMoveComponent.cpp)
- **Authentic-feeling cRPG UI is mostly about information access:** four-state quest log (active/done/all/by region) with up to 3 pinned quests, dialogue history review, four-pane barter with auto-balance of caps, lock/junk markers on inventory, equipment presets (combat/social/tech), VATS-style body-part targeting. (haha2345/fallout2-handheld:README.md, CHANGELOG.md)
- **Combat preview before commit:** approach-and-attack dashed path with AP cost shown, undo of a pure-move for full AP refund, friendly-fire warning, cover see-through silhouettes. Turn-based clarity features. (haha2345/fallout2-handheld:README.md; tests/combat_tactics_logic_test.cc)
- **Consumable buffs/injury with timers and "no-cheat" boundaries.** Pip-link: Buffout/Mentats +2 stats for 30 min, overlapping buffs to one stat count once; RAD>=60 lowers max HP by 25 and restores without healing; hazards opt-in (20% chance, -5 HP, +5 RAD). (frank13Gamer/Pip-link-g2:docs/economy.md)

## Software architecture patterns
- **Content as data assets, logic in small C++ classes.** testLCC splits definitions (item, equipment, quest, appearance as DataAssets; dialogue as a DataTable) from runtime state (inventory object, quest progress component, game-instance subsystem owning backpack + equipment slots). (chillfool/testLCC:Source/testLCC/CRPGItemDefinition.h, CRPGEquipmentDefinition.h, Content/CRPG/Dialogue/DT_InformantConversation.uasset)
- **Transactional inventory mutation.** Move/equip builds the next item list and slot map then commits atomically (`CommitItemState`), uses stable per-stack GUIDs, typed add-result enum (Added/AlreadyOwned/QuantityOverflow...), re-entrancy guards and deferred notifications. Why: drag-drop between grid and slots is the classic duplication-bug source. (chillfool/testLCC:Source/testLCC/CRPGPlayerStateSubsystem.h, CRPGInventory.h)
- **Presentation separated from rules via a display-source interface** for equipment, so the 3D preview and the slot widgets share one read model. (chillfool/testLCC:Source/testLCC/CRPGEquipmentDisplaySource.h)
- **Pure-logic policy headers for engine behaviour that is hard to test in the engine** (autosave readiness: 16 boolean blockers such as in combat, pending script requests, modal open). Each has a unit test. (haha2345/fallout2-handheld:engine/src/autosave_ring_policy.h, engine/tests/autosave_ring_test.cc)
- **Sidecar metadata instead of touching the legacy save.** Quest-pin data goes into a separate ini so the original SAVE.DAT format stays untouched. (haha2345/fallout2-handheld:README.md)
- **Test-per-feature in the port:** quest tracker, save catalog, LAN save transfer, CJK font coverage, p0 regressions each have a test file. (haha2345/fallout2-handheld:engine/tests/)
- **Agent-facing repo guidance is common and effective in the better repos:** AGENTS.md with release workflow, secret hygiene, "never git add -A", generated-file rules (change the generator, not the output), a bug ledger for the agent's own tools. (haha2345/fallout2-handheld:AGENTS.md; equilerex/jookoi-fallout2-modder:AGENTS.md)
- **Local-day save with replayable credits.** Progress keeps cumulative totals plus a 7-day window and stores original payouts so undo never inflates refunds; node:test covers the reload/undo paths. (frank13Gamer/Pip-link-g2:src/progression.ts, tests/progression.mjs)
- **Findings ledger with provenance tags** (`tested` vs `source`, with date of in-game verification) separates verified engine facts from guesses. (equilerex/jookoi-fallout2-modder:findings/little-known-facts.md)

## Systems and numbers worth copying
- XP/level: level = 1 + floor(xp/100); 1 perk point per level above 1 (Pip-link progression.ts).
- Reward ladder: side 10 XP/10 caps, main 25/25, focus session 15 caps, daily objective 5; Stimpak 50 caps, Buffout/Mentats 100, repair kit 35, outfit 25, faction archive 25/50/75 (Pip-link economy.md). Price items in "quests of effort".
- Condition: 100 max HP; Stimpak +35 HP, RadAway -50 RAD; scouting -10 HP; ruins -20 HP +30 RAD; safe rest +25 HP free; RAD cap 100 (Pip-link economy.md).
- Perk unlock levels spread 2..10 with SPECIAL thresholds 5-7 for mid/late perks; effects are small flat bonuses (+3 to +7), not multipliers (Pip-link progression.ts).
- Autosave ring of 5 slots with explicit readiness blockers (autosave_ring_policy.h).
- Hold-and-flick radial wheels capped at <=8 sectors per page; 42 dp corner buttons / 36 dp mode bar on a 5.5" handheld; UI scale presets 85/100/115% (haha2345/fallout2-handheld:README.md).
- Quest rule from testLCC: a checkpoint advances only when ALL required items are submitted; the same item cannot be submitted twice; self-referencing or dangling next-checkpoint is rejected as invalid (CRPGQuestProgressComponent.cpp CanSubmitQuestItem).
- Real-engine scripting facts that bite generated content: `and`/`or` same precedence, missing event procedures fall through to `start`, `start` runs twice on first map load, objects created on unsaved maps vanish with their local vars (equilerex/jookoi-fallout2-modder:findings/little-known-facts.md).

## Pitfalls seen
- **Genre-matching by name, not by game.** 8 of 10 repos are Fallout-adjacent tooling, not a cRPG. A "Fallout-style" request in a repo search returns ports and mod managers; do not mistake them for design references. (see Sample)
- **No combat, skills, or stats in the one real prototype.** testLCC has movement, dialogue, quests, inventory and equipment preview only: no SPECIAL, skill checks, turn-based combat or AP system, i.e. the defining cRPG loop is absent. Equipment is purely visual/slot logic. (chillfool/testLCC:Source/testLCC file list)
- **Quest content is minimal:** one quest asset and one dialogue table; mechanics proven with a single "informant + item" path. (chillfool/testLCC:Content/CRPG/Quests, Dialogue)
- **Binary-heavy repos defeat review.** Pip-link ships a prebuilt .ehpk, a zip and an APK; RADIO OFF LINE ships only an installer; testLCC's logic lives partly in uasset Blueprints. Verdicts for these can't be confirmed from text. (frank13Gamer/Pip-link-g2/, YannyOh/radio-off-line-download/setup)
- **Marketing over substance:** the Fallout 4 manager is a landing page with feature tables and SEO files (TOPICS.txt, sitemap.xml) and little implementation evidence. (pondcocoonclass/fallout-4-manager:README.md, TOPICS.txt)
- **Dense feature lists are unverified.** The Fallout 2 handheld README claims dozens of UX features; only those with test files (quest tracker, autosave ring, save catalog) are backed. (haha2345/fallout2-handheld:README.md vs engine/tests)
- **Port repos depend on proprietary data** (user-supplied game copies); nothing is playable from the repo alone. (YottaImoto/F3NX:README.md, ttom795/Fallout_Android:README.md)
- **Copy-paste duplication:** the two kal558 ports are near-identical trees (49 files each). (kal558/fallout3-smart-pro, kal558/newvegas-smart-pro)
- **Legacy-format fragility:** scripts counted from 1 in some tables and 0 in others, silent wrong-neighbour on off-by-one; modding docs often wrong about engine behaviour. (equilerex/jookoi-fallout2-modder:findings/little-known-facts.md)

## What Poof should do for this genre
1. Define the cRPG minimum as: stats (SPECIAL-like) + skill checks in dialogue + turn/AP combat + quest log + inventory/equipment + save. Validate that each exists; an inventory-and-dialogue prototype is not a cRPG.
2. Generate quests as checkpoint graphs in data (initial, next, completion flag, requirements) and run a validator: reachable completion, no self-loops, no dangling next, each required item obtainable in the world.
3. Generate dialogue as data with conditions (stat/skill/quest-state/reputation) and effects; lint for unreachable nodes and options whose condition can never be true.
4. Implement inventory/equipment mutations as atomic commit-of-next-state with stable per-stack IDs and typed result codes; require drag-drop duplication tests.
5. Express reward economy in "units of effort" (quests/kills per purchase) and run a faucet/sink simulation before shipping prices; keep perk effects small flat bonuses with level+attribute gates and a reversible PAUSED state.
6. Ship turn-based clarity features by default: hit-chance preview, AP cost on path, undo for pure moves, friendly-fire warning, four-state quest log with pinning.
7. Keep a pure-logic policy layer (autosave readiness, save eligibility, quest state) separate from engine/UI so it is unit-testable without launching the engine; add an autosave ring with explicit blockers (in combat, in dialogue, pending scripts).
8. Reject repos/builds that are launchers, installers or prebuilt binaries as evidence of a finished game; gate on source plus a runnable scene.

## Registry leads
- When a request names a genre by a franchise (e.g. "Fallout-style"), validate the deliverable against the genre's defining loop (stats, checks, combat, quests), not its theme, because AI-built output tends to ship the theme, UI and tooling while omitting the core mechanic. Confidence: medium.
- When a mutation moves items between containers (grid, slots, trade), compute the next state fully and commit once with stable IDs and typed result codes, because incremental mutation with UI callbacks is where duplication and loss bugs appear. Confidence: medium.
- When a legacy save format must be extended, store new data in a sidecar keyed to the original, because it keeps the base format and existing saves valid. Confidence: low.
