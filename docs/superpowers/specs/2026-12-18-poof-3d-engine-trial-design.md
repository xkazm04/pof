# Poof 3D engine: the executor trial (design)

> **Retired 2026-12-22.** Poof's own 3D engine was removed in favour of Godot; this document is history. See "No 3D engine" in `docs/architecture/standard.md`.

Date: 2026-12-18. Status: approved by the owner on 2026-12-18 as the basis for the implementation plan. Nothing in this document is built yet.

Authors: Claude Fable 5.2 with GPT 6.3 Astra (xhigh) as second architect, over four rounds.
Background: Obsidian `Spark/ideas/poof-3d-renderer-analysis.md` (the stack-neutral analysis this
follows), `Spark/ideas/poof-engine.md` (engine stage 1), the dialogue transcripts in
`Spark/ideas/poof-3d-engine-dialogue/`, and the roadmap page
https://claude.ai/artifact/KcLz5E9cuETexb5u5G88K8.

Words used with one meaning throughout:

- **Spine**: the parts of the 3D engine that are the same whoever draws the pixels (world, asset
  compiler, streaming, simulation, session server, world-change protocol, motion, agent surfaces).
- **Executor**: the code that turns Poof's world and frame requests into pixels. Three are compared.
- **Envelope**: a named set of resource ceilings and timing gates for a class of device.
- **Capability profile**: a named set of graphics features a game may rely on.
- **Phase**: one of the eight ordered steps of the trial. A phase ends at its yes/no check, not at a date.

## 1. Intent

Poof wants its own engine for 3D browser games that are made by AI agents and can be played and
tested by AI agents, with high visual quality on modest hardware. Most of that engine is the spine,
and Poof will own it in every case. One question is open: who executes the drawing. There are three
candidate answers, and the two architects could not settle it by argument because the deciding
facts (memory held twice, hitches, how far an agent can debug) have to be measured.

So the first project is a trial. It builds the first working slice of the spine, runs three
executors against it on the same content, and ends with a binding choice for desktop browsers. If
the trial were cancelled at its end, the compiler, the contracts, the session server and the test
harness would still be worth having.

## 2. What the owner decided

All on 2026-12-18. These are settled; the design below applies them and does not reopen them.

| # | Decision | Consequence here |
|---|----------|------------------|
| 1 | The first 3D game is an open-world slice. | The trial content is a streamed outdoor region, not a single room. |
| 2 | The design floor is a 2020 mid phone on WebGL2 at 30 fps. | WebGL2 is a fully supported path. Phone budgets exist as an envelope from day one. |
| 3 | Stylised and realistic looks are both first-class. | Both looks are present from phase 3. |
| 4 | Year one must prove a streamed world larger than phone memory, multiplayer, runtime-generated 3D, and an agent that plays and tests. | Each of the four appears in the trial in its smallest honest form. |
| 5 | Owning the renderer is not a goal in itself: "evidence decides". | The trial has a written decision rule (section 11). |
| 6 | Multiplayer is proven developer-hosted first. | The authority is a Node process reached over WebSocket. LAN hosting is later. |
| 7 | Certified games: "anything goes". | Any code may be certified. Certification is by claim, each with outside evidence (section 9.4). |
| 8 | Roadmap 3 (Rust/WASM) takes part in the trial, to learn its principles and find what the others lack. | Three executors, plus an experiment that isolates what Rust earns (section 10.3). |
| 9 | No device lab until the engine is convincing on a PC and its browsers. Keep mobile in mind. | The trial runs on one PC. Phone performance is never inferred from it (section 8). |
| 10 | Developers choose which platforms a game supports and accept the downsides of going multi-device. | A game declares capability profiles and envelopes; nothing forces the phone floor on every game. |
| 11 | The trial world may use image generation for its textures. | An exception to the media-model rule, for this trial's textures only. |

## 3. Goals, non-goals, anti-goals

### Goals (what exists when the trial ends)

1. A recorded, reproducible decision between three executors for desktop browsers, made by the rule
   in section 11.
2. The first slice of the spine, as real packages with tests: world and cells, asset compiler with
   gates, streaming with a memory ledger, deterministic spatial simulation, a session server, the
   world-change protocol, motion evaluation, observation and explain surfaces, a scenario runner.
3. Direct evidence on agent development: the same ten seeded defects attempted on each full contender.
4. A measured answer to what Rust earns: a leaf kernel, a whole renderer, or neither.
5. A list, by name, of everything that stays unverified until phones exist.

### Non-goals (not in this trial)

- Qualifying any phone or tablet, Safari, or any mobile GPU.
- A finished game. The trial content is a test world.
- Rollback netcode, competitive lag compensation, LAN or player-hosted sessions.
- Rigid-body physics in authoritative state.
- A creator-facing shader language or node graph.
- Provider-generated meshes (image-to-3D services). The trial proves procedural generation only.
- Marketplace integration, packaging and signing.
- Any change to the 2D engine (`engine-render`, `engine-pixi`) or to Castra Clausa.
- Temporal anti-aliasing, dynamic global illumination, Gaussian splats, meshlets.

### Anti-goals (these would make the trial a failure even if it "works")

- A graphics demo: rendering work that takes more than half of the effort for long. The proposed
  split is 30 % rendering, 25 % world and assets, 20 % multiplayer, 15 % generation, 10 % agent
  surfaces and integrated tests.
- Any statement about phone performance drawn from PC numbers.
- A PlayCanvas, wgpu or WebGL type visible to game code or to a spine package.
- Reading a failure of the spine (content, network, simulation) as evidence for owning the renderer.
- Certification evidence that a game reports about itself.
- Three full engines. Each executor is as narrow as an honest comparison allows.

## 4. Constraints

- **Standard law** (`docs/architecture/standard.md`): packages live under `standard/packages/`,
  browser-safe packages import no Node builtin and nothing from the app, ESM with erasable
  TypeScript, relative imports carry `.ts`, optional keys are omitted and never `null`, every wire
  format has a zod schema, a non-throwing parser and valid/invalid fixtures. A change to a format's
  fields is a new format version. The gate is `npm run check:standard`.
- **The game frame is sandboxed** with `allow-scripts` only, so its origin is opaque and it has no
  IndexedDB, localStorage or OPFS. The host page owns the persistent content cache and hands chunks
  to the game. The sandbox is never loosened to gain threads.
- **No required shared memory.** Everything must work single-threaded with ordinary workers and
  transferable buffers. Shared-memory parallelism may be measured as an option, inside the real
  sandboxed frame.
- **The trial machine** is one x64 Windows PC: Ryzen 7 7800X3D, RTX 4090 (24 GB), 64 GB RAM, with
  Chrome and Firefox installed, Rust 1.97 (no wasm32 target or wasm-bindgen yet), Blender 4.2. Edge
  and Safari are absent. (Fleet memory's 2026-10-22 lines describe an ARM64 machine; that is not this one.)
- **Repository rules**: commit on the current branch, never push, stage per path, never stash,
  commit each coherent piece when it is green. New root dependencies are installed by the directing
  session only, never by a builder lane. No standalone `python` invocation in any form; Blender's
  own headless scripting, as the showcase games used, goes through a job-slot wrapper.
- **Media-model rule**: operator rules of 2026-10-07 and 2026-10-09 bar media models, with
  exceptions granted for GTAI art and for showcase concept images. On 2026-12-18 the owner added
  an exception: the trial world may use image generation (Codex image_gen) for its textures. It
  covers textures for this trial world only, and spends the same weekly Codex meter as text tasks.
- **Codex use**: through `scripts/codex/dispatch.ts` for code tasks, stopping text tasks at 75 % of
  the weekly meter.
- **Cooked content is not committed.** The trial world exceeds 4 GiB. Its generator, its settings
  and the catalog hash live in the repo; its output lives outside git.

## 5. Approaches considered

Five candidates came out of round 1. Two were dropped and three go into the trial.

| Approach | What Poof owns | What it adopts | Why it is in or out |
|----------|----------------|----------------|---------------------|
| **1. Adopted executor** | The whole spine and the decision of what to draw | PlayCanvas Engine 2.x: GPU resources, shaders, skinning, both backends | In. Fastest to the four proofs. Checked in its 2.25.0 source: vertex and index buffers keep a CPU copy with no release option; textures can drop their source only through an internal call; the standard forward path creates a missing pipeline synchronously. |
| **2. Owned renderer** | Everything, in TypeScript, on WebGL2 and WebGPU | Maths, codecs, file readers | In. Most control and the most traceable for agents. Carries every browser and driver bug itself. |
| **3. Rust/WASM kernel** | Everything; render world, streaming and submission in Rust on wgpu | wgpu's backends, naga | In by the owner's decision 8. Explicit memory, native headless rendering, one codebase for two backends. Costs download size (about 3 MiB compressed in a December 2026 study of a comparable engine), a second toolchain and a data boundary. wgpu's WebGL2 path is feature-reduced. |
| Babylon.js 9 | Simulation and contracts | Babylon's whole presentation scene | Out. A heavier form of approach 1 that leaves Poof less control over allocation and submission. |
| three.js, compiled WebGL2 world | A heavy offline compiler | three's WebGL renderer | Out. Its strength is bounded cameras; the owner chose a free-camera open world. Its WebGPU renderer rejects the shader patching all ten showcase games rely on. |

The owner chose to let a trial decide and to include all three (decisions 5 and 8). Both
architects recommend approach 1 as the default if nothing beats it, for the reasons in section 11.

## 6. Architecture

### 6.1 Shape

```
On the creator's machine          In the player's browser                     In Node
authored scene + recipes          host page: cache, saves, model broker       session authority
   -> cook (gate, LOD, bake,          -> chunks by id (transferable)           (same step() code)
      compress)                   stream + residency (ledger reserves first)        ^
   -> chunks + resource catalog   render world (retained, stable handles)           | inputs
                                  frame plan (visibility, LOD, batches)             v snapshots
                                  EXECUTOR  <- the only part that differs      simulation, 60 Hz
                                  agent surfaces read simulation and frame plan
```

### 6.2 The boundary between spine and executor

Three structures, each versioned on its own. This is the main structural idea taken from the
Rust roadmap and applied to all three executors.

| Structure | Carries | Delivery |
|-----------|---------|----------|
| **Resource catalog** | Content hashes, dependencies, formats, bounds, sizes, what must be resident | Loaded once per world revision |
| **World changes** | Create, mutate and destroy with stable generational handles and a revision number | Ordered, acknowledged, never dropped |
| **Frame request** | Camera, tick, interpolation factor, lighting, quality limits, viewport, "reset temporal history" | May be dropped when the executor is behind |

Rules that follow:

- An executor **retains state** between frames. A static building costs nothing per frame after it
  is created. The packet is not a full scene re-sent every frame.
- The common formats carry no backend pipeline descriptor, no private engine object, no allocator
  layout, no raw asset payload, and no draw order where order is free.
- In process, the structures are typed-array views. Serialising and copying them (for a worker or
  for WASM) is measured separately and reported as a boundary cost.
- A worker that misses three frames must still receive the building's deletion.

An executor is used in one of two modes, and the trial records both:

- **Locked execution.** The spine supplies resolved visibility, LOD choices, material assignments
  and required passes. This measures submission, uploads, retention and rendering on equal work.
- **Open execution.** The spine supplies world changes, the camera path, the asset availability
  schedule and the quality requirement. The executor decides visibility, LOD, batching and
  residency. This measures the end result against visual acceptance, and it is where GPU-driven
  drawing or Rust-owned streaming can show an advantage.

Every executor also offers: capture of colour, entity ids and depth for a given frame; counters and
ledger entries; forced device loss and recovery.

### 6.3 Packages

Proposed names under `standard/packages/`. The builder may merge or split packages; the
responsibilities and the import directions are what matter.

| Package | Browser-safe | Responsibility |
|---------|--------------|----------------|
| `contracts` (extended) | yes | New formats: resource catalog, world changes, frame request, world manifest with profiles, world mutation, observation, scenario and evidence |
| `engine-world` | yes | Cells, entity identity, activation, world origin |
| `engine-spatial` | yes | Deterministic movement, collision proxies, queries, navigation |
| `engine-render3d` | yes | Render world, extraction from simulation, interpolation, frame plan, the executor interface |
| `engine-stream` | yes | Cell selection, prefetch, cancellation, upload queue, residency, the memory ledger |
| `engine-materials` | yes | The closed material set, the two looks, pipeline manifests |
| `engine-motion` | yes | Motion state, pose sampling, pose inspection |
| `engine-observe` | yes | Player observation, developer inspection, explain, traces |
| `engine-exec-playcanvas` | yes | Executor 1 |
| `engine-exec-poof` | yes | Executor 2: WebGL2 and WebGPU backends |
| `engine-exec-wgpu` | yes | Executor 3: the loader and bindings for the Rust kernel |
| `engine-cook` | no | The asset compiler CLI |
| `engine-session-server` | no | The headless authority |
| `engine-play` (extended) | no | Scenario runner, capture, replay, the test host |

The Rust crate for executor 3 lives beside the packages (proposed `standard/kernels/poof-kernel/`).
The 2D packages are untouched: 3D is a sibling interface, not an extension of `engine-render`.
Coordinates follow glTF: right-handed, Y up, metres.

### 6.4 Asset compiler and gates

Every asset reaches the runtime through the compiler. Interchange is glTF 2.0; the runtime loads
content-addressed chunks named in the resource catalog.

Stages: provenance record, structural and scale validation, repair, material reduction, collision
and navigation proxies, LODs by screen error, batching and spatial partition, baked lighting,
quantisation, meshopt compression, KTX2 textures, chunking, then an independent decode-and-render check.

Each check ends in one of four states: **refuse** (corrupt geometry, unsafe sizes, missing required
bindings), **repair** (excess vertices, redundant materials, missing LODs), **warn with evidence**
(questionable silhouette, repetition), or **unmeasured**. An unmeasured required check blocks
certification. The compiler preserves entity and material identity through merging and instancing.

### 6.5 Streaming and memory

- A cell has three independently loadable layers: simulation (collision, navigation, interactables),
  coarse visual, detailed visual. The simulation layer must be ready before play enters the cell.
- Cells form a hierarchy; a resident coarse parent is shown when a detailed child is not ready.
- Every request reserves its peak cost in the **ledger** before decode: compressed bytes, decode
  scratch, output, the old and new copy during replacement, retained CPU copies, the GPU upload.
- Scheduler priority: required simulation data, coarse visuals in the direction of travel, missing
  visible content, better detail, speculative prefetch. Stale requests are cancelled. Uploads per
  frame are bounded. A resource is replaced only when its successor is usable.
- The host page fetches, verifies by hash and caches chunks, and hands them over as transferable
  buffers. All cached content is treated as re-fetchable.
- Pipeline readiness is a resource state: declared, variant resolved, shader prepared, pipeline
  ready, exercised with real render state, then eligible to be seen. Nothing uses a global
  precompile pause during play.

### 6.6 Materials and looks

One input set for every material: base colour, normal, a packed occlusion/roughness/metal map and
emissive. A game chooses one look, stylised or realistic, which fixes the lighting equation, shadow
treatment, colour response, outline policy and grade. A small number of declared exceptions is
allowed (a hologram, an illustrated character).

Structural budget per look: three geometry layouts (static, instanced, skinned), two coverages
(opaque, masked), three passes (colour, shadow, entity id), plus a few effect and presentation
pipelines, for about 24 to 30 combinations. Compiled pipelines are counted, not shader sources.
Shared material rules are pinned by conformance fixtures; a backend may have hand-written shaders
where translated ones would be poor.

Lighting in the trial: baked direct light and vertex ambient occlusion for static geometry, light
probes for moving actors, one dominant dynamic light with one 1024 px shadow map.

### 6.7 Simulation, session and world changes

- **Simulation.** The 3D world gets a new **world step** in `engine-world` and `engine-spatial`:
  kinematic movement, collision proxies, queries, navigation. It reuses stage 1's seeded draws,
  fixed-step clock, canonical hash and replay tools, and keeps the same law (pure
  `step(state, command) -> {state, events}`, no clock or ambient randomness). The existing battle
  model in `engine-core` stays as it is and is not the 3D step. Integer cell coordinates with
  bounded local positions, defined rounding, stable ordering, versioned collision data, no
  unsynchronised transcendental maths in authoritative movement. Rapier's deterministic build stays
  available behind the query interface if owned collision handling grows out of proportion.
- **Gameplay the trial needs** (director's call): `move`, `look`, `use` (doors, the generated
  bridge) and `attack` against simple hostile actors that have health. That is enough to seed three
  gameplay defects. `choose` and anything richer are outside the trial.
- **Two stage 1 behaviours a long 3D session must handle, without changing 2D.** `clock.ts` drops
  accumulated time past eight frames; the 3D loop reconciles that loss with timestamped input and
  the authority through an additive option whose default leaves 2D behaviour and its tests
  unchanged. `tier.ts` stops measuring once it settles and already exports `rearm`; a watchdog in
  `engine-render3d` calls it on sustained missed deadlines, on entering a much heavier area, on
  resume from background and on device recovery. `tier.ts` itself is edited only if a defect is found.
- **Session.** `engine-session-server` runs the same world step headless in Node. 60 Hz authority,
  15 to 20 Hz snapshots, sequenced inputs with acknowledgements, local movement prediction with
  reconciliation, interpolated remote players. It is a separate process from Poof Bridge, with its
  own permissions. Three sets are kept apart: what is rendered, what the network subscribes to, and
  what a player is allowed to know.
- **How a client reaches the authority** (director's call): the game frame opens the WebSocket
  itself, to an authority origin the game's manifest declares. The host page issues a short-lived
  session token over the host channel, because the frame's opaque origin tells the authority
  nothing, and the frame's content security policy allows that one origin. A relay through the host
  was rejected for the trial: it adds a hop to every input and would distort the latency numbers.
  Chunk hand-off from the host needs new host messages, which is a new host format version.
- **World changes.** Streaming, another player's action and generated content all change a running
  world, and all go through one protocol. A change records its id, the world revision it applies
  to, the generator version, the recipe hash, the asset hashes, the collision hash, the cells it
  touches and its activation tick. Lifecycle: propose, validate, reserve, generate, verify,
  distribute, activate, persist. The authority decides the activation tick, so a generated bridge
  becomes walkable for everyone at once. Outputs are stored or reproducible from versioned inputs;
  a seed alone is not enough.
- **Runtime generation** has three classes: composing gated parts, bounded procedural geometry, and
  provider-generated meshes. The trial proves the second with a procedural bridge. Generated
  content passes the same gates as build-time content; a check that cannot run defers admission.

### 6.8 Motion

Poof evaluates motion itself in every executor, without a GPU.

```ts
advanceMotion(state, input, contacts, ticks) -> MotionState   // serialisable, replayable
samplePose(state, alpha, rig) -> Pose                         // local joint transforms, morph weights, attachments
inspectPose(pose, mesh, landmarks) -> PoseEvidence            // measurements as data
```

Authored clips stay directly scrubbable. An executor receives poses and performs skinning. In
executor 1 this bypasses PlayCanvas's animation system and keeps its GPU skinning.

### 6.9 Agent surfaces

1. **Author.** Schemas, `validateScene`, `estimateCost(scene, cameras, envelope)`, `applyPatch`,
   `cookAsset`, `preview`, `compareCaptures`. A diagnostic carries a code, a location, the measured
   value, the bound, the affected profiles, evidence and remedies.
2. **Observe.** Two protocols. A *player* observation holds only what that player may know,
   bounded and incremental (start: 5 to 10 Hz, 8 KiB, 64 nearby entities). A *developer*
   observation may see everything, with history. These six are kept distinct and never substituted
   for one another: known to the player, inside the frustum, visible under game rules, submitted
   for rendering, contributed pixels, recognisable in the picture.
3. **Play.** The action vocabulary a human's input reaches (`move`, `look`, `use`, `attack`,
   `choose`, `wait`), `legalActions`, `submitAction`, `advanceUntil`, and for test sessions
   `checkpoint`, `restore`, `fork`.
4. **Explain.** `explainEntity`, `explainVisibility`, `explainAction`, `explainPixel`,
   `explainBudget`, `traceFrames`. A hitch over a threshold preserves the frames around it. Each
   captured frame carries its tick and state hash, content revision, camera, profile and envelope,
   visible cells and LODs, counts, compile and upload events, and timings where available.

**9.4 Certification by claim** (decision 7). Any code may be certified. Claims are separate and
each needs evidence gathered from outside the game: host compatible, performance qualified on a
named envelope, agent-playable, deterministic, renderer-portable, fully inspectable. Results are
published as declared, tested, passed and failed. This extends the existing
`pof.challenge/1` and `pof.transcript/1` direction.

Three further tools serve agent swarms. The trial builds the first two in minimal form and leaves
the third for after the decision:

- **Scenario and evidence runner**: one command reproduces a scenario at a tick, camera, profile
  and revision, and emits filmstrips, motion sweeps, semantic masks and assertions.
- **Causal frame debugger**: every submission, upload and visibility decision is tied to its asset
  and authoring step.
- **Swarm-safe change validation** (after the trial): a patch declares what it touches and what
  should change on screen; the engine runs the affected scenarios against a shared baseline.

A small CPU rasteriser draws opaque triangles as entity ids and depth at about 160 by 90 in Node.
It serves as the visibility reference and lets a lane test what is on screen without a GPU. It
reports what it does not model (transparency, shader displacement, alpha masks) and is never
evidence of final picture quality.

## 7. Profiles and envelopes

Capability and performance are separate axes. A game declares the combinations it supports.

| Kind | Id | Meaning in the trial |
|------|----|----------------------|
| Capability profile | `webgl2-v1` | WebGL2 features only, CPU culling, no compute |
| Capability profile | `webgpu-v1` | Core WebGPU; compute culling and indirect draws allowed |
| Envelope | `desktop-reference-v1` | This PC, Chrome and Firefox, 1080p and a higher stress resolution |
| Envelope | `phone-floor-v1` | The phone-floor ceilings below. **Awaiting physical qualification.** |

A capability profile declares required features, limits, allowed formats and what happens when a
feature is missing. An envelope declares reference hardware, browser matrix, resolution, resource
ceilings, sustained timing gates and scenarios.

Proposed `phone-floor-v1` ceilings (to be falsified, not yet measured on any phone): accounted
working set at most 400 MiB including staging, retained copies and overlapping replacements;
internal resolution 960×540; at most 160 draw calls; about 400,000 triangles across passes; cold
playable transfer at most 4 MiB.

Proposed `desktop-reference-v1` numbers (director's call, to be corrected by the first
measurements): 1920×1080 with a stress setting of 3840×2160; accounted working set at most
800 MiB, so that the 4 GiB world turns over five times; frame time p95 at most 16.7 ms and p99 at
most 25 ms on the reference PC at the baseline workload. "The agreed desktop performance" in the
decision rule means these gates.

## 8. What a PC can and cannot establish

| Enforced on the PC | Left unverified, by name |
|--------------------|--------------------------|
| The 400 MiB accounted ceiling | The real mobile process footprint and its kill threshold |
| 960×540, 160 draws, 400k triangles, 4 MiB cold transfer | Mobile bandwidth, fill rate, driver shader compile time, heat |
| WebGL2-only behaviour, extension limits, context recovery | Safari, and Adreno and Mali driver correctness |

Rules of measurement:

- A missing measurement is reported as unmeasured. It is never a pass and never a zero.
- CPU throttling is used to find faults (queues, stale frames, upload scheduling). Throttled results
  are excluded from executor rankings, because throttling slows the main thread and not the GPU
  process, which would favour worker designs artificially.
- On an RTX 4090 three executors will all sit at the display's refresh rate. The workload is raised
  until they separate. CPU submission time, GPU time where the browser exposes it, frame-time tails
  and quality are recorded together. CPU and GPU times are never added.
- A `requestAnimationFrame` callback is not proof a frame was shown.
- Every run records OS, browser and driver versions. Rankings use randomised, repeated runs.

## 9. Trial content

A 1 km by 1 km outdoor region with one town that has interiors, a recorded fast route across it,
teleports, and sparse world changes. One playable profile must hold **more than 4 GiB of unique
cooked content after deduplication** (variants, padding and source files do not count), so that a
traversal turns the resident set over at least five times. Representative portions exist in both looks.

Source material: the ten showcase kits in `C:/Users/kazda/kiro/poof-showcase/games/` (each holds
roughly 50 to 80 MB of models and textures). The inventory for phase 1b found that the kits supply
pieces, not places: browser-strategy has a town's buildings and a ground atlas, hex-tbs has rocks and
four tiling ground sets, crpg-fallout has boulders, a viaduct, furniture and three ground sets, and
mech-shooter has two ground sets. No kit holds terrain or a laid-out town at this scale, so the
heights, the river, the roads and the town's layout come from the generator, which reads the kits'
built models and textures only (no Blender). The gap to 4 GiB is closed by
procedural variation and by unique per-cell baked data (terrain colour, lightmaps), which is real
unique content for a streaming test. How the generator does this is the builder's design.

## 10. The trial

### 10.1 Phases

Executor 3 starts in phase 1. Its mandatory slice is streamed opaque geometry, instancing, depth,
compressed textures, baked lighting, two representative material treatments and resource
lifecycle. Characters, particles and post-processing are added to it only if it clears phase 4.

| Phase | Build | Yes/no exit check |
|-------|-------|-------------------|
| 1 | Three toolchains, the real sandboxed frame, browser probes, the boundary prototype, the world catalog | Every available browser and API combination draws and reads back a test scene, and unsupported combinations are written down. One playable content profile exceeds 4 GiB after deduplication. |
| 2 | Three retained static renderers, the 1 km² route, the lifecycle ledger | All three agree with the CPU reference on entity ids and depth for the fixed outdoor views, and survive 100 cell transitions with no missing required geometry. |
| 3 | Both looks, locked replay, causal diagnostics | All three pass identical material, depth and entity-visibility checks. Every submission traces to its source content. |
| 4 | Open execution, the Rust isolation experiment, streaming pressure | Five turnovers, a teleport and a device recovery complete without continuing memory growth. Boundary costs are attributed. |
| 5 | Town, vegetation, animated actors, pipeline manifests | The production contenders finish cold and warm routes with no global compile pause. Executor 3 either expands its coverage or is declared a bounded experiment. |
| 6 | Developer-hosted authority, two clients, a semantic agent, a generated bridge | Clients separate and reconverge. The agent crosses the admitted bridge. An invalid recipe is refused. Replay preserves the authoritative result. |
| 7 | Ten seeded defects, independent agent lanes | Ten matched attempts per full contender finish under identical budgets, and every fix is verified by an independent regression run. |
| 8 | Randomised repeated runs under both envelopes, evidence review | A reproducible decision is reached, or the specific missing evidence that blocks it is named. |

Rules that make the phase checks answerable (director's calls):

- **Reference views.** Entity-id and depth checks use the CPU rasteriser as the neutral reference.
  For colour, the owner approves twenty fixed camera-and-tick views per look once, at the end of
  phase 3, rendered by executor 1 as the incumbent. After that an executor matches a reference
  within a per-executor tolerance that starts from the 2D golden harness's (channel difference up
  to 6, at most 0.5 % of pixels beyond it) and is recalibrated once real differences are seen.
  "Equivalent visual quality" in the decision rule means passing these views plus the moving
  sequences without missing geometry, identity errors or material fallbacks.
- **What executor 1 may do to PlayCanvas.** It may call internal or unsupported PlayCanvas
  functions only through one small shim file, pinned to an exact PlayCanvas version, with every
  such call listed and priced as a maintenance risk. It may not patch PlayCanvas's source; a patch
  is the "lasting private fork" of the decision rule. Memory is reported in three configurations:
  stock public API, with the pinned shim (for example releasing texture sources after upload), and
  the owned renderer. The shim configuration counts only if it survives forced device loss with
  full reconstruction.
- **When an executor fails a check.** Executors 1 and 2 must pass on both capability profiles.
  Executor 3 must pass on `webgpu-v1`; on `webgl2-v1` it is attempted and a failure is recorded as
  a finding. After one fix round a failing executor proceeds with the failure recorded; it does not
  block the others. Executor 3 never blocks a phase. If executor 1 or 2 still fails a phase 2 to 4
  check at the end of phase 5, it is demoted and the trial continues with the rest.
- **The agent in phase 6** is a language-model agent, because that is what decision 4 asks for. It
  joins as an ordinary player through a Node client that speaks the player observation and action
  protocol, and is driven by the owner's Claude Code subscription through the headless CLI, as Poof
  Bridge does. A scripted bot runs the same scenario first as the control. The check passes when
  the bot succeeds every time and the model agent succeeds in at least four of five seeded attempts
  within a fixed turn budget, using player-authorised observations only.

### 10.2 The agent development experiment (phase 7)

Three gameplay, three animation and four rendering defects are seeded. Fresh agents, the same
model, counterbalanced order, hidden acceptance tests. Recorded per attempt: whether the fix is
correct, time to diagnosis, tool calls, regressions, and whether an engine change was needed.
Executor 3 is compared on the defects that apply to its slice. Ten cases give a direction, not a proof.

### 10.3 The Rust isolation experiment (phase 4)

The same replay (fast traversal, sparse changes, teleports, five turnovers) runs in three arrangements:

1. TypeScript spatial and streaming decisions, TypeScript renderer.
2. Rust/WASM decisions, the same TypeScript renderer.
3. Rust/WASM decisions, the wgpu renderer.

Equivalent algorithms at first. Measured: decision time, boundary copies, upload cost, frame
latency, startup, peak memory, and for WASM the high-water mark, live allocations and reuse
separately, because linear memory grows and does not shrink. This shows whether Rust earns a leaf
kernel, the whole renderer, or neither.

What is taken from the Rust roadmap whatever the result: generational handles and arenas with no
allocation in the hot path (in TypeScript as typed-array pools, with allocated bytes and collector
pauses measured), the three-structure boundary, and naga as a build-time shader validator if it
proves useful. Native headless rendering for baking and continuous integration, and one gate
implementation compiled for both the creator's machine and the browser, are evaluated as
opportunities and reported.

## 11. Decision rule

1. Full contenders are ranked only after they show equivalent visual quality, correctness,
   recovery and the agreed desktop performance.
2. PlayCanvas (executor 1) stays when it passes and no challenger shows a material advantage.
3. The owned TypeScript renderer (executor 2) is promoted for a reproducible sustained rendering
   cost at least 25 % lower, at least 80 MiB less accounted memory, repeated hitches over 100 ms
   that cannot be avoided in executor 1, or a control that would need a lasting private fork;
   subject to regression and agent-development review.
4. Rust (executor 3) is promoted only after equivalent coverage and a measured advantage that
   survives its startup, boundary, memory and debugging costs. Otherwise its winning kernels or
   tools are adopted on their own.
5. The desktop decision binds at the end of phase 8. Mobile qualification reopens when physical
   devices exist. If all executors fail for the same content, network or simulation reason, that is
   a spine defect and is fixed as one.

Which runs the rule reads (director's call):

- **Rendering cost** is read from open execution under `desktop-reference-v1` at the raised
  workload, per capability profile, from randomised repeated runs. Locked execution explains where
  a difference comes from and does not rank.
- **Memory** is read from the ledger under the `phone-floor-v1` ceilings on the PC, and is recorded
  as "PC under floor envelope".
- **One production default is chosen** and it must pass both capability profiles. If one executor
  wins on WebGPU and another on WebGL2, the rule reports that split to the owner as an option. It
  does not adopt two executors on its own, because that doubles the maintenance the rule exists to weigh.

## 12. How it gets built

Director calls, stated so the owner can change them:

- **Phases are ordered steps with exit checks, not calendar weeks.** Agent lanes move at their own
  pace; a phase is done when its check answers yes.
- **Contracts first.** As in engine stage 1, the directing session commits wire types, fixtures
  and compilable stubs before any fan-out, so lanes work on disjoint folders against fixed seams.
- **Lanes.** Claude subagents build; Codex takes tools and pure-rule tests through the dispatcher
  under review. Each executor is its own lane and never edits a spine package.
- **Docs move with the code.** `docs/architecture/standard.md` gains the 3D packages in the same
  changes that add them. Decisions go to fleet memory.
- **Trial sources** live under `standard/` with the packages; cooked output lives outside git.

Other director's calls are marked where they appear: the gameplay the trial needs and the direct
authority socket (6.7), the `desktop-reference-v1` numbers (7), reference views, the PlayCanvas
shim rule, the failing-executor rule and the model-driven agent (10.1), and which runs the decision
rule reads (11). A fresh reviewer read this document as the engineer who would plan the build; its
seven questions are answered in those places.

## 13. Left to the builder

Package splits and names; the byte layout of the three structures; the culling structure; the
PlayCanvas and wgpu versions to pin; cell sizes (start at 32 to 64 m outdoors, room-based indoors);
the design of the world generator; the test fixtures; how the scenario runner stores evidence; how
the manifest declares profiles while respecting the format-version rule; the order of work inside a phase.

## 14. Open questions

Answered by the owner on 2026-12-18:

- **Q1. May the trial generate new textures with an image model?** Yes, for the trial world.
- **Q2. Phases or a calendar?** Phases that each end at a check, with no calendar.

Known unknowns the trial itself answers: whether PlayCanvas's retained CPU copies and pipeline
behaviour defeat bounded streaming; whether a closed material set keeps pipeline creation out of
traversal; whether owned deterministic movement holds across Node, Chromium and Firefox; whether
shared memory is reachable inside the opaque frame on desktop Chrome; what a Rust kernel costs at
the boundary.
