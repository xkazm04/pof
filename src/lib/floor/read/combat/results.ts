/**
 * Server-only: the grids. Where they come from: the pointers an agent recorded (`gs_combat`), and for the game whose files
 * Poof reads itself the file its enemy register names for the `ttk_band` check. Each is read live from the file.
 */
import { listCombat } from '@/lib/game-status/combat';
import type { CombatResult } from '@/lib/floor/model/combat';
import { dayWords } from '../derive';
import type { FloorGame } from '../game';
import { arr, obj, str } from '../l2/catalog';
import { enemyTables } from '../l2/enemyTables';
import { placesOf } from '../places';
import { storeRead } from '../storeRead';
import { readCombatFile } from './file';
import type { RawCombat } from './format';
import { changedAt } from './history';
import { changesSince, sidesOf, unmeasuredOf } from './sides';

interface Pointer { id: string; title: string; file: string; note?: string; by?: string }

const REGISTER_TITLE = 'Every weapon against every enemy';

/** The test the game's own enemy register points at as current, when it points at one Poof can take. */
function registered(game: FloorGame): Pointer | undefined {
  const register = enemyTables(game)?.sibling('enemy_register');
  const stage = arr(register?.stages).map(obj).find((s) => s?.id === 'ttk_band');
  const file = str(stage?.source);
  return file ? { id: 'register', title: REGISTER_TITLE, file: file.replace(/\\/g, '/') } : undefined;
}

export function combatPointers(game: FloorGame): Pointer[] {
  const stored = storeRead('the recorded combat tests', [], () => listCombat(game.db, game.id))
    .map((r): Pointer => ({ id: r.id, title: r.title, file: r.file, by: r.by, ...(r.note ? { note: r.note } : {}) }));
  const own = registered(game);
  if (!own || stored.some((p) => p.file === own.file)) return stored;
  return [...stored, stored.some((p) => p.id === own.id) ? { ...own, id: 'register-current' } : own];
}

/** The file's own word, else the game's history; never the time of the copy. */
function ranAtOf(game: FloorGame, raw: RawCombat, file: string, inGame: boolean): CombatResult['ranAt'] {
  if (raw.ranAt) return { iso: new Date(raw.ranAt).toISOString(), from: 'file' };
  const at = inGame ? changedAt(game.root, file) : null;
  return at ? { iso: at, from: 'history' } : null;
}

function resultOf(game: FloorGame, p: Pointer, raw: RawCombat, inGame: boolean, notes: string[]): CombatResult {
  const ran = ranAtOf(game, raw, p.file, inGame);
  const { weapons, enemies, used, lost } = sidesOf(game, raw.weapons, raw.enemies);
  for (const l of lost) notes.push(`\u201C${p.title}\u201D names the record ${l}, which the game does not have.`);
  const older = ran ? changesSince(game, { iso: ran.iso, dayOnly: ran.from === 'file' && raw.ranAt?.length === 10 }, used)
    .map((c) => `The ${c.what} changed on ${dayWords(c.iso)}, after this test.`) : [];
  const note = [p.note, ...raw.notes].filter(Boolean).join(' ');
  return {
    id: p.id, title: p.title, file: p.file, ranAt: ran, limit: raw.limit, runs: raw.runs, middle: raw.middle, weapons, enemies, views: raw.views,
    older, unmeasured: unmeasuredOf(game, used), ...(p.by ? { by: p.by } : {}), ...(note ? { note } : {}),
  };
}

export function combatResults(game: FloorGame, notes: string[]): CombatResult[] {
  const places = placesOf(game.id);
  const out: CombatResult[] = [];
  for (const p of combatPointers(game)) {
    const read = readCombatFile(game.id, p.file, places);
    if (!read.ok) { notes.push(`\u201C${p.title}\u201D can not be shown: ${read.error}.`); continue; }
    out.push(resultOf(game, p, read.data.raw, read.data.place === 'game-root', notes));
  }
  // Newest test first; one nobody can date stands after those that have a date.
  return out.sort((a, b) => (b.ranAt?.iso ?? '').localeCompare(a.ranAt?.iso ?? ''));
}
