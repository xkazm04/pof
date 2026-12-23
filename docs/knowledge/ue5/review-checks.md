# UE review checks, by game system

What to look for when reviewing a system in an Unreal ARPG, and the assets that exist only as editor work. First confirm that the classes, parents
and properties you name really exist in the source; only then propose a change. Harvested from `src/lib/evaluator/module-eval-prompts.ts` and
`src/lib/feature-definitions.ts` (tag `before-floor-first`).

## Character & Movement

Player character classes, input handling, camera, movement (sprint, dodge).

**Structure**

- AARPGCharacterBase should be abstract with shared logic, not a concrete class
- Player and enemy characters should inherit from base, not duplicate
- Input actions should use Enhanced Input, not legacy
- Camera setup (spring arm + camera) should be on player, not base
- Controller should handle input mapping, not the pawn directly

**Quality**

- bOrientRotationToMovement should be true, bUseControllerRotation* false
- Movement component defaults: MaxWalkSpeed, MaxAcceleration, RotationRate
- Sprint should use FInterpTo for smooth speed transitions, not instant set
- Dodge should have invulnerability via gameplay tags, not bool flags
- Stamina drain should integrate with GAS attributes if available

**Performance**

- No heavy logic in Tick — movement calculations should use movement component
- Camera zoom should use FInterpTo in Tick, not timeline objects
- Input bindings should not allocate each frame
- Character initialization should not load assets synchronously

## Animation System

AnimInstance, blend spaces, state machines, montages, notifies, motion warping, Motion Matching (5.7+), IK Retargeter, Mixamo import pipeline. Build first: Character & Movement.

**Structure**

- Should have a C++ AnimInstance base (not pure Blueprint AnimBP)
- State machine should have clear states: Locomotion, Attacking, Dodging, HitReact, Death
- Blend spaces should be separate assets, not inline
- Anim notifies should be C++ classes, not blueprint notifies for gameplay events
- Montages should use sections for combo advancement
- If using Motion Matching (5.7+ experimental): check Motion Matching Chooser Integration for per-asset filtering
- IK Retargeter (5.7+): check for crotch height, floor constraints, stretch chain operators
- If using Mixamo source: skeleton should have "mixamorig:" prefix stripped — bone names should be "Hips" not "mixamorig:Hips"
- Retarget setup should use IK Rigs with proper chain definitions (Spine, LeftArm, RightArm, LeftLeg, RightLeg, Head)

**Quality**

- NativeUpdateAnimation should cache movement component values, not call GetOwner() every frame
- Root motion should be toggled per-state (on for attacks, off for locomotion)
- Motion warping targets should be set before montage play, not after
- Anim notify windows should have proper begin/end (UAnimNotifyState)
- Blend space axes should have proper min/max and smoothing
- IK Retargeter should use spatially aware retargeting to prevent limb collision (5.7+)
- Batch retarget should use IKRetargetBatchOperation.duplicate_and_retarget() not manual per-asset retarget
- Mixamo in-place locomotion should NOT have root motion enabled — movement driven by CharacterMovementComponent
- Attack/dodge anims from Mixamo may need RootMotionGeneratorOp post-process if root motion extraction is needed
- The Mixamo library is limited/aging — for motions it lacks, generated motion (AI video-to-motion / text-to-motion mocap) can fill gaps, but AI mocap output needs cleanup (foot sliding, jitter, contact pops) before production; verify retarget quality (IK foot/floor contact, in-place root motion) regardless of source

**Performance**

- NativeUpdateAnimation runs every frame — avoid expensive calculations
- Thread-safe proxy should be used for heavy computations
- Avoid GetActorLocation/GetActorRotation in anim tick — cache values
- Montage callbacks should not capture heavy references
- Motion Matching database queries should be profiled — large databases impact perf
- Batch retarget operations should be run as editor utility, not at runtime

## Ability System (GAS)

Gameplay Ability System: ASC, AttributeSets, abilities, effects, tags. Build first: Character & Movement.

**Structure**

- ASC should live on character, implement IAbilitySystemInterface
- AttributeSet should be a separate class, not inline on character
- Gameplay tags should follow hierarchy: Ability.*, State.*, Damage.*, Input.*
- Base GameplayAbility should handle cost, cooldown, tag blocking
- Damage calculation should use UGameplayEffectExecutionCalculation

**Quality**

- Attributes should have proper clamping in PostGameplayEffectExecute
- Effects should use SetByCaller for variable values, not hardcoded magnitudes
- Tag checking: abilities should block on State.Dead, State.Stunned
- AbilitySystemComponent should be initialized before granting abilities
- Attribute changes should use ATTRIBUTE_ACCESSORS macro

**Performance**

- Gameplay effects should prefer instant over infinite where possible
- Avoid creating GE specs in Tick — create once and apply
- Tag queries should be cached, not rebuilt each check
- ASC initialization should not grant all abilities at once in constructor

## Combat System

Melee attacks, combo system, hit detection, damage, reactions, death. Build first: Ability System (GAS), Animation System.

**Structure**

- Melee attack should be a GameplayAbility, not raw code
- Combo system should advance via anim notify, not timer
- Hit detection should use anim notify state windows
- Damage should flow through GAS (GE application), not direct attribute set
- Death flow should use State.Dead tag to block all abilities
Additionally: on death, the character must apply the State.Dead gameplay tag via GE_Death and rely on the tag to block subsequent ability activations. Disabling input alone is not sufficient — abilities triggered by other systems must also be blocked.

**Quality**

- Hit detection should use TSet for deduplication (hit each actor once per swing)
- Weapon trace should use sweep, not line trace for accurate melee
- Combo timeout should reset combo count (not just on miss)
- Hit reaction montage should interrupt current montage properly
- Camera shake and hitstop should be proportional to damage
Additionally: verify GA_MeleeAttack stores HitActors as TSet<AActor*> on the ability instance (not on the notify), and clears the set at ability activation. Multi-hit-per-swing without dedup is a regression.
Additionally: detect parallel Health bookkeeping — a plain float Health/MaxHealth member on the character (e.g. AARPGPlayerCharacter::GetHealth) alongside the GAS Health attribute (UARPGAttributeSet). The HUD and damage pipeline use GAS; the float is a latent inconsistency. Flag it and recommend: deprecate the plain float OR sync it from GAS in PostGameplayEffectExecute. Two Health systems must not drift.
Additionally — real-time design semantics (this is a real-time ARPG; flag turn-based rules ported unchanged):
- Every AoE or ranged targeted ability must define its moving-target behavior: either a ground-marked telegraph resolved where it was aimed (it CAN whiff when the target moves — compensate with radius/power) or a homing projectile that tracks the target after launch. A cast that resolves against a target picked earlier with neither telegraph nor tracking is a turn-based rule leaking into real time.
- Timed effects (buffs, DoTs, hazards, delayed explosions) must count in real-time seconds, not turn-style counters, and hazards must present a visible telegraph with an escapable radius/window — overlapping timers should force spatial decisions under pressure, never resolve without counterplay.
- Active defenses (dodge, block, parry) must split the two skill axes: the trigger is a player-timed input (player reaction decides IF it fires), while the magnitude — mitigation %, i-frame duration, cooldown, resource cost — scales from character stats (character progression decides HOW WELL it works). Flag defenses that fire fully automatically with no input, and binary stat-less defenses that ignore progression.

**Performance**

- Weapon trace should only run during anim notify window, not every tick
- Damage numbers should use object pooling
- Hit VFX should be spawned from pool, not SpawnEmitter every hit
- Combat events should not broadcast to all actors

**Trace one hit**

For ability GA_MeleeAttack, trace ONE hit end-to-end. Produce a numbered call graph naming, in order:
1. The actor that activates the ability and HOW (input action / tag / AI controller call).
2. The activation tag/event and the ability's ActivateAbility entry point.
3. The damage path taken — Direct (gray-box self-apply) vs Animation-driven (Event.MeleeHit notify) — and which branch runs when bUseAnimationDrivenDamage is false.
4. The GameplayEffect applied (GE_Damage) and the execution calc (UARPGDamageExecution).
5. The attributes READ (e.g. AttackPower, Armor, CriticalChance, resistances) and the attributes WRITTEN (IncomingDamage, Health).
6. The delegate(s) broadcast on damage/death (OnHealthChanged, Event.Death, OnEnemyDeath) and their listeners.
Then FLAG any step that needs a binary asset (montage, AnimNotify in a montage, BT, .umap) that cannot be authored from code. If the damage GE reads an attribute that no GE/DataTable sets (e.g. Armor with no DT_AttributeDefaults), flag it as a no-op.
Output the numbered call graph first, then the JSON findings array.

## Enemy AI

AI controllers, behavior trees, State Trees (5.7+), perception, EQS, spawn system. Build first: Character & Movement, Ability System (GAS).

**Structure**

- AIController should own BehaviorTree and Blackboard (or State Tree as alternative)
- Perception should have sight and damage senses configured
- BT should have clear states: Idle, Patrol, Chase, Attack, Flee
- Custom BT tasks/services/decorators should be C++ classes
- Enemy character should inherit from AARPGCharacterBase
- If using State Tree (5.7+): states map to BT subtrees, transitions replace decorators, ExecutionRuntimeData for persistent node data

**Quality**

- Blackboard keys should be typed (object, vector, bool), not all strings
- BT services should update blackboard, tasks should execute actions
- AI should lose interest after a timeout (not chase forever)
- Perception should have proper sight radius, angle, and age
- Spawn system should respect player proximity limits
- State Tree: use Re-Enter State behavior for looping states, Output Properties for live binding
- Difficulty scaling on enemies should not be stat multiplication alone: raising health, damage or spawn count is the cheap lever and it buys resistance, not engagement. Prefer scaling SKILL — traits that introduce a mechanic the player must actually answer (adds to kill, zones to leave, a counterable telegraph), better navigation and target selection, tighter precision. Power scaling is legitimate and often mandatory; the check is that a harder tier adds at least one new decision for the player, not just a longer fight
- An AI advantage that comes from machine speed (inhuman reaction time, actions per second, perfect tracking) is not difficulty, it is a different game. Cap those axes explicitly and tune within the cap — the same reason RTS AI is capped on actions per minute rather than left to run at machine rate

**Performance**

- BT tick interval should be > 0.1s for non-combat AI
- EQS queries should have reasonable item count limits
- Perception should use event-driven, not polling where possible
- Distant enemies should reduce update frequency
- Spawn system should use pooling for frequently spawned enemies
- State Tree Rewind Debugger integration for AI debugging without perf overhead

## Items & Inventory

Item definitions, instances, inventory component, equipment, consumables. Build first: Ability System (GAS).

**Structure**

- Item definition should be UPrimaryDataAsset (data-driven)
- Item instance should be a UObject wrapping the definition
- Inventory should be a UActorComponent with add/remove/find ops
- Equipment slots should use enum, not string keys
- Equip/unequip should flow through GAS effects

**Quality**

- Inventory should validate slot bounds and stack limits
- Equipment should apply/remove attribute modifiers correctly
- Item serialization should handle null definitions gracefully
- Consumable use should verify stack count > 0 before applying
- Affix rolling should use weighted random, not uniform

**Performance**

- Item icons should use TSoftObjectPtr for lazy loading
- Inventory search should have an index, not O(n) scan
- Equipment changes should batch attribute recalculation
- Item tooltips should cache formatted text

## Loot & Drops

Loot tables, drop rolling, world items, pickup system. Build first: Items & Inventory, Combat System.

**Structure**

- Loot tables should be data assets with weighted entries
- World items should be actors with mesh, nameplate, rarity beam
- Pickup should check inventory capacity before collecting
- Drop on death should be event-driven, not hardcoded in death flow
- Rarity tiers should drive visual feedback (beam color, nameplate)

**Quality**

- Weight normalization should handle zero-weight entries
- Loot table should support nested tables (table-in-table)
- World item should auto-destroy after timeout
- Pickup radius should use overlap, not continuous trace
- Drop positions should avoid overlap with other drops

**Performance**

- World items should pool mesh and widget components
- Loot rolling should not allocate during combat
- Nameplate widgets should be hidden when not in view
- Large loot drops should stagger spawn over multiple frames

## UI & HUD

HUD, health bars, ability cooldowns, inventory screen, menus. Build first: Ability System (GAS), Items & Inventory.

**Structure**

- Code-only HUD widgets should be pure-C++ UUserWidgets that build their tree in RebuildWidget() (not NativeConstruct) — a UPROPERTY(meta=(BindWidget)) member requires a companion WBP that cannot be authored from code
- Health/mana bars should bind to GAS attribute delegates
- Inventory screen should not duplicate inventory logic (use component)
- Floating damage numbers should use a widget pool
- Menus should handle input mode switching properly

**Quality**

- Attribute binding should use delegates, not polling in Tick
- UI should handle null/missing data gracefully (empty inventory, no abilities)
- Pause menu should actually pause the game (SetPaused)
- Settings should persist via UGameUserSettings
- Tooltips should show all relevant item/ability info

**Performance**

- Damage numbers should use widget pooling, not create/destroy
- Health bars should update on change, not every frame
- Inventory screen should not rebuild all slots on single item change
- Off-screen floating widgets should be collapsed, not just hidden

## Progression

XP, leveling, skill points, ability unlocks, attribute allocation. Build first: Ability System (GAS), Combat System.

**Structure**

- XP and Level should be GAS attributes
- XP curve should be a UCurveTable data asset
- Level-up should grant skill and attribute points
- Ability unlock should use GAS GrantAbility
- Attribute allocation should apply via permanent GE

**Quality**

- XP threshold check should handle multi-level-up (large XP grants)
- Carry-over XP should be preserved on level-up
- Attribute point allocation should be reversible (respec)
- Ability unlock prerequisites should be validated
- Hotbar assignment should persist across sessions
- Trait systems should keep a point-symmetric economy: advantages COST build points, disadvantages/drawbacks GRANT them back (opt-in difficulty is paid for), and quirks are 1-point flavor traits hooked into only one or two gameplay checks — high flavor per implementation cost. Faction standing should be modeled as paired ± reputation traits per faction (with spare capacity for factions added later), not one global karma scalar
- Perceived difficulty has four terms — player power (stats, gear, abilities), player skill (game knowledge plus raw mechanical skill), enemy power, and enemy skill — and only three of them are authorable. Player raw skill cannot be set, only estimated, so a curve that raises player power on a fixed schedule is assuming a skill-growth rate it never measures. A progression design should say which term each lever moves, and should offer a POWER route for players whose skill lags (repeatable content, catch-up gear) instead of assuming everyone tracks the intended line
- Progression should keep the player inside a flow CHANNEL, not on a flow line: below it the player is bored, above it frustrated, and both exit the game. Leave troughs between peaks — consecutive escalating challenges with no breathing room are exhausting even when every individual step is tuned correctly

**Performance**

- Level-up effects should not recalculate all attributes from scratch
- XP award should be batched if multiple enemies die simultaneously
- Ability UI refresh should be targeted, not full rebuild

## World & Levels

Level layout, zone transitions, spawning, boss encounters, hazards. Build first: Enemy AI, UI & HUD.

**Structure**

- Levels should use World Partition or level streaming
- Zone transitions should use streaming volumes or portal actors
- Spawn points should be data-driven (not hardcoded positions)
- Boss encounters should have dedicated trigger volumes
- Environmental hazards should use GAS effects for damage
- Large-scale content placement should use PCG (5.7 production-ready) — PCG graphs are DATA-flow not exec-flow; expose parameters + use PCG graph INSTANCES (the material/material-instance paradigm) rather than authoring a bespoke graph per variation; use runtime hierarchical generation for open worlds; filter on sampled landscape layer-weight attributes for biome-aware placement
- Encounters should come in two explicit types: ANCHORED (placed on/near a visible map feature — ruins, a vehicle, a camp, a body — may be a full group) and NON-ANCHORED (wandering a radius or spline). Keep non-anchored encounters to one or two creatures: large wandering groups tax pathing, read as a conga line, and ambush players into unfair wipes
- Outdoor maps must keep at least one point-of-interest landmark (mountain, tall structure, skybox fixture) visible from any playable position so players can orient themselves without opening the map

**Quality**

- NavMesh should cover all walkable areas
- Zone transitions should preserve player state
- Boss phases should use behavior tree states, not hardcoded sequences
- Hazard damage should respect invulnerability (dodge, etc.)
- Spawn density should scale with zone difficulty
- Set dressing should be believable, not just non-intersecting: props must rest ON a surface large enough to hold them (no large prop balanced on a small or thin one), nothing balanced on a prop with no flat top (cans, cables, handled containers), stack runs bounded (~3 unless the prop is a pallet/crate designed to tower), and props should carry small rotation variation — perfectly axis-aligned clutter reads as machine-placed
- Placed props should sit flush on their support (no floating gap, no interpenetration); piles and container fills should be physics-settled and baked rather than analytically positioned
- Dynamic difficulty adjustment must not tax competence: if live performance raises the challenge, the harder path has to pay better too, or the player is being penalised for playing well. And it must be either genuinely imperceptible or openly declared — a DDA the player half-notices becomes a system to game (dying deliberately to soften a fight), which is worse than either extreme
- Prefer PLAYER-CHOSEN challenge to system-imposed challenge: opt-in modifiers the player selects (harder affixes, self-applied debuffs) work even without extra reward, because the player authored the difficulty. The strongest shape is a hybrid — grade live performance on a scale, let the chosen difficulty setting lock a BAND on that scale with margin rather than a single value, and let bands OVERLAP across settings so a player doing well on a lower setting can meet the same live difficulty as one struggling on a higher one

**Performance**

- Level streaming should pre-load before player reaches transition
- Distant actors should be dormant
- Environmental VFX should use pooling
- NavMesh should not rebuild at runtime unless necessary
- Static-mesh poly budgets should match asset role (small props ~2-5k tris, large/hero props ~10-12k, characters ~20k) — flag over-dense generated/imported meshes that waste GPU + bloat memory
- High-poly static meshes should use Nanite; non-Nanite meshes need LODs. Generated/AI-imported meshes should have clean topology (no degenerate or hard-edge triangles that break shading)

## Save & Load

USaveGame, serialization, auto-save, save slots, versioning. Build first: Items & Inventory, Ability System (GAS).

**Structure**

- USaveGame should contain all persistent state fields
- Save/load should be centralized (not scattered per-system)
- Auto-save should trigger on significant events
- Save slots should support multiple saves + auto slot
- Save versioning should have migration path

**Quality**

- Item instances with affixes should serialize/deserialize correctly
- Save should capture ASC state (attributes, active effects)
- Load should validate data before applying (corrupt save protection)
- Auto-save should not freeze the game (async)
- Save slot metadata should include playtime, level, timestamp

**Performance**

- Save should use async writes (SaveGameToSlot is synchronous!)
- Large inventory should not cause save hitches
- Auto-save frequency should be throttled (not on every small change)
- Save file size should be monitored and compressed if needed

## Materials & Shaders

Master materials, material instances, Substrate shading (5.7+), material functions, post-process. Build first: 3D Models & Characters.

**Structure**

- Master material should use static switches for feature toggling
- Material instances should inherit from master, not duplicate
- Material functions should be reusable across materials
- Material Parameter Collections for global shared state
- Substrate (5.7+): check if Substrate Slab is used instead of legacy shading models

**Quality**

- Dynamic material instances should use UMaterialInstanceDynamic, not direct material edits
- TSoftObjectPtr for base material references (async loading)
- Substrate: unified material graph replaces separate Default Lit/Subsurface/Cloth shading models
- Texture parameters should have sensible defaults
- Material complexity should be monitored (instruction count)

**Performance**

- Material instances share compiled shaders — prefer over unique materials
- Static switches compile out unused features at cook time
- Avoid excessive texture samples (combine channels where possible)
- Post-process materials should use early-out for pixels outside effect area
- Substrate materials may have higher baseline cost — profile vs legacy

## Audio & Music

Sound cues, attenuation/spatialization, submix routing, VO and dialogue speech, voice assignment, audio asset licensing.

**Structure**

- Sound assets should be referenced as USoundBase/USoundCue soft references on data assets, never as hardcoded /Game/ path strings in C++
- Every speaker (NPC, player, narrator) must have a voice binding declared in data — a speaking character with no assigned voice is an unplayable line, and the binding belongs beside the character definition, not inside the dialogue node
- VO assets should be keyed off the same localization key as their subtitle, so a line, its caption and its audio cannot drift apart
- Attenuation and concurrency settings belong on shared USoundAttenuation/USoundConcurrency assets, not duplicated per emitter
- Submixes should be split by category (music / SFX / ambient / voice) so voice can be ducked and volume-controlled independently
- Generated or cloned speech must record BOTH licence axes on the asset: the model weights' licence AND the provenance of the reference voice sample. A permissively-licensed model does not make a cloned voice redistributable — the voice inherits the terms of whatever produced the reference clip, and an "Apache weights" claim says nothing about the sample they were conditioned on

**Quality**

- Voice-cloning reference samples must have a recorded, redistributable source; a sample generated by a commercial TTS service carries that service's terms into every clip cloned from it, regardless of the local model's licence
- Non-commercial model licences (CC-BY-NC, research-only, CPML) must be flagged as unshippable rather than silently used — the licence is a property of the shipped audio, not of the dev-time convenience
- A declared VO/SoundCue asset path must correspond to audio that is actually produced; a step that emits VO *text* while declaring SoundCue assets is claiming a deliverable it did not create
- Dialogue audio should stream rather than fully load, and one-shot barks should not block on a synchronous load
- Runtime-generated speech needs a stated latency budget and a fallback: if generation exceeds the budget, the line should degrade to subtitle-only rather than leaving the NPC mute
- Speech generated at runtime must be pipelined at sentence granularity (begin synthesis on the first complete sentence rather than waiting for the full response) or the perceived latency is the sum of both models, not the larger of them
- Audio must not be the only channel for gameplay-critical information (accessibility): every audio cue that gates progress needs a visual counterpart

**Performance**

- Concurrency limits should cap simultaneous voices per category so a crowd cannot exhaust the voice pool
- Distant or inaudible emitters should be virtualized rather than rendered
- Large VO banks should be soft-referenced and loaded per-scene, not resident for the whole game
- Audio components on pooled or frequently spawned actors should be reused, not created per spawn
- Compressed formats and appropriate sample rates should be used for VO; full-rate uncompressed speech is a common package-size regression

## AI / NPC Behavior

AI controllers, behavior trees, State Trees (5.7+), perception, EQS, group coordination.

**Structure**

- AIController should own BehaviorTree/Blackboard or State Tree
- Custom BT nodes should be C++ classes
- Perception senses should be configured per AI archetype
- EQS queries should be data assets, not hardcoded
- State Tree (5.7+): hierarchical states with ExecutionRuntimeData for persistent node data

**Quality**

- Blackboard keys should be typed, not all strings
- AI should have proper state transitions (idle, alert, combat, flee)
- Perception should have proper sight radius, angle, and age settings
- State Tree: Re-Enter State behavior for looping, Output Properties for live binding
- Group AI should coordinate without tight coupling between agents
- Melee group attacks should use a positional reservation/attack-slot system owned by the TARGET: sized slot counts per creature (man-sized ~4, large 8-16, whatever fits the silhouette), request→offer→confirm-or-timeout lifecycle, adjoining-slot requests for large attackers (with reseat asks to smaller holders), and mass-cancel of all reservations when the target dies, jumps, teleports, or takes flight (melee holders fall back to ranged or retarget)

**Performance**

- BT tick interval should be > 0.1s for non-combat AI
- EQS should have reasonable item count limits
- Perception should be event-driven where possible
- Distant AI should reduce update frequency
- State Tree Rewind Debugger for perf-safe debugging

## Dialogue & Quests

Dialogue trees, quest definitions, multi-solution quests, skill checks, quest state tracking.

**Structure**

- Dialogue trees should be data-driven assets (DataTable/DataAsset), not hardcoded strings
- Quest definitions should separate objectives, state, and rewards (data) from quest logic (code)
- Skill/attribute checks in dialogue should read GAS attributes, not parallel stat copies
- Quest state should live in a central QuestSubsystem, queryable by dialogue conditions
- Dialogue conditions and consequences should be declarative (condition/effect entries), enabling systemic reuse across NPCs

**Quality**

- No one-shot dialog solutions: a dialog quest resolution must NOT collapse to a single skill-gated line ("speech high enough → click → done"). It should be multi-stage — unlocked by information or items gathered elsewhere through OTHER skills (documents from a locked safe, a secret learned from a third NPC, a bribe funded by a side quest) so several build types participate before the final conversation
- Playthrough-build solution coverage: every main story quest beat (pickup, objectives, turn-in) must be completable by ALL supported playthrough builds (combat, stealth, talk); side quests may support fewer, but coverage must stay balanced across builds — flag when one build's solution share is disproportionately low
- Skill-check outcomes should be roll-or-threshold by explicit design, and failed checks should route to an alternative path, not a dead end
- Quest gating items/NPCs must be reachable without forced combat when a talk/stealth path is claimed
- NPC lines must be consistent with world state: an NPC should reference a fact only when the world state says that fact is established and known to them, and must never assert a fact that contradicts world state. Each speaker needs a bounded knowledge set (what they know, what they cannot know) — an NPC who volunteers a secret they were never told is the same defect as one who denies an event the player just completed
- Facts shared between speakers must agree: when two NPCs both reference the same world event, their accounts must not contradict each other in detail or in tense, and a fact retracted by world state must stop being spoken by everyone
- Generated or templated dialogue must be grounded in named world-state entries rather than invented detail — a line that introduces a place, faction or character absent from the world data is unverifiable content, and should fail rather than pass as flavour

**Performance**

- Dialogue assets should be soft-referenced and loaded on conversation start
- Quest state queries from dialogue conditions should be O(1) lookups, not scans
- Long dialogue trees should not instantiate all nodes up front

## Polish & Debug

Logging, debug tools, object pooling, tick optimization, async loading. Build first: Combat System, World & Levels.

**Structure**

- Each system should have its own log category
- Debug commands should be registered via UCheatManager
- Object pooling should use a generic pool component
- Async loading should use FStreamableManager, not LoadObject

**Quality**

- Log categories should use DECLARE_LOG_CATEGORY_EXTERN/DEFINE_LOG_CATEGORY
- Debug draw should be conditional on WITH_EDITOR or debug build
- Pool should handle spawn/despawn lifecycle correctly
- Async loads should have proper callbacks and error handling

**Performance**

- Tick should be disabled on actors that don't need it
- Distant actors should use reduced tick frequency
- Pooled objects should truly reset state on return to pool
- TSoftObjectPtr should be used for heavy assets (meshes, textures, sounds)

## Assets made in the editor

| System | Asset | Kind | What it is |
|---|---|---|---|
| Character & Movement | `BP_ARPGPlayerCharacter` | Other | Blueprint subclass of the C++ player character used as DefaultPawn |
| Character & Movement | `IMC_Default` | InputMappingContext | Input Mapping Context added to the Enhanced Input subsystem on possess |
| Character & Movement | `BP_ARPGGameMode` | GameMode | GameMode with DefaultPawnClass / PlayerControllerClass / HUDClass set |
| Animation System | `ABP_ARPGCharacter` | AnimBlueprint | Animation Blueprint reparented to the C++ UARPGAnimInstance; AnimGraph cannot be authored from code |
| Combat System | `DT_DamageTypes` | DataTable | Damage/type rows referenced by the damage execution |
| Combat System | `AM_MeleeCombo` | Other | Combo montage — montage shell is automatable, section timing is editor work |
| Enemy AI | `BT_Enemy` | BehaviorTree | Behavior Tree graph (Idle/Patrol/Chase/Attack) — graph cannot be authored from code |
| Enemy AI | `BB_Enemy` | Other | Blackboard asset with typed keys consumed by the BT |
| Loot & Drops | `DT_LootTable` | DataTable | Weighted loot entries |
| UI & HUD | `WBP_ARPGHUD` | WidgetBlueprint | UMG widget bound to the C++ HUD base via BindWidget — requires a WBP asset |
| Progression | `DT_XPCurve` | DataTable | XP-per-level curve table |
| Animations | `ABP_Character` | AnimBlueprint | Animation Blueprint over the C++ AnimInstance base |
| Materials & Shaders | `M_Master` | Material | Master material graph with static-switch parameters |
| UI / HUD | `WBP_HUD` | WidgetBlueprint | UMG overlay for the AHUD subclass |
| AI / NPC Behavior | `BT_Default` | BehaviorTree | Behavior Tree graph for the AI controller |
| Input Handling | `IMC_Default` | InputMappingContext | Input Mapping Context with the action bindings |
| Material Lab | `M_LabMaster` | Material | Master material authored in the lab |

## Assets that ship with the engine or the PoF project

| Path | Kind | What it is | From |
|---|---|---|---|
| `/MoverTests/Characters/Mannequins/Meshes/SKM_Manny` | SkeletalMesh | Rigged player mannequin (UE 5.7 MoverTests plugin). No download — enable the plugin. | MoverTests plugin |
| `/MoverTests/Characters/Mannequins/Meshes/SKM_Manny_Simple` | SkeletalMesh | Simplified mannequin used for the enemy in the vertical slice. | MoverTests plugin |
| `/MoverTests/Characters/Mannequins/Meshes/SK_Mannequin` | Skeleton | Target skeleton for Mixamo retargeting (mixamo_pipeline.py default). | MoverTests plugin |
| `/MoverTests/Characters/Mannequins/Animations/ABP_Manny` | AnimBlueprint | Ready-made locomotion AnimBP (idle/walk/run) — avoids the AnimBP-authoring wall. Generated class: ABP_Manny_C. | MoverTests plugin |
| `/MoverTests/Characters/Mannequins/Materials/Instances/Manny/MI_Manny_01` | MaterialInstance | Default mannequin material instance (player). | MoverTests plugin |
| `/MoverTests/Characters/Mannequins/Materials/Instances/Manny/MI_Manny_02` | MaterialInstance | Alternate mannequin MI — TOO SUBTLE for visual enemy distinction; prefer M_EnemyRed. | MoverTests plugin |
| `/Game/VerticalSlice/M_EnemyRed` | Material | Strong-red enemy material (base + emissive) — the enemy-distinction default, clearly distinct from the silver player mannequin. | project |
| `/Game/Characters/Mannequins/ (ThirdPerson template — only if migrated)` | SkeletalMesh + AnimBlueprint | FALLBACK only: the ACharacter-based ThirdPerson mannequin + ABP_Manny/ABP_Quinn, to migrate into /Game/Characters/ if MoverTests ABP_Manny is ever found Mover-coupled. Documented, not the default. | ThirdPerson template |
| `/Script/PoF.ARPGItemDefinition` | C++ Class (UARPGItemDefinition) | Base data-asset class for items — author instances under /Game/Items/. | project |
| `/Script/PoF.ARPGLootTable` | C++ Class (UARPGLootTable) | Base data-asset class for weighted loot tables — author instances under /Game/Loot/. | project |
| `/Script/PoF.ARPGEnemyCharacter` | C++ Class (AARPGEnemyCharacter) | Base C++ class for enemy archetypes — subclass via Blueprint under /Game/Enemies/. | project |
| `/Script/PoF.ARPGDamageExecution` | C++ Class (UARPGDamageExecution) | GE damage execution calc — used by GE_Damage. Combat-Map wiring connects abilities → this execution. | project |
| `/Script/PoF.ARPGCodeWidgetBase` | C++ Class (UARPGCodeWidgetBase) | Pure-C++ UMG widget parent (no BindWidget; build tree in RebuildWidget). All Screen Flow widgets extend this. | project |
| `/Game/Maps/` | Content path | Root for zone .umap assets authored by Zone Map recipes (extends build_arena.py / build_procgen_dungeon.py). | project |
| `/MoverTests/Characters/Mannequins/Meshes/SK_Mannequin` | Skeleton | Target skeleton for Mixamo retargeting (mixamo_pipeline.py default). State Graph recipes retarget onto this. | MoverTests plugin |
