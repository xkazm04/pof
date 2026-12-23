/**
 * An archetype's ability names become `spellbook` links by name; a name with no spellbook entry is
 * dropped without a trace. Measured 2026-12-23: 8 of 287 resolve. Filling the gap is a content
 * decision (spellbook entries or an alias map), so this pins the count: it may only grow, and a
 * renamed spellbook entry that silently unlinks a creature goes red here.
 */
import { describe, it, expect } from 'vitest';
import { ARCHETYPES } from '@/lib/seed-data/sub_bestiary/data';
import { seedBestiaryEntries } from '@/lib/catalog/seed-bestiary';
import { seedSpellbookEntries } from '@/lib/catalog/seed-spellbook';

const RESOLVED_FLOOR = 8;

describe('bestiary ability links', () => {
  const links = seedBestiaryEntries().flatMap((e) => (e.links ?? []).filter((l) => l.role === 'ability'));

  it('never resolves fewer names than it does today', () => {
    const named = ARCHETYPES.flatMap((a) => a.abilities).length;
    expect(links.length).toBeLessThanOrEqual(named);
    expect(links.length, 'raise RESOLVED_FLOOR when abilities are added').toBeGreaterThanOrEqual(RESOLVED_FLOOR);
  });

  it('every link points at a spellbook entry that exists', () => {
    const ids = new Set(seedSpellbookEntries().map((s) => s.id));
    expect(links.filter((l) => !ids.has(l.entityId))).toEqual([]);
  });
});
