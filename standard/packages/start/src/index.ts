/**
 * `@pof-std/start` - `poof-start`: a new game in its own folder from a genre starter (Node only).
 *
 * `runStart` is the whole flow with its outside world passed in; `cli.ts` wires the real one.
 * The player itself (`play.ts`, which loads vite) is not re-exported here.
 */
export * from './args.ts';
export * from './starters.ts';
export * from './target.ts';
export * from './scaffold.ts';
export * from './git.ts';
export * from './run.ts';
