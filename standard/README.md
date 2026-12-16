# The PoF Standard

A headless core for web-playable games: a package format, the contracts every tool exchanges, and
(in later packages) a story-game engine and player, a model broker, a sandbox, a certifier and
gated know-how packs. It runs without the PoF app; the app imports it.

## Packages

| Package | Browser-safe | What it holds |
|---------|--------------|---------------|
| `@pof-std/contracts` | yes | zod schemas, types and non-throwing parsers for `pof.package/1`, the AI block and `pof.ai/1`, `pof.evidence/1`, `pof.game/1`, `pof.framework/1`, `pof.knowhow-proposal/1`, `pof.challenge/1`, `pof.transcript/1`, `pof.certificate/1` |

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

It runs `tsgo -p standard/tsconfig.json --noEmit`, then `vitest run --config standard/vitest.config.ts`.
Inside `standard/`, `npm run validate` does the same. There is no lint gate yet.

Architecture: `docs/architecture/standard.md`.
