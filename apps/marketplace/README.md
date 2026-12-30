# poof-marketplace

Poof's public marketplace front: a separate Next.js 16 app, exported as static HTML. It shares
nothing with the studio app in the repo's `src/`. Architecture, routes, data, art and gates:
[`docs/architecture/marketplace.md`](../../docs/architecture/marketplace.md).

```bash
# from the repo root
npm run check:marketplace                       # typecheck + lint + test
npm --prefix apps/marketplace run build         # static export -> apps/marketplace/out/
npm --prefix apps/marketplace run dev           # http://localhost:3002

# from apps/marketplace
npm run import-art                              # re-import the art from the contest sources (.contest/, git-ignored)
npm run import-showcase                         # /showcase/ media + playable builds (public/play/, git-ignored)
```

Rules that bind every change here:

- Import with `@m/` (this app's `src/`). Never `@/` or the repo's `src/`; `test/boundaries.test.ts` fails on it.
- No new npm dependency: everything resolves from the repo-root `node_modules`.
- No hex colours outside `src/tokens.css` (canvas/WebGL code uses `@m/tokens`). No raw `console`.
- Words a visitor reads are US English, without em dashes; `test/us-english.test.ts` fails on either.
- Absent data is an omitted key, never `null`.
- The pages are ports of contest winners: reproduce them; improvements go through `/perfect`.
