/**
 * A `setProduction` that replaces a part says what it took out, and one that names the mark of an older read is refused
 * with nothing written. The mark is the one `tools/pof-mcp` computes from the snapshot.
 */
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { ProductionCharacter } from '@pof-std/contracts';
import { partMark } from '@/lib/game-status/productionGuard';
import { setProduction } from '@/lib/game-status/productionWrites';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { setMeta, setView } from '@/lib/game-status/writes';

const G = 'lanternfall';
const now = new Date('2026-12-23T10:00:00.000Z');
let db: Database.Database;
beforeEach(() => { db = new Database(':memory:'); setMeta(G, { pitch: 'x' }, { db, now }); });
afterEach(() => { db.close(); });

const character = (id: string, labels: string[]): ProductionCharacter => ({
  id, name: id, acts: [], facets: { visual: { items: labels.map((label) => ({ label, state: 'done' as const })) } },
});
const stored = () => buildSnapshot(G, now, { db })!.production!;

describe('setProduction on a part read earlier', () => {
  it('pins the mark both sides compute', () => {
    expect(partMark([{ label: 'A', id: 'a' }])).toBe('cc76444b5fea');
  });

  it('refuses a stale mark with 409 and writes nothing, and takes a fresh one', () => {
    setProduction(G, { characters: [character('ines', ['Portrait'])] }, { db, now });
    const mark = partMark(stored().characters);
    setProduction(G, { characters: [character('ines', ['Portrait']), character('tovar', ['Idle'])] }, { db, now });

    const stale = setProduction(G, { characters: [character('ines', ['Portrait'])], basedOn: { characters: mark } }, { db, now });
    expect(stale).toMatchObject({ ok: false, status: 409 });
    expect(!stale.ok && stale.error).toContain('poof_status_get { part: "characters" }');
    expect(stored().characters).toHaveLength(2);

    const fresh = setProduction(G, { characters: [character('ines', ['Walk'])], basedOn: { characters: partMark(stored().characters) } }, { db, now });
    expect(fresh).toMatchObject({ ok: true, data: { removed: 'characters: 2 removed (ines visual "Portrait", tovar)' } });
  });

  it('says what an unmarked write removed, and nothing when it removed nothing', () => {
    const many = Array.from({ length: 12 }, (_, i) => character(`c${i}`, ['A']));
    setProduction(G, { characters: many }, { db, now });
    const r = setProduction(G, { characters: many.slice(0, 1) }, { db, now });
    expect(r.ok && r.data.removed).toBe('characters: 11 removed (c1, c2, c3, c4, c5, c6, c7, c8, and 3 more)');
    const same = setProduction(G, { characters: many }, { db, now });
    expect(same.ok && same.data.removed).toBeUndefined();
  });

  it('refuses a mark for a part the write does not give', () => {
    expect(setProduction(G, { characters: [], basedOn: { acts: 'x' } }, { db, now })).toMatchObject({ ok: false, status: 400 });
  });

  it('says which side of a view a setView took away', () => {
    setView(G, { target: 'tech', room: [{ type: 'text', text: 'a' }], hall: [{ type: 'text', text: 'b' }] }, { db, now });
    const r = setView(G, { target: 'tech', room: [{ type: 'text', text: 'c' }] }, { db, now });
    expect(r.ok && r.data.removed).toMatch(/hall/);
  });
});
