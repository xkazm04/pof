# The procgen contract: what a spec promises, and to which engine

PoF's procedural-level code speaks one request model, `ProcgenSpec` in `src/lib/level-design/procgen-spec.ts`. This doc is the **contract** that model states — deliberately narrow, because most of the value here is in what it refuses to claim.

> **Removed 2026-12-22.** The level wizard, its preview canvas, the "Find a fix" panel and the grid exporter were deleted with the module UI. The spec, the engine matrix, the generators, the repair pass and the codegen prompt stay in `src/lib`, with their tests. No screen builds a spec today.

Governing standard: ai-registry `game-production/procedural-level-planning` (techniques `algorithm-parameter-support-matrix`, `declare-what-each-engine-ignores`, `seed-determinism-contract`, `pacing-linter-rules`).

## 1. One control surface, several backends, one honest matrix

`PROCGEN_ENGINES` names every engine that can be handed a spec, what actually implements it, and **which spec fields it reads**. Everything it does not read is dropped, and `specFieldsIgnoredBy()` / `describeIgnoredFields()` return that dropped set by name and value so a surface can print it.

| Engine | Implementation | Determinism |
|---|---|---|
| `browser-preview` | `generatePreview()` — BSP / WFC / cellular / Perlin over a `CellType` grid, `FRandomStream`-seeded | deterministic |
| `ue-arpg-generator` | `build_procgen_dungeon.py` (in the Unreal project) → `AARPGLevelGenerator`, room-template actors in world space | deterministic |
| `llm-codegen` | `buildProceduralLevelPrompt()` — the CLI authors a generator freehand | **unenforced** |
| `grid-replay` | `scripts/ue/procgen_replay.py` — replays exported preview cells; regenerates nothing (`reads: []`). Its exporter is gone, see §4 | deterministic |

The browser preview narrows further **per algorithm** through `algo-params.ts`: it gives the reason a control does nothing for the selected algorithm, so a screen can disable it instead of showing it live and inert.

**The room band is kept.** BSP and WFC draw one room count from the band, both ends included, and make exactly that many rooms, fewer only when the grid has no space for more. Before 2026-12-23 a band of 5 to 10 gave 14.3 rooms on average in BSP and 10.9 in WFC (`procgen-room-band.test.ts`). The draw is the generator's first, so a BSP or WFC seed shows another layout than it did before that date.

## 2. Connectivity is a linted property, and the lint reports what it changed

`PreviewStats.connectivity` is *largest passable region / all passable cells*. Reporting it was never the hard part; the gap was that a fragmented cave was flagged with no way to fix it.

`src/lib/level-design/procgen-connect.ts` is the fix: a **region-cull + tunnel-carve** pass.

- **Opt-in.** It runs only when the spec's `constraints.ensureConnected` is on. A spec without it produces the byte-identical grid the generators produced before the pass existed — pinned by `procgen-connect.test.ts`.
- **Cellular only, phase 1.** `ensureConnectedSupport()` in `algo-params.ts` is the single source; `bsp` / `wfc` / `perlin` carry a reason string, and `specFieldsIgnoredBy('browser-preview', …)` drops the field for them. `ue-arpg-generator` and `llm-codegen` do not implement it at all, so they list it as dropped for every algorithm — `buildProceduralLevelPrompt` therefore never renders it (enforced by test, §5).
- **It reports itself.** `PreviewStats.connectPass` carries `regionsBefore / regionsAfter / regionsCulled / cellsCulled / tunnelsCarved / cellsCarved / cellsChanged / rngDraws`, and `describeConnectPass()` puts it in words. **Never show a connectivity of 100% produced by the pass without the sentence saying how it got there.**

### The RNG draw order is part of the seed contract

The pass draws from the **same** `FRandomStream` the generator used, continuing after the generator's own draws — never restarting a stream and never interleaving one. Its consumption is fixed and documented:

- culling a sub-threshold pocket (`MIN_REGION_CELLS = 4`): **0 draws**;
- each tunnel carved: **exactly one `randHelper` draw**, breaking the tie between equidistant merge targets;
- an already-connected grid: **0 draws**.

Consequences, all tested: same seed + same spec ⇒ the same repaired grid on every run; and turning the pass on can only change the grid *through the pass*, never by shifting a draw the generator already made.

## 3. What a seed reproduces, and where

A seed is a contract, and this one states its limits (`seed-determinism-contract`).

- Within `browser-preview`, a seed reproduces the grid **exactly**, including the repair pass.
- Across the **regenerating** engines it reproduces **nothing but itself**. `layoutAgreement(a, b)` is the machine-readable statement: every such cross-engine pair returns `agree: false` with the structural reason, because `ARPGLevelGenerator` places room-template actors from a pool and takes no algorithm parameter, and the codegen path is authored freehand by an LLM.

The one exception, and the rung it is claimed at, is §4.

## 4. `grid-replay`: layout parity that is exact by construction — on the data

`scripts/ue/procgen_replay.py` **replays** a preview's own cells into UE, from a versioned JSON file, rather than regenerating a layout from the seed. The corresponding engine is `grid-replay`; it declares `reads: []`, because the spec's influence is already baked into the exported cells.

**The exporter that wrote that file, its import half and the test that pinned the field names were deleted.** The engine row and the script stay, so today nothing in the repository can produce the script's input. The rung below is what was proven while the exporter existed.

**The rung, stated exactly:**

> Layout parity for `grid-replay` is **exact by construction on the DATA** — the export and import round trip reproduced the preview grid cell-for-cell (tested for all four algorithms, repaired grids included), and the replay script consumes those cells verbatim. **Runtime placement in UE is UNVERIFIED**: the script was authored, never executed — no Unreal editor ran in the session that wrote it, and no frame of a replayed level exists. `grid-replay`'s agreement with `ue-arpg-generator` and `llm-codegen` is unchanged — still `false`.

That sentence is not only prose. `layoutAgreement('browser-preview', 'grid-replay')` returns `agree: true` with a `reason` that carries the UNVERIFIED half in the same string (a test asserts it), the file format carries its own `parity: { provenClaim, unverified }` block so a reader of the file alone cannot over-read it, and the replay script's header repeats it for anyone who opens the `.py`.

The artifact carries its provenance: `version`, `generatedBy`, algorithm, level type, seed label + resolved value, real and requested dimensions, `scale`, the glyph legend, the cells, the rooms, the spec fields the preview **consumed**, the spec fields it **ignored**, and the connectivity-pass report. A consumer that does not recognise `version` must refuse the file rather than guess, as `procgen_replay.py` does.

A new exporter must write every field in `REQUIRED_FIELDS` of `procgen_replay.py`, and a test must compare the two lists: nothing in CI runs the script.

## 5. Codegen reads the spec through the matrix

`buildProceduralLevelPrompt(spec, ctx)` renders only what `PROCGEN_ENGINES['llm-codegen'].reads` declares. It sends `seedValue`, the int32 the preview ran on (a blank seed is `DEFAULT_PREVIEW_SEED`, never "random"), with the label as provenance, and it takes its constraint bullets from `GAMEPLAY_CONSTRAINT_KEYS`. `procgen-codegen-prompt.test.ts` mutation-walks the matrix: each read field must change the prompt text, and each ignored field (`ensureConnected`) must leave it byte-identical.

## 6. What connects a fragmented preview, measured

WFC 64x64 with band 8-15 stays fragmented on all 64 seeds after 1337 (the first connected seed is 1927) and at every corridor width. Its one working lever is the room band, and only a dense one: 24-45 connects 1 of those 64 seeds, 40-60 connects 33. Measured again on 2026-12-23, when the generators began to keep to the band. A fragmented cellular cave is fixed by Ensure Connected, by a 128x128 grid, or by most nearby seeds. Perlin has no lever that connects it; only a few nearby seeds do.

## Where to look

| Concern | File |
|---|---|
| The spec, engines, ignored-field matrix, `layoutAgreement` | `src/lib/level-design/procgen-spec.ts` |
| The C++ codegen prompt built from the spec | `src/lib/prompts/level-design.ts` (`buildProceduralLevelPrompt`) |
| Per-algorithm parameter support + `ensureConnectedSupport` | `src/lib/level-design/algo-params.ts` |
| The generators | `src/lib/level-design/procgen-algorithms.ts` |
| Preview + stats | `src/lib/level-design/procgen-preview.ts` |
| Connectivity repair pass | `src/lib/level-design/procgen-connect.ts` |
| UE replay script (authored, never run here) | `scripts/ue/procgen_replay.py` |
| The UE `FRandomStream` port | `src/lib/level-design/frandom-stream.ts` |
