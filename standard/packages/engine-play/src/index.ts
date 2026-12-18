/**
 * `@pof-std/engine-play` - the Poof engine dev player (Node + vite; not browser-safe).
 *
 * `createPlayServer` serves the host page and a game folder in a sandboxed iframe; `cli.ts` is
 * its command line. The host page itself lives in `src/web/`.
 */
export * from './args.ts';
export * from './manifest.ts';
export * from './server.ts';
