/**
 * Server-only (fs + SQLite): the owner points a known game at another folder (it was moved, or there are two copies).
 * Only the row's folder and last known title change: the id, the date it was added and everything Poof keeps under the
 * id stay. Nothing is copied, deleted or written in either folder.
 *
 * Without `confirm` nothing changes: the answer says what would happen, for the owner to read and agree to.
 */
import type { MoveGameOutcome } from '@/lib/games/gameSummary';
import { summaryOf } from '@/lib/games/gameSummary';
import type { Result } from '@/types/result';
import { checkGameFolder, gameRootEnvVar, readGameManifestAt, rootKey } from './gameFolder';
import { getRegisteredGamesDb, listRegisteredRows, moveRegisteredRow } from './registeredDb';
import type { RegisteredGamesDeps } from './registeredGames';
import { toGameDef } from './toGameDef';

export interface MoveGameInput {
  root: unknown;
  /** The game being pointed elsewhere; absent = the one the folder's manifest names. */
  id?: unknown;
  confirm?: unknown;
}

/** What is at the folder Poof reads now, in words for the owner. */
function oldFolderWords(from: string, id: string, deps: RegisteredGamesDeps): string {
  const old = readGameManifestAt(from, deps);
  if (old.ok && old.data.id === id) return `There are two copies of this game: the old folder ${from} still holds it too.`;
  if (!old.ok && old.error === `folder ${from} is not on disk`) return `The old folder ${from} does not answer (moved, deleted, or its drive is not connected).`;
  return `The old folder ${from} is still there, but it cannot be read as this game.`;
}

export function moveGame(input: MoveGameInput, deps: RegisteredGamesDeps = {}): Result<MoveGameOutcome, string> {
  const checked = checkGameFolder(input.root, deps);
  if (!checked.ok) return checked;
  const { abs, manifest } = checked.data;
  const db = deps.db ?? getRegisteredGamesDb();
  const rows = listRegisteredRows(db);
  const id = typeof input.id === 'string' && input.id ? input.id : manifest.id;
  const row = rows.find((r) => r.id === id);
  if (!row) return { ok: false, error: `"${id}" is not a registered game` };
  const other = rows.find((r) => r.id !== id && rootKey(r.root) === rootKey(abs));
  // Said first: advice to change the id in that file would break the other game.
  if (other) return { ok: false, error: `${abs} is the folder of another game Poof knows, "${other.title ?? other.id}" (${other.id}). Give the folder where "${id}" is now` };
  if (manifest.id !== id) {
    return { ok: false, error: `pof.game.json in ${abs} names "${manifest.id}", and this game is "${id}". If it is the same game, put "id": "${id}" in that file and try again; nothing is lost. If not, that is another game's folder.` };
  }
  const variable = gameRootEnvVar(id);
  if ((deps.env ?? process.env)[variable]?.trim()) {
    return { ok: false, error: `${variable} is set where Poof runs, and it decides the folder of this game. Change or remove it and restart Poof` };
  }
  const game = toGameDef(manifest, abs);
  const base = { id, from: row.root, to: abs };
  if (rootKey(row.root) === rootKey(abs)) return { ok: true, data: { ...base, moved: false, same: true, says: `Poof already reads this game from ${abs}.` } };
  const says = `Poof will read ${manifest.title} from ${abs} from now on. ${oldFolderWords(row.root, id, deps)} Everything Poof keeps about the game stays: its decisions, records and proofs. Nothing is copied or deleted.`;
  if (input.confirm !== true) return { ok: true, data: { ...base, moved: false, says } };
  moveRegisteredRow(db, id, abs, manifest.title);
  return { ok: true, data: { ...base, moved: true, says, game: summaryOf(game, false, abs) } };
}

/** What an agent, or anything that is not the page, is told when it asks to move a game. */
export function agentMoveRefusal(id: unknown): string {
  const game = typeof id === 'string' && id ? `"${id}"` : 'a game';
  return `Only the owner can point Poof at another folder for ${game}, from a click on the page, so nothing was changed. `
    + 'Nothing is lost: its decisions, records and proofs are kept in Poof under its id, so keep the id in pof.game.json as it is. '
    + 'Ask the owner to open Poof, choose "Add a game" (or open this game) and give the new folder.';
}
