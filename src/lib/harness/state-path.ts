import * as fs from 'fs';
import * as path from 'path';

/** Any one of these is left by a run, the runs older than `run-meta.json` included. */
const RUN_FILES = ['run-meta.json', 'harness-config.json', 'game-plan.json'];

/**
 * The picture reads serve files, so they answer only for the live run's folder or one a run wrote.
 * Else any page could show pictures out of any folder on this machine that has a `screenshots` folder.
 */
export function runFolderError(statePath: string, livePath: string | undefined): string | null {
  const refused = statePathError(statePath);
  if (refused) return refused;
  if (livePath && path.resolve(livePath) === path.resolve(statePath)) return null;
  if (RUN_FILES.some((f) => fs.existsSync(path.join(statePath, f)))) return null;
  return `no harness run has its files at ${statePath}`;
}

/**
 * The `?statePath=` override of the harness reads. These are plain GETs, so any page the browser
 * has open can send one: a network path would make this machine open a connection, and offer the
 * user's Windows login, to a server that page chose. Refused before any file call.
 */
export function statePathError(statePath: string): string | null {
  return /^[\\/]{2}/.test(statePath.trim()) ? 'statePath must be a folder on this machine, not a network path' : null;
}
