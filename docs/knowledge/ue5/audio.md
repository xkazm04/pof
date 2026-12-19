# Audio: event system, voice budget, zones, reverb, MetaSounds

Harvested from the legacy audio module (`src/components/modules/content/audio/**`), its prompt builders
(`src/lib/prompts/audio-events.ts`, `src/lib/prompts/audio-scene.ts`) and the libs behind them. Sources are cited at commit
`4c2bf1b4f`. `CA/` = `src/components/modules/content/audio/`.

**Liveness at the time of writing:** `audio-scene-acoustics.ts`, `audio-codegen.ts` and `spatial-audio-generator.ts` are still
reachable from API routes (`/api/audio-scene`, `/api/audio-codegen`, `/api/spatial-audio-generate`). Whether they outlive the
legacy shell depends on whether anything but legacy views calls those routes. `audio-runtime-contract.ts` and
`audio-event-budget.ts` have no importer outside legacy code and prompts.

Tags: **[UE]** UE5-specific, **[N]** engine-neutral.

## Runtime architecture (the contract the generated C++ followed)

1. **[UE] One owner for the budget.** A single `UAudioSceneManager : UGameInstanceSubsystem` owns the sound pool size and the voice
   limit (`GetSoundPoolSize()`, `GetMaxConcurrentSounds()`). Never add a second subsystem or component with its own pool or voice
   limit. (`src/lib/audio-runtime-contract.ts:15-20,33-36,123`)
2. **[UE] Playback lives in a router that is not a subsystem.** `UAudioEventRouter` is a `UObject` with the manager as its Outer,
   reached through a static `Get(const UObject* WorldContextObject)`. It handles the pool, the priority queue, per-event
   concurrency, cooldowns and category volumes (SFX, Ambient, Music, UI). (`audio-runtime-contract.ts:57-60,119`;
   `src/lib/prompts/audio-events.ts:126-141`)
3. **[UE] The class set and its bases** (`audio-runtime-contract.ts:37-56`):
   - `UAudioReverbPresets : UDataAsset`
   - `UAudioZoneAttenuation : UDataAsset`
   - `ASceneAudioVolume : AAudioVolume`, one per zone, covering reverb, priority and occlusion
   - `ASceneEmitterSpawner : AActor`
   - `UProceduralAmbientManager : UActorComponent`, MetaSound layers per zone with crossfades
   - `AudioOcclusionComponent`: line traces drive a low-pass filter, with a configurable trace rate and channel
     (`prompts/audio-scene.ts:75-78`)
4. **[UE] Event data model** (`prompts/audio-events.ts:108-124`):
   - Enums: `EAudioEventCategory`, and `EAudioEventPriority` with Low, Normal, High, Critical.
   - Row struct: `FAudioEventDefinition` with EventName, Category, Trigger, Priority, Spatial 2D/3D, MaxConcurrentInstances,
     CooldownMs, a `TSoftObjectPtr<USoundBase>` and Tags.
   - Table: `UAudioEventDataAsset`, with FindByName, FindByTrigger and GetEventsByCategory.
5. **[UE] Router API** (`prompts/audio-events.ts:135-141`):
   - `PlayEvent(Name, Location)` and `PlayEventAttached(Name, USceneComponent*)`
   - `StopEvent(Name, FadeOut = 0.2)` and `StopAllInCategory(Cat, FadeOut = 0.5)`
   - `SetCategoryVolume` and `GetCategoryVolume`
6. **[UE] Binding path.** A game event (from GAS, interaction or UI) reaches `UAudioEventListenerComponent`, which looks up the row
   and calls the router. The router then runs the priority check, the concurrency check and the cooldown check, acquires a pooled
   `UAudioComponent`, applies the 2D/3D setting and plays. Bind the listener to GAS delegates (for example `OnAbilityActivated`)
   for combat events. (`prompts/audio-events.ts:143-173`)
7. **[UE] Music layering.** `UMusicLayerController` crossfades, stacks and ducks the music-category events. Combat overrides
   exploration, boss overrides everything, and MetaSound parameters drive the layers. (`prompts/audio-events.ts:149-154`)
8. **[UE] MetaSound uses** (`prompts/audio-events.ts:156-161`):
   - Impacts: random pitch and volume, plus a variation per surface material.
   - Footsteps: a surface-to-material selector.
   - Ambience: procedural wind and rain from oscillators.
9. **[UE] Best practices** (`prompts/audio-events.ts:175-181`):
   - Pool `UAudioComponent`s in BeginPlay; never spawn them at runtime.
   - Use `TSoftObjectPtr` for every sound reference.
   - Save category volumes through `USaveGame`.
   - Expose MetaSound parameters as UPROPERTY.
   - Keep cooldown tracking thread-safe.
10. **[N] Layer build order:** foundation (manager) → spatial → adaptive music. (`CA/AudioPipelineDiagram.tsx:34-38`)

## Voice budget and priority

11. **[N] The router's three rules, in this order** (`src/lib/audio-event-budget.ts:9-16,163-190`):
    - **Cooldown gate:** a trigger within `cooldownMs` of the event's last *start* is dropped, and a dropped trigger does not
      restart the timer.
    - **Per-event cap:** when the event already has `concurrency` voices, its oldest voice is cut.
    - **Global limit:** at the limit, steal the lowest-priority voice (oldest wins a tie), but only if it ranks strictly below the
      new trigger. Otherwise drop the new trigger.
12. **[N] Priority weights:** low 0, normal 1, high 2, critical 3. (`CA/AudioEventCatalog/constants.ts:46-53`)
13. **[N] Declared-voices check.** Sum each event's max concurrency and compare the total with the scene voice limit. If the total
    is over, priority decides which voice is stolen when the limit binds. (`audio-runtime-contract.ts:78-97`)
14. **[N] Voice lifetime.** A voice lasts as long as its longest clip, and a looping set holds its voice for the whole run. An
    event that never fired, or whose clip length is unknown, is "not measured", never a pass. (`audio-event-budget.ts:18-21,153-154`)
15. **[N] Stress scenario "crowded fight":** 8 enemies for 10 s. Combat events fire at 1 per second per enemy, environment at 2 per
    second, UI at 0.5 per second, and one music change happens at t = 0. (`audio-event-budget.ts:111-129`)
16. **[N] Ranges:**
    - Per-event concurrency: whole numbers 1-16 (fractions are floored).
    - Cooldown: 0-60 000 ms.
    - Pool size: 1-256. Max concurrent sounds: 1-128. Both are whole numbers because they are emitted as `int32`.
    
    (`CA/AudioEventCatalog/constants.ts:78-87`, `CA/AudioView/SettingsTab.tsx:12-23`)
17. **[N] Generated scenes:** pool = max(32, rooms × 4) and voice limit = max(16, rooms × 2). (`src/lib/spatial-audio-generator.ts:453-454`)
18. **[N] Default event catalogue.** UI and music events are 2D; all others are 3D. (`CA/AudioEventCatalog/constants.ts:57-75`)

| Event | Priority | Concurrency | Cooldown ms |
|---|---|---|---|
| Melee Hit | high | 4 | 50 |
| Player Death | critical | 1 | 0 |
| Dodge | normal | 1 | 200 |
| Ability Cast | high | 2 | 100 |
| Footstep | low | 2 | 100 |
| Door | normal | 1 | 500 |
| Ambient Loop | low | 3 | 0 |
| Button Click (2D) | normal | 1 | 50 |
| Menu Open (2D) | normal | 1 | 0 |
| Notification (2D) | high | 2 | 300 |
| Combat Layer (2D) | high | 1 | 0 |
| Exploration Layer (2D) | normal | 1 | 0 |
| Boss Theme (2D) | critical | 1 | 0 |

## Reverb, occlusion, attenuation

19. **[N] Reverb presets** (`src/lib/audio-scene-acoustics.ts:23-34`):

| Preset | Decay s | Diffusion | Density | Wet | Early s | Late s |
|---|---|---|---|---|---|---|
| small-room | 0.8 | 0.7 | 0.8 | 0.3 | 0.005 | 0.012 |
| large-hall | 2.5 | 0.9 | 0.6 | 0.5 | 0.02 | 0.04 |
| cave | 3.5 | 0.5 | 0.9 | 0.6 | 0.03 | 0.06 |
| outdoor | 0.3 | 1.0 | 0.2 | 0.15 | 0.001 | 0.005 |
| underwater | 4.0 | 0.3 | 1.0 | 0.8 | 0.04 | 0.08 |
| metal-corridor | 1.8 | 0.4 | 0.7 | 0.45 | 0.008 | 0.02 |
| stone-chamber | 2.2 | 0.6 | 0.85 | 0.5 | 0.015 | 0.035 |
| forest | 0.6 | 0.95 | 0.3 | 0.2 | 0.002 | 0.008 |
| custom | 1.0 | 0.5 | 0.5 | 0.3 | 0.01 | 0.02 |

20. **[N] A named preset always uses its table row.** The zone's sliders hold stale values and are ignored. Only `custom` reads the
    zone's decay, diffusion and wet, combined with the custom row's density and delays. (`audio-scene-acoustics.ts:47-64`)
21. **[N] Occlusion levels** (volume factor / low-pass cutoff): none 1.0 / 20 kHz, low 0.85 / 12 kHz, medium 0.6 / 5 kHz,
    high 0.35 / 2 kHz, full 0.1 / 500 Hz. (`audio-scene-acoustics.ts:69-75`)
22. **[UE] Zone volume BeginPlay** (`src/lib/audio-codegen.ts:438-439,506-519`):
    - Make the root Static.
    - Set `FReverbSettings.bApplyReverb` = (preset != None), with Volume 1.
    - Call `SetPriority(ZonePriority)`. The range is 0-10 and the default is 5.
23. **[UE] Applying a preset** (`audio-codegen.ts:521-540,447-452`):
    - `FReverbSettings.Volume` = WetDryMix.
    - Build a runtime `UReverbEffect` with `NewObject`, setting Density, Diffusion, DecayTime and LateDelay.
    - A custom zone uses `bUseCustomReverb` and `CustomReverb`.
    - **Known gap:** `EarlyDelay` was never set on the effect, although the preset table defines it (`audio-codegen.ts:532-538`).
24. **[UE] `FAudioReverbConfig` clamps:** DecayTime 0-10. Diffusion, Density and WetDry 0-1. Defaults 1.0 / 0.5 / 0.5 / 0.3, with
    early/late delay 0.01 / 0.02. (`audio-codegen.ts:243-259`)
25. **[N] The global reverb preset** applies when the listener is outside every zone. (`CA/AudioView/SettingsTab.tsx:126`)
26. **[UE] Per-zone `USoundAttenuation`** (`audio-codegen.ts:358,387-405`):
    - Turn on `bAttenuate`, `bSpatialize` and `bAttenuateWithLPF`.
    - Sphere shape with `ENaturalSoundFalloffMode::Logarithmic`.
    - Inner radius = max(0.3 × radius, 50 uu). FalloffDistance = radius.
    - Distance low-pass: `LPFRadiusMin` = inner radius, `LPFRadiusMax` = falloff distance, 20 kHz at min, 2 kHz at max.
27. **[N] Editor ranges** (`CA/AudioPropertyPanel/ZonePropertyPanel.tsx:116-153`, `EmitterPropertyPanel.tsx:112-133`):
    - Zones: attenuation 50-2000 uu, priority 0-10, decay 0.1-10 s.
    - Emitters: attenuation 10-1000, volume 0-2, pitch 0.5-2, spawn chance 0-1, cooldown 0-60 s.

## Emitters and MetaSound ambient layers

28. **[UE] Emitter spawn sequence** (`audio-codegen.ts:670-727`):
    1. Roll `FMath::FRand() <= SpawnChance`, then check the cooldown.
    2. `LoadSynchronous` the `TSoftObjectPtr<USoundCue>`. If it is null, warn and skip.
    3. `NewObject<UAudioComponent>`, then `SetupAttachment`, then `SetSound`.
    4. Set `PitchMultiplier = RandRange(PitchMin, PitchMax)` and `bAutoDestroy = false`.
    5. `RegisterComponent`, then `Play`.

    Stop with `FadeOut(0.5f, 0.f)`. Emitter voices count against the manager's limit; an emitter has no private pool.
    (`audio-codegen.ts:687`, `prompts/audio-scene.ts:67-71`)
29. **[UE] Emitter defaults:** VolumeMultiplier 0-2, pitch 0.95-1.05 (clamped to 0.5-2), AttenuationRadius 500. One canvas unit
    equals 50 uu. (`audio-codegen.ts:576-592,631`)
30. **[N] Resolving a cue path.** Try the audio set's recorded import path first, then a hand-typed path, then the placeholder
    `/Game/Audio/SC_<Name>`. The placeholder must be labelled PLACEHOLDER: leave the pointer null and log a warning on play. Never
    invent an asset path. (`audio-codegen.ts:74-113`, `prompts/audio-events.ts:119-120`)
31. **[UE] MetaSound ambient layer** (`audio-codegen.ts:832-875`):
    - Load the `TSoftObjectPtr<UMetaSoundSource>` with `LoadSynchronous`.
    - Start at VolumeMultiplier 0, call `Play()`, then `AdjustVolume(CrossfadeDuration, WetMix)`.
    - Stop with `FadeOut(dur, 0)`.
    - A crossfade deactivates the old layer, then activates the new one.
32. **[N] Crossfade time** = zone reverb decay × 0.5, and layer wet = the zone's wet/dry. A zone with `none` reverb keeps the
    defaults (1.5 s, 0.3) and must never get a 0 s fade. (`audio-codegen.ts:795-801`)
33. **Known bugs in the generated code**:
    - `FAmbientLayerConfig.CrossfadeDuration` has `ClampMax="1.0"` but defaults to 1.5, and decay × 0.5 exceeds the clamp for cave,
      underwater, large-hall and stone-chamber (`audio-codegen.ts:758-759`).
    - The `EnterZone` crossfade was left as a TODO, so a zone change never swaps the MetaSound layer (`audio-codegen.ts:954`).
34. **[UE] Every wave in an imported looping set must have `USoundWave.looping` set.** (`CA/AudioLibraryPanel.tsx:394-396`)
35. **[UE] Soundscape from a text description.** Split it into ambient loops, one-shots and environmental effects. Give each one
    Sound Cue randomisation (Random and Modulator nodes), attenuation and a trigger rule (constant loop, random interval or event).
    Register the result as an `FAmbientLayerConfig` entry for the zone, not as a new class.
    (`prompts/audio-scene.ts:159-170`)

## Deriving audio from level rooms (`src/lib/spatial-audio-generator.ts`)

36. **[N] Room type mapping** (`:20-85`):

| Room | Reverb | Occlusion | Attenuation uu | Priority |
|---|---|---|---|---|
| combat | metal-corridor | medium | 2000 | 6 |
| boss | stone-chamber | high | 3000 | 8 |
| puzzle | small-room | medium | 1500 | 5 |
| exploration | large-hall | low | 2500 | 4 |
| safe | small-room | low | 1200 | 3 |
| transition | metal-corridor | high | 800 | 2 |
| cutscene | large-hall | medium | 2000 | 7 |
| hub | large-hall | low | 3500 | 5 |

37. **[N] Topology and difficulty adjustments** (`:229-242,318-329`):
    - A room with 4 or more connections switches to large-hall reverb (unless it is outdoor).
    - A dead end (1 connection or fewer) moves up one occlusion level.
    - Difficulty multiplies attenuation and volume:

      | Difficulty | Attenuation | Volume | Occlusion |
      |---|---|---|---|
      | 1 | ×0.8 | ×0.7 | – |
      | 2 | ×0.9 | ×0.8 | – |
      | 3 | ×1.0 | ×1.0 | – |
      | 4 | ×1.1 | ×1.1 | +1 level |
      | 5 | ×1.3 | ×1.2 | +1 level |
38. **[N] Keyword emitters** (`:99-199`):

    | Keyword | Type | Volume | Radius | Cooldown | Chance |
    |---|---|---|---|---|---|
    | fire | loop | 0.7 | 400 | – | 1 |
    | water | loop | 0.8 | 600 | – | 1 |
    | forge | loop | 0.6 | 500 | – | 1 |
    | wind | ambient | 0.5 | 800 | – | 1 |
    | arcane | loop | 0.4 | 350 | – | 1 |
    | door/gate | one-shot | 0.8 | 500 | 5 s | 0.3 |
    | trap | one-shot | 0.9 | 300 | 3 s | 0.5 |
    | creatures | ambient | 0.3 | 600 | 8 s | 0.6 |
    | chains | ambient | 0.4 | 400 | 10 s | 0.4 |
    | crowd | loop | 0.5 | 700 | – | 1 |
    | music | music | 0.4 | 800 | – | 1 |

    With no keyword match, add one fallback ambient emitter: volume 0.5, radius 500, pitch 0.98-1.02. Keyword emitters use pitch
    0.95-1.05, and their volume is capped at 2. (`:377-379,509-523`)
39. **[N] Pacing overlays.** Their radius is 0.6 × the room's attenuation. (`:209-225,406`)
    - Peak: a stinger at volume 0.3.
    - Buildup: rising tension at 0.2.
    - Rest: calm ambience at 0.25.
40. **[N] Derive generated ids from the room, never the clock** (`zone-room-<id>`, `emitter-room-<id>-<slug>`). That way
    regenerating is idempotent. (`:287-300`)

## Preview and assets

41. **[N] Preview impulse response.** Use exponentially decaying stereo noise that reaches −60 dB at the decay time
    (gain exp(−6.9 t / len)), capped at 4 s. Glide parameters with a 0.05 s time constant.
    (`CA/AudioScenePainter/useSceneAudition.ts:9-12,34-43`)
42. **[N] Every generated SFX carries a commercial-licence state:** OK, needs an extra licence for games/film/TV, or
    non-commercial. Clips run up to 22 s. Default prompt pattern: "footstep on stone, short, dry, no reverb".
    (`CA/LicenseBadge.tsx:7-31`, `CA/SoundForgePanel.tsx:49,181`)
