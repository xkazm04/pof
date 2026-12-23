# Crafting Recipes Pipeline

> Catalog ID `crafting-recipes` · Category Systems · `arpg-inventory` module · 11 steps · Tracks: logic, art-2d, vfx, audio, test

**Purpose.** Authors deterministic bench/vendor recipes that combine one or more input items (+ an optional currency cost) into a specific output item at a designated crafting station, gated by player skill level. Per ARPG-LAWS §10 (Economy & Crafting) and canon `arpg-crafting-bench` + `proj-economy`: fixed inputs → fixed output, gold cost is a documented sink, currency sinks balanced within ±15%. Wires into UE5 via `UARPGCraftingComponent` on the bench actor, which reads `FARPGRecipeRow` from `DT_Recipes`, validates inputs from `UARPGInventoryComponent`, subtracts gold via `UARPGCurrencySubsystem`, and yields the output to inventory. Input items are consumed (the consumption IS the sink).

## Target / starter entity
- **Health Potion** (`recipe-health-potion`) — Combine herb + vial into a healing potion: two gathered reagents + 8g at the Alchemist's Bench yield one consumable that restores 50 Life, the same as a bought one. Requires Crafting Skill Level 1.
- Also seeded: Custom Lightsaber (`recipe-custom-saber`).

## Pipeline steps
| # | Step | Archetype | Produces (UE assets) | Acceptance |
|---|------|-----------|----------------------|------------|
| 1 | Concept Brief | brief | — | L0 · `minLength(brief ≥ 300)` |
| 2 | Inputs & Output | schema | `DT_Recipes` | L0 · `fieldsPopulated(io: inputs/output/deterministic)`, `linksResolve`, `wiringContractSound(io)` · L2 `cppSymbolExists(FARPGRecipeRow)`, `seedRowPresent(seed_recipes.py)` |
| 3 | Station & Skill | rules | — | L0 · `fieldsPopulated(stationSkill: station/skillLevel/gating)`, `wiringContractSound(stationSkill)` · L2 `cppSymbolExists(UARPGCraftingComponent)` |
| 4 | Cost & Yield | balance | `DT_Currencies` | L0 · `priceRatioWithinBand(costRatio)`, `linksResolve`, `wiringContractSound(costYield)` · L2 `cppSymbolExists(UARPGCurrencySubsystem)` |
| 5 | Discovery / Unlock | rules | — | L0 · `fieldsPopulated(discovery: method/trigger/persistenceTag)`, `wiringContractSound(discovery)` |
| 6 | Craft FX / Audio | rules | `NS_Craft_<slug>`, `SC_Craft_<slug>_Loop`, `SC_Craft_<slug>_Success` | L0 · `fieldsPopulated(craftFx: vfx/sfxLoop/sfxSuccess)`, `wiringContractSound(craftFx)` |
| 7 | Recipe UI | rules | — | L0 · `fieldsPopulated(recipeUi: widget/displayFormat/hudAnchor)`, `wiringContractSound(recipeUi)` |
| 8 | Icon 2D Art | gallery (4) | `T_<slug>_Icon` | L1, or L4 deferred on a placeholder · `linksResolve`, `selected(selected)` |
| 9 | Localization | checklist | — | L0 · `minCount(keys ≥ 1)` |
| 10 | Test Gate | checklist | — | L3 · `entityRuntimeDeferred(VSCraftingTest)` |
| 11 | UE Packaging | manifest | `DT_Recipes`, `T_<slug>_Icon`, `WBP_CraftingStation`, `NS_Craft_<slug>`, `SC_Craft_<slug>_Loop`, `SC_Craft_<slug>_Success`, `DT_Currencies` | L0 · `minCount(assets ≥ 2)`, `linksResolve`, `wiringContractSound` · L2 `cppSymbolExists(UARPGCraftingComponent)`, `cppSymbolExists(FARPGRecipeRow)`, `seedRowPresent(seed_recipes.py)` |

## UE wiring
- **C++ symbols** (`cppSymbolExists`): `FARPGRecipeRow` (steps 2/11), `UARPGCraftingComponent` (steps 3/11), `UARPGCurrencySubsystem` (step 4). Bench is `BP_AlchemistBench` (an `AARPGInteractable`); skill gate reads `CraftingSkill` from `UARPGAttributeSet`; UI is `WBP_CraftingStation`.
- **DataTables**: `DT_Recipes` (row `recipe-health-potion`), `DT_Currencies` (`currency-gold` 8g sink).
- **Seeds** (`seedRowPresent`): `seed_recipes.py` (recipe row keyed by slug, steps 2/11).
- **Runtime test** (`entityRuntimeDeferred`): `VSCraftingTest` — inputs consumed → output produced (also: gold deducted, atomic rollback on insufficient gold/missing inputs/wrong station/skill, recipe visibility gated by discovery) in PIE.
- **Cross-catalog `links`**: `items::item-7` (recipe-output, Minor Health Potion — brewed at the same 50 HP as a found or bought one, steps 2/11), `currencies::currency-gold` (craft-cost-sink, steps 2/4/11), `icon-sets::iconset-abilities` (icon-family, step 8). Reagent inputs (Thornleaf Extract, Ashroot Dust) are honest deferrals pending a material items seed — not resolvable links.

## Acceptance profile
Uses L0 (data: brief, io, station/skill, cost ratio, discovery, craft FX, recipe UI, localization keys, asset count), L1 (gallery: recipe icon), L2 (static UE source: `FARPGRecipeRow`, `UARPGCraftingComponent`, `UARPGCurrencySubsystem`, seeded `DT_Recipes` row), and one L3 deferred gate (`VSCraftingTest`). The Craft FX step also notes an L4 visual smoke-test as a deferral within its wiring contract. "Config-complete" means all data/selection/static steps reach `pass` and the Test Gate terminates `deferred` (full craft cycle verified in PIE).

## Status & notes
11-step pipeline. Obeys ARPG-LAWS §10d (deterministic known-crafting counterweight to the gambling loot loop) and canon `proj-economy` / `proj-balance`: gold cost (8g) is the sole documented sink, set against the 10g shop price so the gold-cost/output-value ratio is 0.8, the lower edge of the 0.8–1.2× band. Bridge-driven runtime craft behavior is deferred to PIE. Known gap: reagent input items and the Tier-2 recipe-scroll unlock await a material items seed.

---
*See [`../pipeline-architecture.md`](../pipeline-architecture.md) for the View/Produce/Acceptance model and the L0–L4 acceptance ladder.*
