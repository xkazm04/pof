# Affixes Pipeline

> Catalog ID `affixes` · Category Core / Existing · `arpg-inventory` module · 6 steps · Tracks: logic, test

**Purpose.** One row is one affix family: a prefix or a suffix, the attribute it changes, its tiers and its roll weight. The item level unlocks the tiers. Rarity sets how many affixes an item may hold and never widens a family's numbers. Only one affix of a group may roll on an item. In Unreal a family is a `FAffixTableRow` in `DT_Affixes` that names one GameplayEffect; equipping an item with the affix applies the effect, and unequipping removes it.

## Target / starter entity
- **Added Physical Damage** (`affix-added-physical-damage`): a weapon-only prefix on `UARPGAttributeSet.BonusPhysicalDamage`, group `added-phys-damage`, minimum rarity Magic, five tiers from T5 (item level 1, 3 to 5) to T1 (item level 75, 33 to 45). It is the only seeded row (`src/lib/catalog/seed-affixes.ts`). A row with no data of its own is produced from its values.

## Pipeline steps
| # | Step | Archetype | Produces (UE assets) | Acceptance |
|---|------|-----------|----------------------|------------|
| 1 | Concept Brief | brief | — | L0 · `minLength(brief ≥ 300)` |
| 2 | Affix Definition | schema | — | L0 · `fieldsPopulated(affix: affixTag/displayName/isPrefix/group/statTarget/weight)`, `wiringContractSound(affix)` |
| 3 | Tiers & Item Level | rules | — | L0 · `minCount(tiers ≥ 1)`, `entriesHaveFields(tiers: tier/minItemLevel/valueMin/valueMax)`, `tiersAscend(tiers)` |
| 4 | Spawn Rules | schema | — | L0 · `fieldsPopulated(spawn: itemTypes)` |
| 5 | Test Gate | checklist | — | L3 · `entityRuntimeDeferred(PoF.Items.Affixes)` |
| 6 | UE Packaging | manifest | `DT_Affixes`, `GE_Affix_<slug>` | L0 · `minCount(assets ≥ 2)`, `wiringContractSound` · L2 `cppSymbolExists(FAffixTableRow)` |

## UE wiring
- **C++ symbol** (`cppSymbolExists`): `FAffixTableRow` (step 6).
- **Fields** (`StepSpec.ue`): step 2 maps tag, name, prefix flag, group, minimum rarity and weight to `FAffixTableRow`; step 3 maps the tier's item level, minimum and maximum. Spawn Rules maps nothing: Unreal holds that per item, in `UARPGItemDefinition.AffixPool`.
- **Runtime test**: `PoF.Items.Affixes`, unless the artifact names its own in `automationName`.
- **Cross-catalog `links`**: none declared.

## Acceptance profile
**L0** on the brief, the definition, the tiers, the spawn rules and packaging. `tiersAscend` fails a tier whose item level or maximum value is lower than the tier before it. **L2** on packaging. **L3** on the Test Gate. There is no L1 or L4 step.

## Status & notes
- The pipeline does not check that the Effect or the target attribute exists in Unreal. Only the row struct is looked up; the wiring contract names the rest as text.
- `minRarity` and the tier weights are shown and mapped, but no check asks for them.
- The affixes of an item are still written in the [items](../items/README.md) pipeline's Affixes step. No `links` entry joins the two catalogs.

---
*See [`../pipeline-architecture.md`](../pipeline-architecture.md) for the View/Produce/Acceptance model and the L0–L4 acceptance ladder.*
