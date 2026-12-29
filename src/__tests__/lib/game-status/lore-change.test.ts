/** `changeLore` (`loreChange.ts`): merges into the stored lore, with the checks and counts of a whole write. */
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Lore } from '@pof-std/contracts';
import { setLore } from '@/lib/game-status/loreWrites';
import { changeLore } from '@/lib/game-status/loreChange';
import { floorGame } from '@/lib/floor/read/game';
import { WrittenLoreSchema, writtenLoreBuild } from '@/lib/floor/read/lore';

const G = 'lanternfall';
const T0 = new Date('2026-12-21T10:00:00.000Z');
const ASOF = '2026-12-22T10:00:00.000Z';
const load = () => import(path.resolve(process.cwd(), 'tools/pof-mcp/src/tools/loreGuide.ts')) as Promise<{ LORE_EXAMPLE: Lore }>;

let db: Database.Database;
let example: Lore;
beforeEach(async () => { db = new Database(':memory:'); example = structuredClone((await load()).LORE_EXAMPLE); });
afterEach(() => { db.close(); });

const o = () => ({ db, now: T0 });
const seed = () => { const r = setLore(G, example as unknown as Record<string, unknown>, o()); if (!r.ok) throw new Error(r.error); };
const change = (lore: Record<string, unknown>) => changeLore(G, { lore: { asOf: ASOF, ...lore }, by: 'Claude Code' }, o());
const stored = () => JSON.parse((db.prepare('SELECT body_json FROM gs_lore WHERE game_id = ?').get(G) as { body_json: string }).body_json) as Lore;
const lines = () => (db.prepare('SELECT what FROM gs_history WHERE game_id = ? ORDER BY id').all(G) as { what: string }[]).map((r) => r.what);
const errorOf = (r: ReturnType<typeof changeLore>) => (r.ok ? 'accepted' : r.error);
const ada = () => ({ ...example.characters[0], id: 'ada', name: 'Ada', mentions: { events: [], places: [], threads: [] } });

describe('changeLore', () => {
  it('replaces and adds entries, closes a hole, counts, and writes one line', () => {
    seed();
    const mara = { ...example.characters[0], name: 'Mara Vell' };
    const r = change({ characters: [mara, ada()], remove: { gaps: ['mara-secret'] } });
    expect(errorOf(r)).toBe('accepted');
    const lore = stored();
    expect(lore.characters.map((c) => c.name)).toEqual(['Mara Vell', 'Ada']);
    expect(lore.timeline).toHaveLength(1);
    expect(lore.asOf).toBe(ASOF);
    expect(lore.counts.characters.total).toBe(2);
    expect(lore.counts.gaps.total).toBe(0);
    expect(lines().at(-1)).toBe('Lore changed: 1 hole closed, 2 characters');
  });

  it('is read back with who wrote it and when', async () => {
    seed();
    const g = floorGame('gtai', { db, now: T0, root: null, snapshot: null });
    if (!g.ok) throw new Error('no game');
    db.prepare("UPDATE gs_lore SET game_id = 'gtai'").run();
    const built = await writtenLoreBuild(g.data);
    const read = WrittenLoreSchema.parse(built.ok ? built.data : null);
    expect(read).toMatchObject({ by: 'Claude Code', at: T0.toISOString(), lore: { counts: { gaps: { total: 1 } } } });
  });

  it('changes nothing when nothing differs', () => {
    seed();
    const r = change({ characters: [example.characters[0]], remove: { gaps: ['long-gone'] } });
    expect(r.ok && r.data).toEqual({ changed: false, note: 'Not there to remove: hole "long-gone".' });
    expect(stored().asOf).toBe(example.asOf);
    expect(lines()).toHaveLength(1);
  });

  it('runs the checks on the result and changes nothing when refused', () => {
    seed();
    expect(errorOf(change({ remove: { characters: ['mara'] } }))).toContain('hole "mara-secret" (about "mara")');
    expect(errorOf(change({ characters: [{ id: 'mara', name: 'Mara' }] }))).toContain('character "mara" > kind: is missing');
    expect(errorOf(change({ gaps: [example.gaps[0]], remove: { gaps: ['mara-secret'] } }))).toContain('both sent and removed');
    expect(errorOf(change({ counts: {}, nonsense: [] }))).toContain('nonsense');
    expect(lines()).toHaveLength(1);
  });

  it('is not stopped by a fault stored before the checks, and still refuses one in an entry it sends', () => {
    seed();
    const old = stored();
    old.characters[0].facets.identity = { state: 'done' };
    db.prepare('UPDATE gs_lore SET body_json = ? WHERE game_id = ?').run(JSON.stringify(old), G);
    expect(errorOf(change({ remove: { gaps: ['mara-secret'] } }))).toBe('accepted');
    expect(stored().gaps).toEqual([]);
    expect(errorOf(change({ characters: [{ ...old.characters[0], name: 'Mara Vell' }] }))).toContain('character "mara" (identity is done)');
    expect(errorOf(change({ characters: [{ ...ada(), facets: { ...ada().facets, look: { state: 'partial' } } }] }))).toContain('character "ada" (look is partial)');
  });

  it('points to setLore without stored lore, and never merges into what can not be read', () => {
    expect(errorOf(change({ gaps: [] }))).toContain('setLore');
    db.prepare("INSERT INTO gs_lore (game_id, body_json, by, updated_at) VALUES (?, '{\"old\":true}', 'agent', ?)").run(G, ASOF);
    const e = errorOf(change({ gaps: [example.gaps[0]] }));
    expect(e).toContain('can not be read');
    expect(e).toContain('setLore');
    expect(stored()).toEqual({ old: true });
  });
});


it('dates only entries changed by whole-document lore replacement', () => {
  seed();
  const next = stored();
  next.characters[0].name = 'Mara Vell';
  const now = new Date(ASOF);
  expect(setLore(G, next as unknown as Record<string, unknown>, { db, now }).ok).toBe(true);
  const times = db.prepare('SELECT at FROM gs_net_times WHERE game_id = ? AND node = ?');
  expect(times.get(G, 'lore:characters/' + next.characters[0].id)).toEqual({ at: ASOF });
  expect(times.get(G, 'lore:timeline/' + next.timeline[0].id)).toEqual({ at: T0.toISOString() });
});
