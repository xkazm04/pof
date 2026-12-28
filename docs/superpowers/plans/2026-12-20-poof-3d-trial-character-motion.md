# Poof 3D Trial — Character Motion Phase Implementation Plan

> **Retired 2026-12-22.** Poof's own 3D engine was removed in favour of Godot; this document is history. See "No 3D engine" in `docs/architecture/standard.md`.

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Prove that Poof can generate a character's body and movement itself. The test is one owned, code-built
miller who convincingly struggles with a sack in the lit pilot street, reacts when the player interrupts, survives
variations, is reused by a second character, and can be given an action nobody anticipated by an agent who writes
only action data.

**Architecture:**
- Two new browser-safe packages:
  - `engine-character` generates a fixed-topology, parameterised human body with its weights, face, hands, garments
    and costume template.
  - `engine-motion` implements the spec's motion contract (`advanceMotion`, `samplePose`, `inspectPose`) with curves,
    solvers, a biomechanical gait, a step planner and an action language of beats, contacts, object support and
    interruption permissions.
- The render boundary gains skinning as an additive capability: a `skin1` mesh layout and a pose batch. The CPU
  reference and the owned renderer implement it; PlayCanvas and the kernel declare it unsupported.
- A film harness renders deterministic performances in the pilot street to video, contact sheets and metrics.

**Tech Stack:** TypeScript (erasable, ESM, Node 24), vitest, WebGL2 + WebGPU (owned renderer), Playwright for
capture, ffmpeg (`C:/ffmpeg/bin/ffmpeg`) for video, Codex image_gen for costume paint only.

**Spec:**
- `docs/superpowers/specs/2026-12-18-poof-3d-engine-trial-design.md`, §6.8 Motion and §6.9 Agent surfaces.
- The binding design for this phase is the dialogue in
  `C:/Users/kazda/Documents/Obsidian/pof/Spark/ideas/poof-3d-engine-dialogue/`, rounds 11 and 12:
  - `22-claude-round11-characters.md` and `23-astra-round11-characters.md`;
  - `24-claude-round12-owned-motion.md` and `25-astra-round12-owned-motion.md`.
- Round 12 (file 25) wins where the two rounds differ. The owner's decisions below win over both.

**Owner decisions (2026-12-20, binding):**
- **No third-party movement or bodies.** No library bodies, no clip libraries and no motion capture data: "We do most
  of the trial because we cannot freely animate characters. Using assets would lock us to movement we again don't
  have under control."
- **No paid packs.**
- **Astra's experiment shape:** the miller lifts and carries; the player interrupts mid-lift and mid-carry; three
  variations (sack moved 20 cm, body 10 % taller, walk 15 % faster); a second character reusing the actions; a stop
  test.
- **World work is paused.** Phase 3 stops mid Task 12 (ledger
  `.superpowers/sdd/2026-12-20-poof-3d-trial-phase3-looks/progress.md`, section "PHASE 3 PAUSED").

## Owner checkpoints

The owner judges motion by eye and may abort the project at any checkpoint. Each one stops the plan until the owner
answers:

1. **After Task 4:** the capsule figure walking, turning, stopping and doing a rough lift (MP4s).
2. **After Task 6:** turnarounds of the bare generated body in rest, grip and carry poses.
3. **After Task 11:** the first skinned walk in the lit street.
4. **Task 15:** the full performances.

The directing session copies every video to the Obsidian dialogue folder `img/character/` and gives the owner full
paths.

## Global Constraints

- **Code conventions:**
  - ESM, erasable TypeScript only. Relative imports carry `.ts`.
  - Optional keys are omitted, never `null`.
  - `engine-character`, `engine-motion` and everything in `src/` or `harness/` of browser packages import no
    `node:*`. Node-only code lives in `cli`/`*Node.ts` files, as in the existing packages.
  - Right-handed, Y up, metres, seconds. The character faces +Z in its own frame and its left is +X (as
    `mannequinPoses.ts`). Joint angles in data are degrees; quaternions inside are `[x, y, z, w]`.
- **Simulation:** 60 ticks per second. Motion is deterministic, and the same inputs give byte-identical
  `MotionState` and pose. `samplePose` is pure: sampling never advances a spring, an action or a contact.
- **An absent figure is `'unmeasured'`, never zero.**
- **Gate:** `npm run check:standard` stays green and near its current time. GPU tests run under `POF_TRIAL_GPU=1`
  and world tests under `POF_TRIAL_WORLD=1`.
- **Banned in every lane:**
  - No Python in any form, no Blender, no modelling application.
  - No downloaded or purchased body, clip, motion capture or animation data.
  - No local motion-generating model in this phase.
  - Biomechanics enters only as published numbers in code, with the source named in a comment.
- **Codex image_gen** paints costume textures only, on our own template. The directing session runs it.
- **Character budget (proposed targets, measured and reported, not hard limits):**
  - 20,000–35,000 dressed triangles;
  - at most 128 skinned joints;
  - four influences per vertex;
  - 2–4 material groups;
  - a 1,024² costume texture (one 2,048² comparison);
  - a 512² face texture.
- **Skinning:** linear blend skinning in this phase, with the authoring contract independent of the skinning
  arithmetic. Dual quaternion skinning is at most an isolated comparison in Task 14.
- **Boundary:** skinning is additive. `BOUNDARY_VERSION` stays 3. No existing codec changes its bytes, every
  existing conformance step still passes on every executor, and unlit and lit frames without actors are
  byte-identical to before this phase on the owned renderer.
- **Untouched:**
  - the control world `C:/Users/kazda/kiro/poof-trial-world/trial-1km`, never modified or re-cooked;
  - the paused phase 3 task list;
  - PlayCanvas and kernel drawing code (they declare the capability false; nothing else).
- **The stage:** the pilot world `C:/Users/kazda/kiro/poof-trial-world/pilot-r2`, read-only. It has two known cook
  defects (a coloured windmill tower; mint and cyan ground strips). Cameras avoid them where possible, and reviewers
  are told the environment is not under review.
- **Git:**
  - Commit on `master` per path, never push.
  - Never `git stash`, `add -A`, `commit -a`, `reset --hard`, `--amend` or `--no-verify`.
  - Never create a git worktree and never link `node_modules`.
  - Lanes do not edit `.claude/fleet-memory.md`.
- **Disk:** check `df -h /c` before any run that writes more than 1 GB. Film frames are written to the scratchpad and
  deleted after encoding; only videos, contact sheets and reports are kept.
- **Docs:** `docs/architecture/standard.md` and `standard/README.md` move with the code. A lane writes the doc text
  in its report and the directing session applies it.

## Review Focus

1. **Quaternion hemisphere flips when blending or interpolating** across beats and transitions. Expected: no
   180-degree spin, and pop detection catches it. Pinned in Task 2.
2. **An IK target at exactly full reach, beyond reach, or at the shoulder itself.** Expected: no NaN and no
   hyperextension; a `GRIP_UNREACHABLE` or `REACH_DEGENERATE` diagnostic with the shortfall. Pinned in Task 3.
3. **An interruption arriving on the exact tick of a beat boundary, or twice in a row.** Expected: a deterministic
   permission decision and grip kept; the second interruption is merged, not restarted. Pinned in Task 5.
4. **A raised arm or carried sack leaving the rest-pose bounds.** Expected: no culling or shadow loss; bounds come from
   the posed skeleton plus the skin's largest offset. Pinned in Tasks 9 and 10.
5. **A pose batch with NaN or infinite matrices, a joint count above the mesh's, or a palette for a destroyed
   handle.** Expected: refused by name, previous pose kept, nothing drawn garbled. Pinned in Task 9.

---

## File structure

```
standard/packages/engine-motion/            (new; browser-safe)
  src/rig.ts            HUMANOID_RIG: joints, parents, limits, sockets, landmarks; rigFor(measurements)
  src/quat.ts           quaternion and transform maths (hemisphere-safe slerp, swing-twist)
  src/pose.ts           Pose, forward kinematics, world transforms, palette
  src/curves.ts         timing curves: 'through' and 'stop' keys, per-region offsets
  src/spring.ts         one deterministic damped spring
  src/solvers.ts        two-bone IK, spine/neck look distribution, grip, limits, reach check
  src/balance.ts        support region, extrapolated centre of mass, pelvis adjustment
  src/gait.ts           biomechanical walk generator
  src/steps.ts          step planner, foot locking, release and recovery steps
  src/actions.ts        action language types, validator, compiler to tracks
  src/objects.ts        carried object support state machine and trajectory
  src/attention.ts      gaze, interruption permissions per body region
  src/motion.ts         MotionState, advanceMotion, samplePose (the contract)
  src/inspect.ts        inspectPose and the mechanical metrics
  src/previewNode.ts    capsule figure for early previews (flat rasteriser; Node only, not exported by index.ts)
standard/packages/engine-character/         (new; browser-safe)
  src/measurements.ts   BodyMeasurements; MILLER, APPRENTICE; scale variations
  src/topology.ts       the fixed ring topology and its patches
  src/body.ts           buildBody(measurements, rig) -> SkinnedMesh
  src/head.ts           head, face loops, eyes, facial joints
  src/hands.ts          five-finger hands and grip shapes
  src/garments.ts       smock, trousers, apron (with secondary joints), boots, cap
  src/weights.ts        generated weights, smoothing, normalisation to four
  src/subdivide.ts      one level of smoothing subdivision preserving labels and weights
  src/costumeTemplate.ts sewing pattern islands from garment UVs; reuse of costumes.ts validation
  src/skinnedMesh.ts    SkinnedMesh type and encoding to the skin1 layout
standard/packages/engine-render3d/src/skinning.ts  (new) skin1 layout, PoseBatch, codec, rules, CPU skinning maths
standard/packages/engine-exec-cpu/src/skin*.ts     CPU reference skinning in colour, depth, id
standard/packages/engine-exec-poof/src/{gl,gpu}/skin*.ts  GPU skinning in every pass
standard/packages/engine-stream/src/actors.ts      actors in the world runtime (reserved handles, poses, light samples)
standard/packages/engine-trial/src/character*.ts   `trial:character` commands: preview, film, metrics, review
standard/packages/engine-trial/harness/stage.*     the film page
standard/trials/character/                         scenarios, cameras, review protocol, committed reports
```

---

### Task 1: The rig and the two packages

**Lane:** motion.

**Files:**
- Create the `engine-motion` and `engine-character` package scaffolds: `package.json`, `src/index.ts`, `test/` and an
  entry in `standard/vitest.config.ts` as the other packages have.
- Create `engine-motion/src/rig.ts`, `engine-motion/src/quat.ts` and `engine-character/src/measurements.ts`.
- Test: `engine-motion/test/rig.test.ts` and `engine-character/test/measurements.test.ts`.

**Interfaces:**
- Produces:
  - `HUMANOID_RIG: Rig`, with `Rig = { joints: readonly JointDef[] }` and
    `JointDef = { name: JointName; parent: JointName | null; limits: JointLimits; deforms: boolean }`.
  - `rigFor(m: BodyMeasurements): RigInstance`, giving rest local transforms, inverse binds, sockets and landmarks.
  - `JOINT_NAMES`, `SOCKETS` and `LANDMARKS`.
  - `BodyMeasurements`, with the presets `MILLER`, `APPRENTICE` and `scaled(m, factor)`.

- [ ] **Step 1: Write the rig test.**
  - The joint list is exactly the following 71 names in this order (`.l`/`.r` pairs):
    - `root`, `pelvis`, `spine1`, `spine2`, `chest`, `neck`, `head`;
    - `jaw`, `eye.l`, `eye.r`, `lid.l`, `lid.r`, `brow.l`, `brow.r`, `mouth.l`, `mouth.r`, `cheek.l`, `cheek.r`;
    - per side: `clavicle`, `upperarm`, `upperarm.twist`, `forearm`, `forearm.twist`, `hand`;
    - per side: `thumb1-3`, `index1-3`, `middle1-3`, `ring1-3`, `pinky1-3`;
    - per side: `thigh`, `shin`, `foot`, `toe`;
    - `apron.l`, `apron.r`, `apron.back`.
  - Every non-root joint has a parent earlier in the list. `root` does not deform; the other 70 do, which is ≤ 128.
  - `rigFor(MILLER)` stands with the soles on y = 0. Pelvis height, arm length and leg length are within 1 mm of the
    measurements.
  - Limits hold the anatomical ranges stated in `rig.ts` with a named source, for example knee flex 0..150°, elbow
    0..150° and no hyperextension.
- [ ] **Step 2: Run it; expect FAIL** (`npx vitest run --config standard/vitest.config.ts packages/engine-motion/test/rig.test.ts`).
- [ ] **Step 3: Implement.**
  - `quat.ts`: multiply, normalise, hemisphere-safe slerp (dot < 0 negates one side), swing-twist decomposition,
    and 4x3 affine matrices (12 floats, column-major rotation then translation).
  - `rig.ts`: the rest skeleton derived from measurements. Joint positions come from published segment-length
    ratios, with the source named in a comment.
  - `measurements.ts`:
    - `MILLER` is stocky and about 1.72 m, with a head 8 % above adult proportion, broad hands and a heavy waist.
    - `APPRENTICE` is lean and about 1.66 m, with longer limbs.
    - `scaled(m, 1.1)` gives the 10 % variation.
- [ ] **Step 4: Run; expect PASS.**
- [ ] **Step 5: Commit** both packages by path.

### Task 2: Pose core: kinematics, curves, spring, state

**Lane:** motion.

**Files:**
- Create `engine-motion/src/pose.ts`, `curves.ts`, `spring.ts` and `motion.ts` (a skeleton of the contract), and
  `previewNode.ts`.
- Test: `test/pose.test.ts`, `test/curves.test.ts`, `test/spring.test.ts` and `test/motion.test.ts`.

**Interfaces:**
- Consumes Task 1.
- Produces:
  - `Pose = { root: Transform; local: Float32Array }`, 4 floats per joint, in rig order.
  - `worldTransforms(pose, rig): Float32Array` and `palette(pose, rig): Float32Array`, 12 floats per deforming joint:
    world × inverse bind.
  - `Curve` with keys `{ t: number; value: number[]; kind: 'stop' | 'through'; ease?: [number, number] }` and
    `sampleCurve(c, t)`.
  - `springStep(s: SpringState, target, dt, p: { frequency: number; damping: number }): SpringState`.
  - `MotionState` (serialisable; `structuredClone` round-trips) and `advanceMotion` / `samplePose` signatures exactly
    as spec §6.8.
  - `previewFrames(poses, rig): RawImage[]`, which draws capsules per bone with the flat rasteriser.

- [ ] **Step 1: Tests.**
  - Forward kinematics of the rest pose reproduces `rigFor` positions. The palette of the rest pose is identity
    within 1e-6.
  - **Hemisphere case:** interpolating between `q` and `-q` gives `q` throughout, with no spin.
  - **A `through` key:** speed at the key is greater than 0 and continuous within 1 % either side.
  - **A `stop` key:** speed at the key is 0.
  - **Per-region offsets:** a chest track offset by 6 ticks reaches its value 6 ticks after the pelvis track.
  - **The spring:**
    - at frequency 2 Hz and damping 1 it settles within 1 % in under 0.6 s with no overshoot;
    - damping 0.5 overshoots;
    - 600 steps are bit-identical across two runs.
  - **Purity:** `samplePose(state, 0.5, rig)` called twice leaves `state` byte-identical (deep-equal and
    `structuredClone`).
- [ ] **Step 2: Run; expect FAIL.**
- [ ] **Step 3: Implement.**
  - Curves are cubic Hermite with tangents from neighbours. A `stop` key zeroes its tangent; `ease` scales the
    tangents.
  - The spring is semi-implicit Euler at the tick rate.
  - `previewNode.ts` uses `engine-cook`'s `rasterize`. It is the only file of `engine-motion` that may depend on
    `engine-cook`, and it stays out of `index.ts`'s browser exports.
- [ ] **Step 4: Run; expect PASS.**
- [ ] **Step 5: Commit.**

### Task 3: Solvers and balance

**Lane:** motion.

**Files:**
- Create `engine-motion/src/solvers.ts` and `balance.ts`.
- Test: `test/solvers.test.ts` and `test/balance.test.ts`.

**Interfaces:**
- Produces:
  - `solveTwoBone(pose, rig, chain: 'arm.l' | 'arm.r' | 'leg.l' | 'leg.r', target: Vec3, pole: Vec3): { pose; residual: number; diagnostic?: Diagnostic }`.
  - `distributeLook(pose, rig, target, weights: { eyes; head; neck; chest }): Pose`.
  - `checkReach(pose, rig, socket: SocketName, target): { reachable: boolean; shortfall: number }`.
  - `clampLimits(pose, rig): { pose; violations: LimitViolation[] }`.
  - `supportRegion(feet): Polygon`.
  - `extrapolatedCom(com, velocity, legLength): Vec2` (Hof 2008, cited).
  - `balancePelvis(pose, rig, load?): Pose`.
  - `Diagnostic = { code: string; tick?: number; measured: number; bound: number; detail: string; remedy?: string }`.

- [ ] **Step 1: Tests.**
  - A target within reach is hit within 1 mm with the knee on the pole side.
  - A target exactly at full reach gives a straight limb with no NaN.
  - A target 8.4 cm beyond reach gives the closest straight pose and the diagnostic
    `GRIP_UNREACHABLE { measured: 0.084 }` (±1 mm).
  - A target at the shoulder gives `REACH_DEGENERATE` and the input pose unchanged.
  - The elbow never inverts across 1,000 random targets (seeded).
  - Look distribution with the target 90° to the side: the eyes take ≤ 30°, the head ≤ 45° and the chest the rest
    within its limits.
  - The extrapolated centre of mass of a standing figure is inside the support region. With the load of a 16 kg sack
    on the right shoulder, `balancePelvis` moves the combined centre of mass back inside by shifting the pelvis left.
- [ ] **Step 2: FAIL.** **Step 3: Implement** (the analytic two-bone solve in the plane of the pole, then limits).
  **Step 4: PASS.** **Step 5: Commit.**

### Task 4: Gait and the step planner

**Lane:** motion.

**Files:**
- Create `engine-motion/src/gait.ts` and `steps.ts`.
- Test: `test/gait.test.ts` and `test/steps.test.ts`.
- Create `engine-trial/src/characterPreview.ts` and the command `npm run trial:character -- preview --scenario walk|lift-blockout --out <dir>`.

**Interfaces:**
- Produces:
  - `WalkParams`, Astra's round 12 block exactly: `speed`, `stepLength`, `stanceFraction`, `stepWidth`,
    `footClearance`, `pelvisYaw`, `pelvisRoll`, `armSwing`, `forwardLean`, `stiffness`, `effort`, and `load?`.
  - `DEFAULT_WALK`, with defaults from round 12's table and sources cited: stance about 60 %, double support about
    20 %, heel rise at 31 %, toe-off at 60–62 %, knee about 15° at loading, pelvis tilt 2–5°, roll 6–11°.
  - `planSteps(path: Vec2[], params, start: FootState): PlannedStep[]`, covering start, stop and turns in place up to
    180°.
  - `FootLock`, with release and a recovery step.

- [ ] **Step 1: Tests.**
  - At `speed 1.25` the cycle's stance fraction is within 2 % of `stanceFraction`.
  - A planted foot moves ≤ 2 mm while locked.
  - A lock whose leg would exceed 98 % of its length releases and emits `RECOVERY_STEP` instead of stretching.
  - A stop places both feet within 5 cm of the target and ends with zero root velocity.
  - A 90° turn completes in 2–3 steps.
  - The 15 % faster walk raises cadence and step length both (neither alone).
  - A load of 16 kg shortens the step by 5–15 % and widens the stance.
  - Simulation authority: the root's travel equals the commanded path within 1 cm. The gait never moves the root.
- [ ] **Step 2: FAIL.** **Step 3: Implement.**
  - The gait drives pelvis, spine, shoulders and head before the feet are solved (Astra: "a foot-placement solver
    alone will give us a puppet with particularly accurate feet").
- [ ] **Step 4: PASS.**
- [ ] **Step 5: The preview command** writes a capsule-figure MP4 (30 fps; ffmpeg from the frames, frames deleted)
  and a side-view contact sheet for `walk` (start, walk 6 m, 90° turn, stop) and `lift-blockout` (the lift's beats
  as stop keys only).
  - The directing session looks at them. This is the day-one movement evidence.
- [ ] **Step 6: Commit.**

### Task 5: The action language, objects and attention

**Lane:** motion.

**Files:**
- Create `engine-motion/src/actions.ts`, `objects.ts` and `attention.ts`, and complete `motion.ts` and `inspect.ts`
  (contract only: metrics in Task 12).
- Test: `test/actions.test.ts`, `test/objects.test.ts` and `test/interrupt.test.ts`.
- Create `standard/trials/character/actions/lift-to-shoulder.json` and `walk-loaded.json`.

**Interfaces:**
- Produces `ActionDef`, the shape of round 12's lift example:
  - `id`, `durationTicks`, `parameters`, `entry`;
  - `beats[] { at, name, ...pose controls, through?, gaze?, expression?, sackTarget?, objectSupport? }`;
  - `contacts[] { from, to, lock | support }`;
  - `interruption { [phase]: policy }`.

  Pose controls come in three kinds:
  - anatomical (degrees and metres by named control);
  - relative (`hands: 'approachGrips'`, `sackTarget: 'closeToAbdomen'`);
  - environmental (locks and supports).
- Also produces:
  - `validateAction(json): { ok: true; value: ActionDef } | { ok: false; errors: Diagnostic[] }`;
  - `compileAction(def, rig, world): CompiledAction`;
  - the object support states `ground → gripped → lifted → shoulder → released`, each transfer continuous;
  - `Permissions` per region (`eyes`, `head`, `torso`, `arm.l`, `arm.r`, `legs`), with priority and release;
  - `MotionInput`, which carries `{ move?: path; act?: actionId; attention?: target; interrupt?: { kind: 'approach'; who: entityId } }`.

- [ ] **Step 1: Tests.**
  - The committed lift validates. Each wrong field (an unknown control, a beat out of order, a contact past the
    duration, an unknown support) is refused with a named diagnostic and its path.
  - Compiled with the miller 30 cm too far from the sack, the action emits `GRIP_UNREACHABLE` at the grip beat with
    its shortfall and the remedy "approach N cm closer". It does not run.
  - **Object continuity:** at every support change the sack's world position jumps ≤ 1 cm and its orientation
    ≤ 3°. On `shoulder` it follows the socket.
  - **Permissions:**
    - An `approach` interruption during `takeWeight` turns eyes and head toward the player within 12 ticks
      (200 ms), and both grips stay locked.
    - The same during the carry allows the free arm's acknowledgement.
    - An interruption on the exact tick of a beat boundary, and two interruptions on consecutive ticks, give the same
      decisions on every run, with the second one merged.
  - A `through` beat never produces a speed of zero at its tick on the sack's trajectory (timing continuity).
  - Effort: `loadKg 6` versus `loadKg 22` changes the preparation duration, the hip and knee peaks and the sack's
    peak speed, all three in the plausible direction.
- [ ] **Step 2: FAIL.** **Step 3: Implement** to round 12 §5 and the evaluation order in §4 (eight steps per tick,
  bounded correction iterations between steps four and five). **Step 4: PASS.**
- [ ] **Step 5:** extend `preview` with `lift` (capsules) and look at it. **Step 6: Commit.**

### Task 6: The body generator

**Lane:** body.

**Files:**
- Create `engine-character/src/topology.ts`, `body.ts`, `weights.ts`, `subdivide.ts` and `skinnedMesh.ts`.
- Test: `test/body.test.ts` and `test/weights.test.ts`.
- Create the command `npm run trial:character -- turnaround --body miller|apprentice [--pose <name>] --out <png>`,
  which uses `engine-cook`'s rasteriser and engine-motion's forward kinematics and skinning on the CPU.

**Interfaces:**
- Consumes `rigFor`, the poses from Tasks 1–2, and `loft.ts` patterns (copy, do not import across: `trial-world`
  stays content).
- Produces:
  - `SkinnedMesh = { positions; normals; uvs; joints: Uint8Array; weights: Uint8Array; indices: Uint32Array; groups: { name; first; count }[]; labels: Uint8Array }`;
  - `buildBody(m: BodyMeasurements, rig: RigInstance): SkinnedMesh`.

- [ ] **Step 1: Tests.**
  - The vertex and triangle counts are identical for `MILLER`, `APPRENTICE` and `scaled(MILLER, 1.1)`. This is the
    fixed topology.
  - The surface is closed except at the declared openings (neck to head, wrists to hands, ankles to boots).
  - Every vertex has 1–4 influences summing to 255. No vertex is influenced by a joint outside its region's
    allowed set (for example a thigh vertex never by a hand).
  - The extra bend rings sit at the elbow, knee and shoulder.
  - **Deformation at extremes** (CPU linear blend skinning):
    - elbow 140°: the inner-crease volume loss is ≤ 35 %;
    - knee 130°: no inverted triangles;
    - forearm twist 90°: the wrist cross-section keeps ≥ 80 % of its area, because the twist is split across
      `forearm.twist`;
    - shoulder raised 150°: no inverted triangles in the armpit patch.
- [ ] **Step 2: FAIL.** **Step 3: Implement** round 12 §3:
  - landmarks, then rings per limb and the torso;
  - patches at the shoulders, armpits, pelvis and crotch;
  - extra bend rings;
  - one level of smoothing subdivision that carries labels and weights;
  - weights per ring along the limb, varied around the circumference, smoothed locally, then normalised to four.
- [ ] **Step 4: PASS.**
- [ ] **Step 5:** turnarounds of the bare miller in rest, lift-grip and carry poses. The directing session looks at
  them against the round 12 correction table (shoulder, chest and waist, arms, legs).
- [ ] **Step 6: Commit.**

### Task 7: Head, face and hands

**Lane:** body.

**Files:**
- Create `engine-character/src/head.ts` and `hands.ts`, and extend `body.ts` to join them.
- Test: `test/head.test.ts` and `test/hands.test.ts`.

**Interfaces:**
- Produces:
  - `buildHead(m, rig)`, with stable loops around the eyes and mouth; eyes as separate meshes on `eye.l`/`eye.r`;
    facial joints only (no morph targets).
  - `EXPRESSIONS`, with 6–10 controls (`blink`, `browInner`, `browOuter`, `jawOpen`, `smile`, `frown`, `cheek`,
    `lookAt`) mapped to facial joint offsets, plus presets `neutral`, `strain`, `exhale`, `curious`, `satisfied` and
    `embarrassed`.
  - `buildHand(m, side)`, with five fingers and an opposing thumb.
  - `handShape(shape: 'relaxed' | 'open' | 'grip' | 'pinch' | 'point' | 'support', p: { closure; thumbOpposition; strength }): JointRotations`.

- [ ] **Step 1: Tests.**
  - The head has geometry at the nose (≥ 1.5 cm projection), the chin, the brow ridge and the ears.
  - `blink` 1 closes the lid loop to within 1 mm. `jawOpen` 1 opens 2–3 cm at the lips.
  - `grip` at closure 0.85 around a cylinder of 6 cm diameter keeps every fingertip within 1 cm of the surface and
    none inside it by more than 3 mm.
  - The ring and pinky may share parameters but stay visually distinct: separate geometry and different lengths.
  - The topology is identical across bodies.
- [ ] **Step 2: FAIL.** **Step 3: Implement.** **Step 4: PASS.**
- [ ] **Step 5:** close-up pictures of the face (six expressions) and the hands (six shapes). **Step 6: Commit.**

### Task 8: Garments, secondary motion and the costume template

**Lane:** body. The directing session paints the costume.

**Files:**
- Create `engine-character/src/garments.ts` and `costumeTemplate.ts`.
- Test: `test/garments.test.ts` and `test/costumeTemplate.test.ts`.
- Create the commands `trial:character -- template --body miller --out <dir>` and
  `trial:character -- costume-install ...`, which reuse `trial-world`'s costume validator logic through a copy or a
  shared module moved to `engine-character`. Moving it is allowed, with `trial-world` re-exporting it.

**Interfaces:**
- Produces:
  - garments built on the body's topology: smock with sleeves following the arms, trousers, boots, flat cap, and an
    apron weighted to the pelvis, upper thighs and the three `apron.*` joints;
  - `apronSecondary(state, pose): Pose`, using the Task 2 spring at the `apron.*` joints only;
  - the sewing-pattern islands with stable labels across body proportions;
  - `costume-install`, which checks a painted PNG against the template as `costumes.ts` does now.

- [ ] **Step 1: Tests.**
  - The garments do not penetrate the body by more than 3 mm in rest, lift-grip and carry poses.
  - The island labels and their pixel rectangles are identical for the miller, the apprentice and the 10 % taller
    miller.
  - After a 90° turn stop, the apron's lower edge swings and settles within 1 s with no penetration of the thighs
    over 2 cm.
- [ ] **Step 2: FAIL.** **Step 3: Implement.** **Step 4: PASS.**
- [ ] **Step 5:** the directing session paints `miller-linen-2` and `apprentice-1` with Codex image_gen on the new
  templates (the old linen costume as the style reference) and installs them through the validator. Then
  turnarounds dressed.
- [ ] **Step 6: Commit.**

### Task 9: Skinning at the boundary and in the CPU reference

**Lane:** engine. It depends on no other task of this plan.

**Files:**
- Create `engine-render3d/src/skinning.ts`; modify `resources.ts` (add the layout), `executor.ts` (contract text,
  the optional method, the capability), `resourceCodec.ts` (the layout code) and `resourceRules.ts`.
- Create `engine-exec-cpu/src/skin.ts` and modify the CPU executor.
- Modify the PlayCanvas and kernel adapters' `ExecutorInfo` only.
- Test: `engine-render3d/test/skinning.test.ts`, conformance steps in `conformanceSkin.ts` with its test, and
  `engine-exec-cpu/test/skin.test.ts`.

**Interfaces:**
- Produces:
  - **`MeshLayout` `skin1`:** stride 32, being `pms1`'s 24 bytes plus `joints` u8×4 at offset 24 and `weights`
    unorm8×4 at offset 28, with the weights summing to 255.
  - **`PoseBatch`:**
    - `{ seq; handles: Uint32Array; jointCounts: Uint16Array; matrices: Float32Array; boundsRadii: Float32Array }`;
    - `matrices` holds 12 floats per joint, the palette (world × inverse bind, in the row's frame);
    - codec magic `PPP1` with its own decoder, which fails closed as the others do.
  - **`Executor.applyPoses?(b: PoseBatch): { ok: true } | { ok: false; refusal }`** and
    **`ExecutorInfo.capabilities.skinning: boolean`.**
  - **Rules:**
    - a pose for a row whose mesh is not `skin1` is refused (`not-skinned`);
    - a joint count different from the mesh's maximum joint index + 1 is refused (`joint-count`);
    - a non-finite value is refused (`non-finite`);
    - a destroyed handle is refused (`stale-handle`);
    - a refused batch changes nothing;
    - a `skin1` row with no pose yet draws its bind pose;
    - executors without the capability refuse a `skin1` mesh with `unsupported-layout`.

- [ ] **Step 1: Tests.**
  - Codec round-trip, and byte-level refusal of each malformed case. Every existing codec's bytes are unchanged
    (golden).
  - **CPU reference:**
    - an identity palette draws byte-identically to the same mesh as `pms1`;
    - a 90° bend of a two-joint test bar produces depth and entity ids matching an analytic expectation;
    - the shadow caster list includes posed geometry;
    - a pose batch with NaN is refused and the previous pose stays.
  - The PlayCanvas and kernel info report `skinning: false`, and each refuses a `skin1` mesh by name.
- [ ] **Step 2: FAIL.** **Step 3: Implement.**
  - The palette lives with the row, not the mesh, so two actors can share one mesh.
  - Bounds use the larger of the row's radius and the pose's `boundsRadii`.
- [ ] **Step 4: PASS.**
- [ ] **Step 5:** the full conformance suite still passes on the CPU reference, and the existing GPU suites pass
  unchanged (`POF_TRIAL_GPU=1`).
- [ ] **Step 6: Commit;** docs text in the report.

### Task 10: Skinning in the owned renderer

**Lane:** engine.

**Files:**
- Create `engine-exec-poof/src/gl/skin.ts` and `gpu/skin.ts`, and modify the colour, depth, shadow and id programs.
- Test: `engine-exec-poof/test/skin.test.ts` (Node parts) and `engine-trial/test/poofSkin.test.ts` (GPU).

**Interfaces:**
- Consumes Task 9.
- Produces skinning in every pass on WebGL2 and WebGPU:
  - **WebGL2:** palettes in an `RGBA32F` texture, three texels per joint, rows packed per frame, `texelFetch`.
  - **WebGPU:** one storage buffer.
  - A row's light sample is updated by `setAttributes` as today.

- [ ] **Step 1: The GPU test,** against the CPU reference on the skin conformance steps:
  - entity ids identical;
  - depth within the existing tolerance;
  - colour within the lit tolerance;
  - a raised-arm pose never culled at the frustum edge.
  - Frames with no actors stay byte-identical to the stored captures from before this task.
- [ ] **Step 2: FAIL.** **Step 3: Implement.** **Step 4: PASS** on both APIs. **Step 5: Commit.**

### Task 11: Actors in the street and the film harness

**Lane:** engine.

**Files:**
- Create `engine-stream/src/actors.ts` and modify `runtime.ts` to expose the actor API.
- Create `engine-trial/harness/stage.html` and `stage.ts`, `engine-trial/src/characterFilm.ts` and
  `standard/trials/character/stage.json`.
- Test: `engine-stream/test/actors.test.ts` and `engine-trial/test/characterFilm.test.ts`.

**Interfaces:**
- Produces:
  - **The actor API:**
    - `runtime.actors.add({ mesh: SkinnedMeshBytes; materials; transform }) → ActorHandle`;
    - `actors.pose(handle, palette, boundsRadius)`;
    - `actors.remove(handle)`.
    - Actors use handles from a reserved range above the placement range, never evicted by residency. They are
      shadow casters, and their light samples come from the nearest baked placement light, or else from the
      terrain's light at their feet.
  - **`stage.json`:**
    - the street area in `pilot-r2`, with world coordinates of a 25 × 15 m stretch with a shopfront, a doorway and
      a step, chosen by the implementer from the cook's placement list and stated with its reasons;
    - the sack's start;
    - the shop's drop point;
    - three cameras: `fixed`, `gameplay` and `side`;
    - the player stand-in path per scenario. The stand-in is the apprentice body, idle-walking, or a capsule figure
      until Task 13.
  - **The command** `npm run trial:character -- film --scenario <id> [--look stylised-v1|realistic-v1] [--cameras fixed,gameplay,side] [--half-speed] [--silhouette] [--contacts] --out <dir>`:
    - renders every tick deterministically, offline and not real time, through the owned renderer on WebGPU, at
      1920×1080, 30 fps output (every second tick);
    - encodes MP4s with ffmpeg;
    - writes contact sheets under the registry's filmstrip sampling discipline
      (`motion-quality-gating`, technique `filmstrip-sampling-discipline`):
      - one scenario and one camera per sheet, frames in numeric order;
      - an even subsample that always keeps the first and the last frame;
      - frame count, stride and layout printed on the sheet and in a JSON beside it;
      - a second set of event-anchored strips around each declared contact and support change
        (`event-anchored-contact-strips`);
    - writes a trajectory plot (pelvis height, feet, sack) as PNG;
    - deletes the frames.
    - Silhouette mode draws actors black on white through the entity-id output; contact mode overlays locked feet and
      grips.

- [ ] **Step 1: Tests.**
  - An actor survives 600 ticks of residency churn without eviction.
  - Its bounds follow the raised-arm pose.
  - Filming a 2-second scenario twice gives identical frame digests.
  - The film directory holds the MP4, the sheet and the plot, and no frames.
- [ ] **Step 2: FAIL.** **Step 3: Implement.** **Step 4: PASS.**
- [ ] **Step 5:** film the bare walk in the street, stylised look, three cameras. The directing session watches it
  frame-by-frame via the sheet. **Step 6: Commit.**

### Task 12: The mechanical gate

**Lane:** motion.

**Files:**
- Create `engine-motion/src/inspect.ts` (the metrics) and `engine-trial/src/characterMetrics.ts`.
- Create the command `trial:character -- metrics --scenario <id> --out <dir>`.
- Create `standard/trials/character/gate.json`.
- Test: `engine-motion/test/inspect.test.ts`.

**Interfaces:**
- Produces `inspectPose(pose, mesh, landmarks): PoseEvidence` and `runMetrics(scenario): MetricsReport`, with every
  measure in round 12 §7's mechanical gate, thresholds in `gate.json`:
  - foot slide ≤ 2 cm per plant (heel and forefoot separately);
  - penetration ≤ 1 cm sustained;
  - hover ≤ 2 cm during declared support;
  - grip ≤ 2 cm for 95 % (maximum 4 cm);
  - transfer ≤ 1 cm / 3°;
  - interpenetration > 2 cm for > 50 ms flagged (body capsules plus the sack);
  - pops: position, orientation and velocity discontinuities beyond the scenario's own 99th percentile × 3;
  - freezing > 120 ms during active movement unless the beat declares a hold;
  - reaction ≤ 200 ms;
  - joint limits;
  - replay identity: two runs, identical state digests.
  - Plus activity checks, so that standing still cannot pass: the destination reached within 10 cm; the commanded
    speed achieved within 10 % on the straight.

- [ ] **Step 1: Tests:** each metric on a synthetic pose sequence built to fail it, and one built to pass.
- [ ] **Step 2: FAIL.** **Step 3: Implement.** **Step 4: PASS.**
- [ ] **Step 5:** the report is JSON plus a short markdown table. An absent measure is `'unmeasured'`. **Commit.**

### Task 13: The miller's performance and its variations

**Lane:** motion. This is a performance agent; its engine changes are counted.

**Files:**
- Create `standard/trials/character/scenarios/*.json` (the scenario list) and
  `standard/trials/character/actions/*.json` (new actions as needed: `approach`, `react-glance`,
  `acknowledge-free-arm`, `drop-at-shop`).
- Engine changes are allowed only when action data cannot express the need. Each one is logged in the report with
  its reason, and is reviewed.

**Interfaces:**
- **The scenario** is round 12 §6, 12–16 s: the miller starts, walks, adjusts his stance, grips, takes the weight,
  lifts, transfers to the shoulder, carries, responds to the player and continues to the shop.
- **Scenarios:**
  - `s1-alone`;
  - `s2-approach-lift` (the player arrives during the lift);
  - `s3-approach-carry` (from the opposite side, during the carry);
  - `s4-sack-moved` (+20 cm);
  - `s5-taller` (`scaled(MILLER, 1.1)`);
  - `s6-faster` (walk +15 %);
  - `s7-combined` (4 + 5 + 6);
  - `w1-weight-light` and `w1-weight-heavy` (the same sack look, 6 kg and 22 kg, for the weight test).

- [ ] **Step 1:** every scenario passes `metrics` (Task 12). A failing metric is fixed in data first.
- [ ] **Step 2:** film all scenarios in the stylised look, three cameras, plus `--half-speed` of the lift and
  `--silhouette` of `w1-*`.
- [ ] **Step 3: The economics log** (`standard/trials/character/economics.md`):
  - hours on the shared engine;
  - hours on shared character construction;
  - hours of first performance authoring;
  - each engine change, and each data-only correction.
- [ ] **Step 4: Commit** the data, the reports, the contact sheets and the plots. The MP4s are copied to the Obsidian
  dialogue folder `img/character/`, not committed.

### Task 14: Reuse: the second character and the unseen action

**Lane:** a fresh performance agent per part. Neither part may change the engine; a need for one is a recorded
failure.

- [ ] **Part A (the apprentice):**
  - The apprentice (`APPRENTICE`, its own costume and personality parameters: quicker, lighter effort, more glances)
    performs the same scenarios `s1`–`s3`.
  - Measure the character-specific effort against the miller's. The gate is ≤ 50 %.
- [ ] **Part B (the unseen action):**
  - A fresh agent receives only the motion documentation (`engine-motion/README.md`, written in Task 5 and kept
    current) and this request: "The miller starts lifting, discovers the sack is heavier than expected, lowers it
    again, adjusts his grip and succeeds on the second attempt."
  - It writes action data only, films it, runs the metrics and corrects it.
  - Record wall-clock agent hours (target ≤ 2), the number of correction rounds, and whether the metrics pass.
- [ ] **Part C (optional, if time allows):** a dual quaternion skinning comparison on the CPU reference only, with
  elbow, shoulder and wrist extreme poses side by side. No executor change.
- [ ] **Commit** the data and the reports.

### Task 15: Review and the verdict

**Lane:** the directing session, with reviewers.

- [ ] **Step 1: Astra's review** (owner, 2026-12-20: no Qwen or Gemini; Astra and the owner judge).
  - Astra gets the contact sheets, event strips and plots without the action data or the scenario text first. It
    researches on the web pictures of professional action RPGs in motion across the genre's history, and holds the
    performances against them.
  - It must first describe:
    - the occupation;
    - the intent;
    - the emotion;
    - the perceived weight;
    - the moment of reaction;
    - the cause of each movement;

    and only then score with round 11's rubric.
  - The rubric card defines each category by a visible contrast the reviewer can point at, not by its name. For
    example, weight is "acceleration into the effort and a settle after" against "uniform floating"
    (registry `motion-quality-gating`, technique `six-dimension-motion-rubric`).
  - The reviewer instructions state the three refusals of `absolute-not-curved-judgment`:
    - do not grade on a curve;
    - do not assume the input was competent;
    - do not judge the performance relative to itself.

    Playing without popping is the floor, not a grade.
  - Every score carries its sampling: video, or the sheet's frame count and stride.
  - The weight test: which of `w1-light` and `w1-heavy` is heavier, from the silhouettes.
  - The intent test: describe the unseen action's failed first lift.
- [ ] **Step 2: Astra round 13.** After its blind description, Astra gets the action data, metrics and economics. Its
  verdict is a weighted score with the first-proof gate (3.0, with design,
  movement, contacts and responsiveness each ≥ 3) and the stop test (round 12 §7).
- [ ] **Step 3: The owner** watches the videos and gives the final word.
- [ ] **Step 4: The evidence file,** `standard/trials/evidence/character-motion.md`. It records three separate
  verdicts (mechanical, artistic, economic), the hypotheses each test exercised, the rulings and the cost of each if
  wrong.
- [ ] **Step 5:** the final whole-branch review, one fix wave, and cleanup of the plan workspace and scratch frames.
