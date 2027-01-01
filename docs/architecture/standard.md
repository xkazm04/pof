# The Standard (`standard/`)

The Standard is the headless core of PoF as an open, locally run hub for AI-assisted game
developers. It lives in `standard/` inside this repo but is built as a separate package set: it
does not import the Next app, and the app imports it only through one alias. Version `0.1.0`
(`STANDARD_VERSION`).

It will hold a package format for web-playable games, a story-game engine and player, a model
broker, a sandbox, a certifier and gated know-how packs. Today it holds the wire formats
(`contracts`), the story engine and player, know-how packs, and stage 1 of the **Poof engine**:
Poof's own browser game engine for phones and desktop browsers (deterministic core, an owned
render interface with PixiJS v8 as adapter #1, input, a sandboxed host frame, a dev player) and
**Poof Bridge**, the helper that lets a game reach the player's own Claude Code / Codex
subscription. Design record: Obsidian `Spark/ideas/poof-engine.md`.

## Home and layout

```
standard/
  package.json            pof-standard (private, ESM, workspaces: packages/*)
  tsconfig.base.json      strict, noEmit, bundler resolution, .ts-extension imports, erasable syntax only
  tsconfig.json           paths: @pof-std/* -> ./packages/*/src/index.ts (+ the story-engine deep alias)
  vitest.config.ts        regex aliases for @pof-std/<name>, @pof-std/story-engine/<module> and @pof-std/contracts/<module>; environment node
  test/boundaries.test.ts the import-boundary gate
  PROVENANCE.md           where the story engine and player were copied from, and every deliberate change
  knowhow/
    frameworks/<id>/framework.json   one know-how pack per genre and engine (pof.framework/1)
    proposals/                       proposed rules with their proving fixtures
  packages/<name>/
    package.json          @pof-std/<name>; "pofStd": { "browser": true } when browser-safe
    src/index.ts          the package's only entry
    test/                 vitest files
```

A new package is a new folder under `packages/`: the wildcard alias, the tsconfig `include`, the
vitest `include` and the boundary test pick it up with no shared-file edit.

### Packages

| Package | Browser-safe | Role |
|---------|--------------|------|
| `@pof-std/contracts` | yes | the wire formats below |
| `@pof-std/story-engine` | yes | the decision-story format (`pof.decision-game/1`) and its pure rules. A game is one JSON document with no scripting; a document without the `format` key is read as version 1 and the read is marked `upgradedFrom: 'unversioned'`. It keeps one deep alias, `@pof-std/story-engine/<module>`, because the copied code imports by module |
| `@pof-std/story-player` | yes | the React player. Media, model answers and pictures arrive as props (`MediaResolver`, `LiveSeam`, `WorldSeam`, `PaintSeam`); with no seam a live screen plays its written choices. `frame` is optional: absent, the player draws its own dialogue box, choices, HUD and ending |
| `@pof-std/knowhow` | no | loads and validates framework packs, holds the check registry (`editorial-tells`, `fingerprint-unique`), and runs the proposal gate: a rule lands only when its ID and normalized statement are new and its check fails the failing fixture and passes the passing one. Statement matching preserves Unicode letters, marks and numbers |
| `@pof-std/engine-core` | yes | the deterministic headless core of the Poof engine: seeded RNG with logged purpose-tagged draws, a 60 Hz fixed-step clock, the battle model as data (zod, loaded from a `pof.engine-game/1` manifest's `data` files), a pure `step(state, command, content) -> { state, events, draws }`, typed hooks, ticks that stop at the decisive frame when a battle ends, three reference bots (damage estimates for greedy and skilled include back-row protection), a headless sweep, replay hashes and `pof.save/1` helpers |
| `@pof-std/engine-render` | yes | the engine's render seam, with no renderer library: a retained `Scene` of sprites (material = albedo/normal/emissive asset ids + blend + tint, atlas frame, x/y, z = depth), lights (point with height, ambient, rim) and layers (parallax, sort mode), edited only through the pure `applyCommands` (`add / set / remove / camera / effect / background / advance`); `diffScenes`, the layer-major 2.5D draw order, `frameView`, the measured fidelity-tier controller, and the `Renderer` / `AssetSource` interfaces. Asset ids, never URLs |
| `@pof-std/engine-pixi` | yes | adapter #1 of `Renderer` on PixiJS v8 (WebGL; WebGPU opt-in renders flat tint). Batched albedo/normal/emissive stages, one container per layer, viewport culling, unchanged frames skipped; deferred normal lighting (up to 8 point lights + ambient + rim); floor tier = CPU light tint. `test/golden.test.ts` renders a lit sample scene in headless Chromium (SwiftShader), so the Standard gate needs Playwright's Chromium; `POF_UPDATE_GOLDEN=1` rewrites the golden, `POF_RENDER_PERF=1` adds a 200-sprite perf run |
| `@pof-std/engine-input` | yes | named actions bound to keys, touch (tap anywhere + regions), mouse and gamepad. A primary mouse press started on the game releases its original action when the button comes up elsewhere in the same window. Every press carries its DOM event's own `timeStamp` and the sim frame of that time from the game's `InputClock` seam; drops key auto-repeat, the compatibility mouse echo of a touch and contact bounce; buffers early presses for timing windows |
| `@pof-std/engine-host` | yes | both sides of `pof.host/1` + `pof.ai/1`. Host: `createHost` frames the game with `sandbox="allow-scripts"` only (opaque origin), validates every message, answers each request id once, refuses undeclared stores `not-declared`, rate-limits, forwards visibility. Stores: `host` (IndexedDB on the host origin, checks the current version and writes in one transaction so concurrent writes preserve the newer payload version), `file` (download / pick a `.poofsave.json`). AI: `chainAi` over `bridgeAi` (Poof Bridge) and `keyAi` (stub) in the manifest's `playerProviders` order. Game side: `connectHost` and `createLocalStore`. Save hashes use a pure-TS sha256 (`crypto.subtle` is absent on a LAN http page); `standard/test/engine-save-hash.test.ts` pins it to engine-core's |
| `@pof-std/engine-play` | no | the dev player: `npm run play -- <gameDir> [--port N] [--lan]` serves the host page (status strip: fps, tier, bridge, stores) and the game at `/game/` (CSP `sandbox allow-scripts`) from a valid `game.poof.json`. Sample game in `engine-play/sample/`; `e2e/browserCheck.ts` drives it in headless Chromium |
| `@pof-std/bridge` | no | Poof Bridge (`npm run bridge`), see below |

### No 3D engine

Poof makes its 3D games in Godot 4 (owner's decision, 2026-12-22). Poof's own 3D runtime (thirteen packages, a Rust
kernel, the cooked-world formats `pof.world/1` and `pof.catalog/2`, and the trial evidence) was built and measured
from 2026-12-18 to 2026-12-22 and then removed; commit `d5502f603` is the last one that holds it. What it taught is in the
registry, domain `game-production`: `engine-selection-by-trial`, `reactive-character-motion`, `motion-quality-gating`,
`runtime-observation-evidence`. The Poof engine that stays (`engine-core` and its neighbours) is the 2D browser engine.

### Engine core law

`engine-core` never reads a clock, timer, ambient random source or global; `test/determinism.test.ts`
holds the canary, and a self-test proves each pattern fires. Time enters only as frames (`tick`) and
press frames stamped by the input layer. Randomness is the `RngState` inside the battle state, every
draw logged with its purpose. A step never changes its input, and a JSON round-trip of any state
changes nothing: same seed and commands give the same replay hash. Timing is graded by the press's
own frame against the impact frame; Assist widens only the clean half-width. A battle fields at most
3 foes. An unknown hook, effect, skill, unit or status is refused at load with `{file, path}`. A save
with a newer `v` is refused; an older one goes through the game's migration chain.

**Finding (2026-12-18):** Chromium denies IndexedDB and localStorage to the opaque-origin game
frame (`SecurityError`), so the `local` store reports `unavailable` inside the Poof host; a game
hosted by Poof must declare `host` (or `file`) to persist.

### Poof Bridge (`@pof-std/bridge`)

The helper a player runs on their own computer so a browser game's host page (never the game
frame) can use the player's Claude Code or Codex subscription. No Poof servers.
`npm run bridge -- [serve] [--port 47321] [--lan] [--allow g1,g2]` (an option it does not know, or one
without its value, is refused: a mistyped `--allow` must not open the bridge to every game); `devices`, `revoke <device>`,
`allow <g1,g2> | --all`. State in `$POOF_BRIDGE_HOME` or `~/.poof/bridge` (`devices.json` keeps the
sha256 of each token, never the token). `cli.ts` installs a Node resolve hook for `@pof-std/*`, so
the package runs under plain Node 24.

- Protocol `pof.bridge/1`: `GET status` (any origin), `POST pair` (the 6-digit terminal code:
  single use, 5 min, rotated after 5 wrong tries), `POST ai` (bearer token). Refusals use the
  `pof.ai/1` vocabulary; malformed bodies are 400 `{error:'bad-request', issues}`.
- Admission: loopback and private/link-local peers only; CORS reflects the origin and answers
  Private Network Access preflights.
- Guards: per-device and per-game cap (20/min), prompt cap (32k chars), 60 s timeout, 2 concurrent
  children; revocation aborts a device's in-flight call within 2 s.
- Providers implement `{ id, available(), run(req, signal) }`; every child goes through one spawn
  door (prompt on stdin, empty temp cwd, metered API keys stripped, tree-kill by PID).
  `claude-code`: `-p --output-format json --tools "" --restricted --strict-mcp-config --max-turns 1`.
  `codex`: `exec -s read-only --ignore-user-config` with its tool features disabled.
- Open: a phone on Wi-Fi reaching the bridge from an `https` host page is mixed content (untested);
  the subscription terms of each provider must be checked before players use it.

What a story save holds, and what a step retraced lands on (2026-12-23):

- A save's `play` keeps, beside the walk, what the ways ahead need to land where the player saw them land: `rolls` (a
  checked choice's roll) and `moves` (what a heart game's talk moved), both by walk index and both optional. A save
  written before `moves` existed has no such key and opens as it did; `story-player/test/fixtures/saves.before-moves.json`
  is a file the older player wrote, and `talkMoves.test.ts` opens every save in it.
- In a live world the scenes written ahead belong to one story and to the way taken through it (`AheadBook` in
  `story-player/src/world/divert.ts`). Where a way landed is settled the first time it is taken, so back, forward and
  skip go where a press went. The book lives as long as the page, so a save keeps where the ways ahead had landed
  (`play.lands`, by walk index, only where that is not the screen the way names). Without it, as in every save written
  before it, or when the run is gone, forward goes by the written way.
- A save that stands in a live scene is opened only with its run. A run that cannot be read (`runs` rejects) leaves the
  save and the page as they are and says so; a run that is gone (`runs` answers `undefined`) cuts the save back to its
  last written screen and tells the player.
- The pages that list saves show each one in the game of its own run (`gameOf` in `story-player/src/state/slots.ts`). The
  player reads those runs once, after the saves; until one is read its saves go by their last written screen.
- A timed choice counts from the choices appearing: its clock holds under a menu, in a hidden tab and under a live talk.

Two copies of the story engine exist until Gravitone consumes these packages: the copy here is the
one that moves forward, and `standard/PROVENANCE.md` names the source commit a later port starts from.

## Boundaries

Enforced by `standard/test/boundaries.test.ts`, which walks every `packages/*/src` file and reads
its import, export-from, dynamic-import and require specifiers. Its self-tests prove each rule
fires on a sample.

- Nothing under `standard/` imports `@/…`, any path into the app's `src/`, or `next` / `next/*`.
- A package whose `package.json` has `"pofStd": { "browser": true }` imports no `node:*` module and
  no bare Node builtin (`fs`, `path`, `child_process`, `crypto`, `os`, `url`, `http`, `https`,
  `net`, `worker_threads`). `contracts` is browser-safe.
- Cross-package imports use `@pof-std/<package>`. Relative imports carry their `.ts` / `.tsx`
  extension. ESM only, erasable TypeScript only (no `enum`, `namespace`, parameter properties;
  `erasableSyntaxOnly` enforces it).
- Third-party dependencies resolve from the repo-root `node_modules`, and each package declares the
  ones it uses with the root's version range, so the Standard can later be installed alone.

## The formats (`@pof-std/contracts`)

Every format has a zod schema, an inferred type, a format constant and a `parseX(input: unknown)`
that returns `{ ok: true, value } | { ok: false, issues: { path, message }[] }` and never throws.
`path` is dotted (`files.1.path`; `''` is the root). Objects are strict: an unknown key is an
issue. Optional keys are omitted, never `null`. Shared primitives (`common.ts`): `Slug`,
`SemVer` (no build metadata), `Sha256` (lowercase), `RelPath` (posix, relative, no `..`, no
backslash, no drive letter, and no `.` or empty segment so each file has one spelling), `IsoTime`
(UTC `Z` only), `HttpsUrl`. Format ids, field names and enum values are a contract; a change is a
new format version. Fixtures for every format sit in `packages/contracts/fixtures/`
(`<name>.valid.json`, `<name>.invalid.json`).

**`pof.package/1`** (`pof.package.json`). The manifest of one web-playable package: id, semver,
title, the engine (`story`: a game file plus a player; `web`: one entry page), every file with
its sha256 and size, the AI block, an audience rating, the AI disclosure, author, license (SPDX
or `proprietary`) and build provenance. File paths are unique, and every path the engine names is
listed in `files`, so a package can be verified file by file.

**AI block.** `ai.capabilities[]` says what the game may ask a model for: a `kind` (text, image,
speech), `modes` in order of preference (`none`, `player`, `developer`, `device`), and a
`fallback`. A `none` capability is exactly `['none']` with fallback `authored`. A `developer`
endpoint is present if and only if `developer` is one of the modes. The game never holds a key;
the host decides who serves.

**`pof.ai/1`.** The messages between a game and its host: `ai.request` (messages, an optional
JSON-schema for structured output, an optional image prompt), `ai.result` (either an output with
where it ran and its usage, or a refusal reason from a closed list), `ai.status` and
`ai.status.result`. `isAiMessage` is a cheap structural check for a message listener;
`parseAiMessage` validates the body.

**`pof.evidence/1`** (`build/evidence/<kind>.json`). One machine-written check result from a game
repo, pinned to the commit it ran at, with optional counts, metrics and artifact paths (relative
to the evidence dir). Counts are optional in the format, but a pass without them, or with nothing counted,
proves nothing in Poof. It generalises `pof.godot-evidence/1` (see
[game-workspaces.md](game-workspaces.md)): `fromGodotEvidence` converts a legacy file, mapping
`godotVersion` to `engine: { kind: 'godot', version }` and normalising an offset `builtAt` to the
same instant in UTC; `parseAnyEvidence` accepts either.

**`pof.game/1`** (`pof.game.json`). The manifest at a game repo's root: id, title, the framework
it follows, the engine kind (`ue5`, `godot`, `web`, `story`), and its design and evidence folders
(evidence defaults to `build/evidence`).

**`pof.framework/1`** (`framework.json`). A know-how pack for one genre on one engine: pillars,
rules (each with its source, the version that introduced it and, when one exists, the check that
proves it), the evidence kinds a game produces, and the rubric an analysis pass scores against.
Pillar, rule and dimension ids are unique.

**`pof.knowhow-proposal/1`.** A proposed new rule for a framework, with a pass fixture and a fail
fixture and the reason. The rule must name its `check`: a rule that cannot be checked cannot be
proven, so it cannot be proposed.

**`pof.dimensions/1`.** The default list of a game's design decisions: eight areas and the decisions
in each (`area.key` ids, who answers each), as tested on the Floor Plan. A genre pack may add
decisions with `extendDimensions`, never redefine one.

**`pof.status-snapshot/4`.** One game's project status as the Floor Plan reads it: decisions with
state, answer and provenance (who, when, the source file, the evidence), ranked problems with
cause, mover and choices, readiness, history, the owner's pending clicks, the agent's views of each
room and the hall, and the launch countdown. Poof assembles it
from its own database; see [project-status.md](./project-status.md).

**Engine formats.** `pof.engine-game/1` (`game.poof.json`): a Poof-engine game's content
manifest: data files in load order, the hooks module, `saves.stores` (`local` | `host` | `file`,
the developer's choice; the host refuses the rest), the AI block, and `playerProviders` (per
`player` capability: `bridge` and/or `key` in preference order). `pof.save/1`: one save envelope
in every store (`v` = the game's payload version, `gameRev`, slot `auto|quick|manual-N`, `hash` =
sha256 of the canonical payload JSON). `pof.host/1`: the postMessage protocol between a sandboxed
game frame and its host (hello/welcome, lifecycle, save list/get/put/delete/import, answers by id
with a closed refusal list; `pof.ai/1` rides the same channel). `pof.bridge/1`: Poof Bridge's HTTP
protocol (status, pair, ai).

**Certification.** `pof.challenge/1` binds a package hash to a fresh 32-byte nonce (base64url),
a suite and an expiry; `issuer: 'local'` is self-issued. `pof.transcript/1` is the runner's answer:
every check with its tier (`security`, `playability`, `originality`, `analysis`) and status, a
`reason` on every `fail` or `deferred`, an optional model analysis pinned by prompt and response
hashes, and an optional ed25519 signature. `pof.certificate/1` grades a transcript (score 0..100,
a free-string grade in this version, and how far it was verified).

## Gates

| Gate | Command | Covers |
|------|---------|--------|
| Typecheck | `node node_modules/@typescript/native/bin/tsc -p standard/tsconfig.json --noEmit` | every package's `src` and `test`, `standard/test`, and the starter games in `standard/starters` |
| Tests | `vitest run --config standard/vitest.config.ts` | contract fixtures and rules, the boundary test, the engine and player suites, the know-how gate, the starter games (`standard/test/starter*.test.ts`: contract, shipped checks, stories, pages, sound, page roles) |
| Both | `npm run check:standard` (repo root) or `npm run validate` in `standard/` | the two above, in order |

The Standard has no lint gate yet: `eslint.config.mjs` ignores `standard/**`. The root
`npm run typecheck` excludes `standard/`, and the root vitest run does not include its tests; it
is gated by `check:standard`. `npm run validate` runs its two halves as the parts `standard types` and `standard tests`.
A hook there has 60 s, a test 20 s (`standard/vitest.config.ts`): closing a headless browser on a busy machine takes longer
than vitest's 10 s default.

One suite is not ported: the player's save-store tests need the `fake-indexeddb` dev dependency,
which this repo does not install (`standard/PROVENANCE.md` lists it).

## How the PoF app imports it

The root `tsconfig.json` maps `@pof-std/*` to `./standard/packages/*/src/index.ts` and enables
`allowImportingTsExtensions` (the Standard's sources import with `.ts` extensions); the root
`vitest.config.ts` has the same mapping as a regex alias beside `@`. App code imports
`@pof-std/contracts` like any module; `src/__tests__/lib/standard/contractsImport.test.ts` proves
the seam by parsing a Standard fixture from the app's test runner. The dependency runs one way:
the app may import the Standard, never the reverse.
