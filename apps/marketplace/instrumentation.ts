// Intentionally empty. The marketplace has no server, so it has nothing to instrument.
//
// This file exists only as a shield: with turbopack.root at the repo root (needed to resolve the
// root node_modules), Turbopack 16.5 otherwise finds the STUDIO's src/instrumentation.ts and tries
// to compile it into this app, failing on its `@/` imports. A project-level instrumentation file
// wins that lookup. Measured 2026-12-17 (next 16.5.0); delete it once Next stops looking outside
// the project directory, and the build stays green.
export function register(): void {}
