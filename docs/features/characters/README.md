# Characters Pipeline

> Catalog ID `characters` · Category Game Assets · `arpg-character` module · 12 steps · Tracks: logic, art-3d, animation, audio, vfx, test

**Purpose.** Authors a named NPC / hero character — config-driven over the shared `AARPGNPCActor` production type, with no per-character C++ (canon `char-config-not-cpp`). Per ARPG-LAWS §9 (classes + attributes) and §8 (defenses/EHP). Wiring: a BP child of `AARPGNPCActor`; stats in `DT_AttributeDefaults` (`FARPGAttributeInitRow`); abilities granted via `UARPGAbilitySystemComponent` at BeginPlay; dialogue bound via `UARPGDialogueComponent` + NPCID; the quest-giver role activates the `AARPGQuestSubsystem` TalkTo event.

## Target / starter entity
- **Captain Vael** (`char-captain-vael`) — A named quest-giver NPC: a plate-armored, level-5 human officer who anchors the early-game hub. Designed end-to-end in the dedicated seed (`seed-characters.ts`), where the design `data` is the single source the UE artifacts mirror.
- Also seeded: Darth Malgrave (`char-darth-malgrave`).

## Pipeline steps
| # | Step | Archetype | Produces (UE assets) | Acceptance |
|---|------|-----------|----------------------|------------|
| 1 | Concept & Role | brief | — | L0 · `minLength(brief ≥ 300)`, `visualBriefWritten` |
| 2 | Concept 2D Art | gallery (4) | `T_<slug>_Concept` | L1, or L4 deferred on a placeholder · `selected(selected)` |
| 3 | Stat Block | schema | `DT_AttributeDefaults_<slug>` | L0 · `fieldsPopulated(stats: health/damage/armor/moveSpeed)`, `wiringContractSound` · L2 `cppSymbolExists(FARPGAttributeInitRow)`, `seedRowPresent(seed_attribute_defaults.py)` |
| 4 | 3D & Rig | gallery (3) | `SK_<slug>` | L1, or L4 deferred on a placeholder · `selected(mesh)` |
| 5 | Material / Outfit | gallery (3) | `MI_<slug>_Outfit` | L1, or L4 deferred on a placeholder · `selected(material)` |
| 6 | Locomotion Anim | checklist | — | L0 · `minCount(clips ≥ 3)` |
| 7 | Combat Anim | checklist | — | L0 · `minCount(clips ≥ 2)` |
| 8 | VO | checklist | — | L0 · `minCount(lines ≥ 1)` |
| 9 | Behavior (NPC) | rules | — | L0 · `fieldsPopulated(behavior: role/npcId)`, `characterInteractionsValid`, `linksResolve`, `wiringContractSound` |
| 10 | Icon 2D Art (portrait) | gallery (4) | `T_<slug>_Portrait` | L1, or L4 deferred on a placeholder · `selected(portrait)` |
| 11 | Test Gate | checklist | — | L3 · `automationNameDeclared`, `entityRuntimeDeferred(PoF.CharacterUnspecified.RoleConfig)` |
| 12 | UE Packaging | manifest | `BP_<slug>`, `SK_<slug>`, `DT_AttributeDefaults`, `DT_Characters` | L0 · `minCount(assets ≥ 4)`, `wiringContractSound` · L2 `cppSymbolExists(AARPGNPCActor)`, `seedRowPresent(seed_characters.ts)` |

## UE wiring
- **C++ symbols** (`cppSymbolExists`): `FARPGAttributeInitRow` (step 3), `AARPGNPCActor` (step 12). Runtime grant path: `UARPGAbilitySystemComponent::InitAbilityActorInfo` at BeginPlay; dialogue via `UARPGDialogueComponent`; quest via `AARPGQuestSubsystem` TalkTo.
- **DataTables**: `DT_AttributeDefaults` (one `FARPGAttributeInitRow` row keyed by NPCID=CaptainVael, canon `char-stat-source`), `DT_Characters` (catalog row).
- **Seeds** (`seedRowPresent`): `seed_attribute_defaults.py` (stat row, step 3), `seed_characters.ts` (character catalog row, step 12).
- **Runtime test:** the Test Gate runs `PoF.CharacterVael.NPCConfig` for Captain Vael and `PoF.Character<Name>.RoleConfig` for any other row. The wiring contracts name `VSCharacterVaelTest` — NPC spawns + talks + gives quest in PIE.
- **Cross-catalog `links`** (step 9): `dialog-trees::dialog-gatekeeper` (host, resolvable seed), `quests::quest-ember-pact` (giver, resolvable seed), `spellbook::off-phy-01` + `spellbook::off-phy-02` (granted Melee/Heavy Attack abilities). Pending rows noted in comments: `dialog-captain-vael` and `quest-vael-intro`.

## Acceptance profile
Uses L0 (data: brief/stats/clips/lines/behavior/assets), L1 (gallery selections: concept, mesh, material, portrait), L2 (static UE source: `FARPGAttributeInitRow`, `AARPGNPCActor`, seeded rows), and one L3 deferred gate (the role config test). The L4 visual tier is not used. "Config-complete" means every step has reached `pass` (L0/L1/L2) except the Test Gate, which terminates `deferred` with a reason — the runtime PIE behavior (spawn → role indicator → dialogue → quest grant → ability grant) is verified later by the named test.

## Status & notes
12-step pipeline, the most graph-heavy of this batch. Obeys ARPG-LAWS §9c (Str-primary attribute spread: every 10 Str → +5 life; canonical Str 16 / Dex 12 / Int 11 → 220 life), §8 (defenses/EHP) and §3 (Physical damage routing through `ARPGDamageExecution`). NPC resistances are uncapped (§4c, no 75% cap). **Has a dedicated designed seed**: `char-captain-vael` is the explicit Catalog Pipeline *target asset* — `seed-characters.ts` authors Captain Vael end-to-end (stats kept identical to the role config test's asserted values), making the design `data` the single source the UE artifacts mirror. Known gap: visual presentation reuses the `SKM_Manny` + `ABP_Manny` mannequin path; a captain-specific mesh/material pass awaits the MetaHuman/Blender character pipeline.

---
*See [`../pipeline-architecture.md`](../pipeline-architecture.md) for the View/Produce/Acceptance model and the L0–L4 acceptance ladder.*
