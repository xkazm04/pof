/**
 * Server-only: who the weapons and enemies of a test are on the Floor Plan (their name, their page, what a thought hands over),
 * what the game has now that the test did not include, and what changed after it ran.
 */
import path from 'node:path';
import type { CombatSide } from '@/lib/floor/model/combat';
import type { FloorGame } from '../game';
import { titleOf } from '../l2/entry';
import { enemyName } from '../l2/enemyWords';
import type { RawSide } from './format';
import { changedAt } from './history';
import { known, labOf, match, plainKey, type Known, type SideKind } from './known';

export interface Used { weapons: Known[]; enemies: Known[]; raw: { weapons: RawSide[]; enemies: RawSide[] } }

function side(game: FloorGame, kind: SideKind, raw: RawSide, lost: string[], used: Known[]): CombatSide {
  const hit = match(game, kind, raw);
  if (raw.record && hit?.ref !== raw.record) lost.push(raw.record);
  if (hit) used.push(hit);
  const name = raw.name ?? hit?.name ?? (kind === 'enemies' ? enemyName(raw.id) : titleOf(raw.id));
  return { id: raw.id, name, ...(hit?.page ? { page: hit.page } : {}), ...(hit?.tell ? { tell: hit.tell } : {}) };
}

export function sidesOf(game: FloorGame, weapons: RawSide[], enemies: RawSide[]): { weapons: CombatSide[]; enemies: CombatSide[]; used: Used; lost: string[] } {
  const lost: string[] = [], used: Used = { weapons: [], enemies: [], raw: { weapons, enemies } };
  return {
    weapons: weapons.map((s) => side(game, 'weapons', s, lost, used.weapons)), enemies: enemies.map((s) => side(game, 'enemies', s, lost, used.enemies)), used, lost,
  };
}

/** Weapons and enemies the game has now that the test did not include, by name. */
export function unmeasuredOf(game: FloorGame, used: Used): { weapons: string[]; enemies: string[] } {
  const of = (kind: SideKind) => {
    const tested = new Set(used.raw[kind].flatMap((s) => [plainKey(s.id), plainKey(s.name ?? s.id)]));
    const refs = new Set(used[kind].map((k) => k.ref ?? k.key));
    return known(game, kind).filter((k) => k.now && !refs.has(k.ref ?? k.key) && !k.match.some((m) => tested.has(m))).map((k) => k.name);
  };
  return { weapons: [...new Set(of('weapons'))], enemies: [...new Set(of('enemies'))] };
}

export interface Ran { iso: string; dayOnly: boolean }
export interface Change { what: string; iso: string }

const after = (iso: string, ran: Ran): boolean => (ran.dayOnly ? iso.slice(0, 10) > ran.iso.slice(0, 10) : Date.parse(iso) > Date.parse(ran.iso));
const latest = (all: (string | null | undefined)[]): string | undefined => all.filter((x): x is string => !!x).sort().pop();

/** The tables a lab game keeps each side in, relative to the game's folder. */
function tablesOf(game: FloorGame, kind: SideKind): string[] {
  const cfg = labOf(game)?.cfg;
  if (!cfg) return [];
  if (kind === 'enemies') return cfg.tables.enemies ? [cfg.tables.enemies] : [];
  const held = cfg.tables.weapons ? path.posix.join(path.posix.dirname(cfg.tables.weapons), 'melee_weapons.json') : undefined;
  return [cfg.tables.weapons, cfg.tables.melee, held].filter((f): f is string => !!f);
}

/** What changed after the test ran, as far as the game's history and the records can say; nothing is claimed where they can not. */
export function changesSince(game: FloorGame, ran: Ran, used: Used): Change[] {
  const out: Change[] = [];
  for (const [kind, one] of [['weapons', 'weapon'], ['enemies', 'enemy']] as const) {
    const table = latest(tablesOf(game, kind).map((rel) => changedAt(game.root, rel)));
    if (table && after(table, ran)) out.push({ what: `${one} table`, iso: table });
    // A record first written after the test says nothing about a change; one that was there and moved since does.
    const record = latest(used[kind].map((k) => (k.written && !after(k.written.createdAt, ran) && after(k.written.updatedAt, ran) ? k.written.updatedAt : null)));
    if (record) out.push({ what: `record of a tested ${one}`, iso: record });
  }
  return out;
}
