/**
 * The built-in games: a stored record names the world it was made for, and that world has one game. A record that names no
 * world is the sample's; one that names an unknown world is nobody's, so it never lands on the sample's plan unsaid.
 */
import { describe, it, expect } from 'vitest';
import { GAMES, builtInGame, gameOfRecord, getGame } from '@/lib/games/registry';
import { BUILT_IN_GAME_IDS } from '@/lib/games/types';
import { CANON_PROFILES } from '@/lib/games/canonProfiles';
import { DECLARED_CATALOGS } from '@/lib/records/vocabulary';

describe('gameOfRecord', () => {
  it.each([[{}, 'pof'], [{ provenance: {} }, 'pof'], [{ provenance: { canonProfile: 'diablo1' } }, 'pof'], [{ provenance: { canonProfile: 'gtai' } }, 'gtai'], [{ provenance: { canonProfile: 'nope' } }, null]] as const)('%j -> %s', (record, game) => {
    expect(gameOfRecord(record)).toBe(game);
  });
});

describe('the built-in games', () => {
  it('resolve by their id; any other id is no built-in', () => {
    for (const id of BUILT_IN_GAME_IDS) expect(builtInGame(id)?.id).toBe(id);
    expect(builtInGame('nope')).toBeNull();
    expect(() => getGame('nope')).toThrow(/Unknown game "nope".*pof, gtai/);
  });
  it('every world has exactly one game', () => {
    const owned = BUILT_IN_GAME_IDS.flatMap((id) => GAMES[id].canonProfiles ?? []);
    expect([...owned].sort()).toEqual(Object.keys(CANON_PROFILES).sort());
  });
  it('gtai shows only catalogs that have a name and a room', () => {
    const known = new Set(DECLARED_CATALOGS.map((c) => c.id));
    expect((GAMES.gtai.records as readonly string[]).filter((id) => !known.has(id))).toEqual([]);
  });
  it('gtai is locked on Godot 4.7.2, its root is the sibling game repo, and it keeps its design truth in games/gtai', () => {
    expect(GAMES.gtai.engine).toEqual({ kind: 'godot', version: '4.7.2', root: '../gtai', otherRoots: ['../rtai'] });
    expect(GAMES.gtai.designDir).toBe('games/gtai');
  });
});
