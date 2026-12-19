# Animation: headless asset creation, Mixamo import, AnimBP, montages, notifies, combos

Harvested from the legacy animations and models modules (`src/components/modules/content/animations/**`, `models/**`). Sources are
cited at commit `4c2bf1b4f`. `CN/` = `src/components/modules/content/animations/`.

Another builder in this run moved some of these files, so the paths below are the ones at `4c2bf1b4f`. Recover a file with
`git show 4c2bf1b4f:<path>`.

The live animation checklist prompt builder is `src/lib/prompts/animation-checklist.ts`, and the module checklist is in
`src/lib/module-registry.ts`. This page keeps what only the legacy views held.

Tags: **[UE]** UE5-specific, **[N]** engine-neutral.

## Creating assets headless (verified on UE 5.7.3, not re-verified on 5.8)

1. **[UE] `UAnimAssetCommandlet`.** Run it as `-run=AnimAsset -nopause -unattended -nosplash`. It created 8 assets in about 0.06 s:
   - BS1D_Locomotion (Speed 0-600, GridNum = 2)
   - AM_MeleeCombo (Attack1 → 2 → 3, chained through `NextSectionName`)
   - four AM_Dodge_* directions
   - AM_HitReact
   - AM_Death

   (`CN/AnimationChecklist/constants.ts:16-24`)
2. **[UE] Pitfall: you cannot set BlendSpace1D parameters directly.** `UBlendSpace1D::GetBlendParameter()` returns const, and
   `BlendParameters[3]` is protected. Set them through reflection: `FindPropertyByName("BlendParameters")` and
   `ContainerPtrToValuePtr<FBlendParameter>`. (`:33-43`)
3. **[UE] Montage creation.** Create it with `NewObject<UAnimMontage>(…, RF_Public | RF_Standalone)` and set
   `SlotAnimTracks[0].SlotName = "DefaultSlot"`. Rename the first CompositeSection, then add the others with `SetTime()`. (`:45-49`)
4. **[UE] Pitfall: `UPackage::SavePackage` returns `bool` in 5.7.3,** so do not use `FSavePackageResultStruct`. Create the folder
   first with `IPlatformFile::CreateDirectoryTree`. (`:51-54`)
5. **[UE] Editor module dependencies.** The editor module (Type: Editor) needs Core, CoreUObject, Engine, UnrealEd, the runtime
   module, AssetTools, ContentBrowser and Niagara. (`:30-32`)

## Mixamo import and retargeting

6. **[N] Download settings.** (`:74-80`, `CN/MixamoImport.tsx:24-26`)
   - FBX Binary at 30 FPS.
   - Download the first clip "With Skin"; that file creates the Skeleton. Download every later clip "Without Skin".
   - Tick "In Place" for idle, walk and run. Keep root motion for attacks and dodges.
   - Bulk downloaders are unofficial and can hit HTTP 429 rate limits.
7. **[UE] After FBX import, check the bone names.** They should read "Hips", not "mixamorig:Hips". Import animations with Import
   Mesh off, against the same Skeleton. To retarget, run IK Retargeter `auto_map_chains(FUZZY)`, then
   `IKRetargetBatchOperation.duplicate_and_retarget()`. (`:96-98`)
8. **[UE] Root motion.** In-place locomotion takes its motion from `CharacterMovementComponent`. For attacks and dodges that move the
   root, use `RootMotionGeneratorOp` to extract root motion from the hip bone. (`:99`)
9. **[UE] What needs the editor.** In UE 5.7, notifies on montage timelines (ComboWindow, HitDetection, SpawnVFX, PlaySound) and the
   AnimBP state-machine graph could not be authored headless. (`:104,121`)
10. **[N] The blend-space speeds disagree between steps:** Idle/Walk/Run is 0/200/600 at `:100` but 0/150/375 at `:136`. Choose
    one set before reusing either.

## AnimBP and montage runtime

11. **[UE] AnimInstance.** Cache the character and its movement component in `NativeInitializeAnimation`. In
    `NativeUpdateAnimation`, set Speed (lateral velocity), Direction (`CalculateDirection`) and IsInAir (`IsFalling`). (`:127-131`)
12. **[UE] Air transitions.** (`:139-145`)
    - JumpStart → Falling when `GetRelevantAnimTimeRemaining < 0.1`.
    - Falling → Landing when `!IsInAir`.
    - Landing → Locomotion when the time remaining is under 0.2.
13. **[UE] Montage manager.** (`:157,166-196`)
    - `PlayMontage(Montage, Rate, Section)` with priorities, `OnMontageEnded` and `OnMontageBlendingOut` delegates, and
      `TSoftObjectPtr` references.
    - Advance a combo with `Montage_JumpToSection` inside the combo window. ComboWindowDuration defaults to 0.4.
    - Dodge uses root motion and a `State.Invulnerable` tag that notifies apply.
    - The hit-react direction comes from a dot product with the character's forward vector.
    - Death disables input, then blends to ragdoll after the montage.
14. **[UE] Notifies.** (`:207-247`)
    - `UAnimNotifyState_ComboWindow` sets `State.ComboWindow`, with `bResetComboOnEnd = true`.
    - HitDetection sweeps `weapon_start` → `weapon_end` at radius 20 and dedupes hits with a TSet.
    - FootStep traces down from `foot_l` / `foot_r` and picks a sound from `TMap<EPhysicalSurface, USoundBase*>`.
    - SpawnVFX spawns a Niagara system at a socket.
    - PlaySound calls `SpawnSoundAtLocation`.
15. **[UE] Default combat state priorities.** Lower numbers are checked first: Death 0, HitReact 1, Dodging 2, Attacking 3,
    Locomotion 4 (the default). (`CN/StateMachineEditor/constants.ts:54-73`)
    - Attack → Locomotion requires `!bIsFullBodyMontage`.
    - A dodge can cancel attack recovery.
    - An attack can interrupt a dodge only with `bCanInterruptDodge`.
16. **[UE] AnimInstance flag vocabulary:** bIsAttacking, bIsDodging, bIsHitReacting, bIsDead, bIsInAir, bIsSprinting,
    bIsFullBodyMontage, bIsComboWindowOpen, bCanInterruptDodge, bIsAttackRecovery, bHitReactInterrupt, bDodgeCancelsAttack,
    bIsUpperBodyAction, bIsAnyMontageActive, bShouldMove, bIsUsingRootMotion. (`constants.ts:20-37`)
17. **[UE] Generated update order.** Evaluate states in ascending priority, so the highest priority wins and the fallback is checked
    last. Compound rules become derived transition flags. (`CN/StateMachineEditor/codegen.ts:39-48,65-74`)
18. **[N] Locomotion template.** (`CN/AnimationStateMachine/constants.ts:5-32`)
    - Idle → Walk when Speed > 0.
    - Walk → Run when Speed passes the threshold.
    - Jump → Fall when VelZ < 0.
    - Fall → Land when `!IsInAir`.
    - Land → Idle when AnimTime < 0.2.

## Combo design numbers (`CN/AIComboChoreographer/`)

19. **[N] Hit templates.** (`constants.ts:4-13`)

| Hit | Duration s | Damage | Root motion uu | Motion warp |
|---|---|---|---|---|
| light | 0.40 | 20 | 30 | no |
| medium | 0.50 | 35 | 50 | no |
| heavy | 0.70 | 60 | 85 | yes |
| sweep | 0.55 | 30 | 40 | no |
| thrust | 0.45 | 40 | 100 | yes |
| slam | 0.80 | 75 | 60 | yes |
| uppercut | 0.50 | 45 | 35 | yes |
| spin | 0.60 | 40 | 20 | no |

    The hit window opens at 0.10-0.30 of the duration. The combo window opens at 0.50-0.65.
20. **[N] Timing rules.** (`CN/AIComboChoreographer/helpers.ts:82-127`, `CN/AIComboChoreographer/constants.ts:57`)
    - Motion-warp window = hit window widened by 0.05 on each side.
    - Variation jitter: duration ±7.5 %, damage ±10 %, root motion ±15 %.
    - Window seconds = fraction × section duration.
    - Window order: MotionWarp, ComboWindow, HitDetection, SpawnVFX.
21. **[N] Blender NLA preview.** One 30-frame strip per state (1 s at 30 FPS). State i covers frames [i·30 + 1, (i+1)·30].
    (`CN/shared/state-machine-shared.ts:37`)

## Models

22. **[UE] Import pipeline order:** Import → Mesh/Nanite → Materials and UVs → LOD → Collision → Validation.
    (`src/components/modules/content/models/AssetPipelineDiagram.tsx:45-50`)
23. **[N] Prefer declared references to inferred ones.** Build asset dependency edges from UE's declared references (the bridge
    manifest) before falling back to name matching. Tag every edge `declared` or `inferred`.
    (`models/AssetInventory/useAssetInventory.ts:61-62`)
