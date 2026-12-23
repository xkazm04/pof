# Music Pipeline

> Catalog ID `music` · Category Audio & FX · `audio` module · 10 steps · Tracks: audio, test

**Purpose.** Authors a multi-stage adaptive combat music track for PoF's grim, weathered world (canon `game-tone`). A music entity is a shared presentation library: it authors stems, intensity layers, loop points, mix/loudness targets, and trigger-binding rules once — zone and arena rows then link to it for playback. It realizes as a `SC_Music_<Slug>` MetaSound asset + a `DT_Music` row, consumed by `UARPGMusicManager` on the GameState and crossfaded in real time by the GAS `CombatIntensity` attribute.

## Target / starter entity
- **Combat Theme A** (`music-combat-a`, Combat) — An adaptive combat music track with stems (6 shared stems → 4 intensity layers).
- Also seeded: Galactic Duel Theme (`music-galactic-duel`).

## Pipeline steps
| # | Step | Archetype | Produces (UE assets) | Acceptance |
|---|------|-----------|----------------------|------------|
| 1 | Concept Brief | brief | — | L0 · `minLength(brief ≥ 300)` |
| 2 | Stems & Layers | rules | — | L0 · `fieldsPopulated(stemsLayers: stems/layers/mixRules/wiringContract)`, `wiringContractSound(stemsLayers)` |
| 3 | Transitions | rules | — | L0 · `fieldsPopulated(transitions: combatEnter/combatExit/beatSyncImplementation/commitHorizon/wiringContract)`, `responsiveTransitionsCoverTheirWait`, `wiringContractSound(transitions)` |
| 4 | Loop & Markers | rules | — | L0 · `fieldsPopulated(loopMarkers: loopPoints/transitionMarkers/gridSpec/loopAuthoring)` |
| 5 | Mix & Loudness | balance | — | L0 · `withinAbsolute(integratedLUFS, -16.0 ± 2.0)`, `valueWithinDeclaredBand(loudness)` |
| 6 | Trigger Binding | rules | — | L0 · `fieldsPopulated(triggerBinding: zoneTrigger/arenaTrigger/wiringContract)`, `linksResolve`, `wiringContractSound(triggerBinding)` |
| 7 | Streaming Budget | rules | — | L0 · `fieldsPopulated(streamingBudget: memorySizeMB/streamingPolicy/budgetRules)` |
| 8 | Icon 2D Art | gallery (4) | `T_<slug>_MusicIcon` | L1, or L4 deferred on a placeholder · `linksResolve`, `selected(selected)` |
| 9 | Test Gate | checklist | — | L3 · `entityRuntimeDeferred(VSMusicTransitionTest)` |
| 10 | UE Packaging | manifest | `SC_Music_<slug>`, `DT_Music`, `SW_<slug>_StemDrums`, `SW_<slug>_StemStringsLow`, `SW_<slug>_StemStringsHigh`, `SW_<slug>_StemBrassStabs`, `SW_<slug>_StemPercTexture`, `SW_<slug>_StemPadTension`, `T_<slug>_MusicIcon` | L0 · `minCount(assets ≥ 8)`, `linksResolve`, `wiringContractSound` · L2 `seedRowPresent(seed_music.py)` |

## UE wiring
- **C++ / runtime:** `UARPGMusicManager` (GameState component) reads `FARPGMusicRow` from `DT_Music`, instantiates `SC_Music_<Slug>` (MetaSound), and drives the `MusicLayer` parameter from `UARPGAttributeSet.CombatIntensity`. Layer transitions fire on GAS `MusicEvent.*` events (CombatStart/CombatEnd/EliteSpawned/BossClimax) broadcast by `AARPGEncounterArena` / `AARPGGameMode`. No `cppSymbolExists` checks in this pipeline.
- **Assets:** MetaSound `SC_Music_<Slug>`, `DT_Music` row, six SoundWave stems (`SW_<Slug>_StemDrums/StringsLow/StringsHigh/BrassStabs/PercTexture/PadTension`), plus the icon texture.
- **Seed script** (`seedRowPresent`): `seed_music.py` (UE Packaging).
- **Runtime test** (`entityRuntimeDeferred`): `VSMusicTransitionTest` — combat transition crossfades on cue in PIE.
- **Cross-catalog links** (`links:`): `zone-map::zone-z-ashen` (zone-music-trigger), `combat-map::arena-ravaged-courtyard` (combat-music-trigger), and `icon-sets::iconset-abilities` (icon-family) — emitted in Trigger Binding (step 6) and UE Packaging (step 10).

## Acceptance profile
Uses **L0 (data)** for nearly every step (brief, stems/layers, transitions, loop/markers, mix/loudness, trigger binding, streaming budget, manifest), **L1 (human-selection)** for the icon gallery, **L2 (static UE source)** via the `seed_music.py` seed-row check, and **L3 (runtime-deferred)** for `VSMusicTransitionTest`. Config-complete = all L0/L1/L2 pass and the Test Gate is `deferred` with the crossfade-on-cue reason.

## Status & notes
Detail-heavy audio pipeline: 6 stems × 4 layers (ambient-tension / combat-low / combat-high / boss-swell) on a shared 8-bar 96-BPM grid (20 000 ms loop). Beat-synced transitions via a `BarClock`; loudness target −16 LUFS (`withinAbsolute`, ±2). Obeys `game-tone` "restraint over spectacle" (modal Dorian, no triumphant swell). No bridge-driven steps; production is synchronous data + deferred runtime.

---
*See [`../pipeline-architecture.md`](../pipeline-architecture.md) for the View/Produce/Acceptance model and the L0–L4 acceptance ladder.*
