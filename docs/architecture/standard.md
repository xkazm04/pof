# The Standard (`standard/`)

The Standard is the headless core of PoF as an open, locally run hub for AI-assisted game
developers. It lives in `standard/` inside this repo but is built as a separate package set: it
does not import the Next app, and the app imports it only through one alias. Version `0.1.0`
(`STANDARD_VERSION`).

It will hold a package format for web-playable games, a story-game engine and player, a model
broker, a sandbox, a certifier and gated know-how packs. Today it holds the first package,
`contracts`: the wire formats every other package builds against.

## Home and layout

```
standard/
  package.json            pof-standard (private, ESM, workspaces: packages/*)
  tsconfig.base.json      strict, noEmit, bundler resolution, .ts-extension imports, erasable syntax only
  tsconfig.json           paths: @pof-std/* -> ./packages/*/src/index.ts (+ the story-engine deep alias)
  vitest.config.ts        regex aliases for @pof-std/<name> and @pof-std/story-engine/<module>; environment node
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
| `@pof-std/knowhow` | no | loads and validates framework packs, holds the check registry (`editorial-tells`, `fingerprint-unique`), and runs the proposal gate: a rule lands only when its check fails the failing fixture and passes the passing one |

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
to the evidence dir). It generalises `pof.godot-evidence/1` (see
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

**Certification.** `pof.challenge/1` binds a package hash to a fresh 32-byte nonce (base64url),
a suite and an expiry; `issuer: 'local'` is self-issued. `pof.transcript/1` is the runner's answer:
every check with its tier (`security`, `playability`, `originality`, `analysis`) and status, a
`reason` on every `fail` or `deferred`, an optional model analysis pinned by prompt and response
hashes, and an optional ed25519 signature. `pof.certificate/1` grades a transcript (score 0..100,
a free-string grade in this version, and how far it was verified).

## Gates

| Gate | Command | Covers |
|------|---------|--------|
| Typecheck | `tsgo -p standard/tsconfig.json --noEmit` | every package's `src` and `test`, and `standard/test` |
| Tests | `vitest run --config standard/vitest.config.ts` | contract fixtures and rules, the boundary test, the engine and player suites, the know-how gate |
| Both | `npm run check:standard` (repo root) or `npm run validate` in `standard/` | the two above, in order |

The Standard has no lint gate yet: `eslint.config.mjs` ignores `standard/**`. The root
`npm run typecheck` excludes `standard/`, and the root vitest run does not include its tests; it
is gated by `check:standard`, which `npm run validate` runs last.

One suite is not ported: the player's save-store tests need the `fake-indexeddb` dev dependency,
which this repo does not install (`standard/PROVENANCE.md` lists it).

## How the PoF app imports it

The root `tsconfig.json` maps `@pof-std/*` to `./standard/packages/*/src/index.ts` and enables
`allowImportingTsExtensions` (the Standard's sources import with `.ts` extensions); the root
`vitest.config.ts` has the same mapping as a regex alias beside `@`. App code imports
`@pof-std/contracts` like any module; `src/__tests__/lib/standard/contractsImport.test.ts` proves
the seam by parsing a Standard fixture from the app's test runner. The dependency runs one way:
the app may import the Standard, never the reverse.
