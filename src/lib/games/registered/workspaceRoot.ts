/**
 * Server-only: where PoF keeps its OWN management state for a registered game (WP-H1) —
 * `<dirname(resolveDbPath(env))>/workspaces/<gameId>/`, beside the SQLite DB (`~/.pof/workspaces/<id>/` by default,
 * the `POF_DB_PATH` folder under a test or e2e override). Never inside the PoF repo, and never inside the game's
 * repo: the game's content is the creator's, PoF's bookkeeping about it is PoF's.
 *
 * The folder is created lazily, on the first call that asks for it (`create`, default true).
 */
import fs from 'node:fs';
import path from 'node:path';
import { resolveDbPath } from '@/lib/db';
import { isWellFormedGameId } from '@/lib/games/types';

type Env = Readonly<Record<string, string | undefined>>;

export interface WorkspaceRootOptions {
  env?: Env;
  /** Create the folder when absent. Default true. */
  create?: boolean;
}

/** The workspace folder of a registered game. Throws for a malformed id (an id is a path segment here). */
export function workspaceRootFor(gameId: string, opts: WorkspaceRootOptions = {}): string {
  if (!isWellFormedGameId(gameId)) throw new Error(`workspace root: "${gameId}" is not a well-formed game id`);
  const dir = path.join(path.dirname(resolveDbPath(opts.env ?? process.env)), 'workspaces', gameId);
  if (opts.create !== false) fs.mkdirSync(dir, { recursive: true });
  return dir;
}
