# The PoF Standard

A headless core for web-playable games: a package format, the contracts every tool exchanges, a
story-game engine and its browser player, gated know-how packs, and (in later packages) a pack
step, a model broker, a sandbox and a certifier. It runs without the PoF app; the app imports it.

## Packages

| Package | Browser-safe | What it holds |
|---------|--------------|---------------|
| `@pof-std/contracts` | yes | zod schemas, types and non-throwing parsers for `pof.package/1`, the AI block and `pof.ai/1`, `pof.evidence/1`, `pof.game/1`, `pof.framework/1`, `pof.knowhow-proposal/1`, `pof.challenge/1`, `pof.transcript/1` and `pof.certificate/1` |
| `@pof-std/story-engine` | yes | the decision-story game format (`pof.decision-game/1`) and its pure rules: parse, walk, run, reconcile, state search, validation. Imported by module: `@pof-std/story-engine/<module>` |
| `@pof-std/story-player` | yes | the React player for a story game: stage, shell pages, saves, input, audio, the model seams (`LiveSeam`, `WorldSeam`, `PaintSeam`), and a default frame so it draws a whole game alone |
| `@pof-std/knowhow` | no (reads files) | framework packs (`pof.framework/1`), the registry of pure checks, and the proposal gate |

Know-how data lives beside the packages in `knowhow/`: one folder per framework under
`knowhow/frameworks/`, proposals under `knowhow/proposals/` (see `knowhow/README.md`). Where the
engine and player came from, and what changed on the way, is in `PROVENANCE.md`.

## Boundaries

- No import of the PoF app: no `@/…`, nothing under the repo's `src/`, no `next`.
- A package with `"pofStd": { "browser": true }` imports no Node builtin (`node:*`, `fs`, `path`, …).
- Packages import each other as `@pof-std/<name>`; relative imports carry their `.ts` extension.
- ESM, strict TypeScript, erasable syntax only. Optional keys are omitted, never `null`.

`test/boundaries.test.ts` enforces the first two over every `packages/*/src` file.

## Gates

From the repo root:

```
npm run check:standard
```

It runs `node node_modules/@typescript/native/bin/tsc -p standard/tsconfig.json --noEmit`, then `vitest run --config standard/vitest.config.ts`.
Inside `standard/`, `npm run validate` does the same. There is no lint gate yet.

Architecture: `docs/architecture/standard.md`.
