/**
 * Who said it, and when: an imported file's page says when it was imported and whether it changed since, in the room's
 * own words, and the rooms of the inventory, characters and acts say who wrote the production last.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { actsCollection, charactersCollection, inventoryCollection } from '@/lib/floor/read/l1/snapshot';
import { assetFilePage, assetFileIndex } from '@/lib/floor/read/l2/assetFile';
import { assetFilesCollection } from '@/lib/floor/read/l1/ownRecords';
import type { FloorGame } from '@/lib/floor/read/game';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { setProduction } from '@/lib/game-status/productionWrites';
import { importAssets } from '@/lib/game-status/writes';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const G = 'lanternfall-who';
const T0 = new Date('2026-12-21T10:00:00.000Z');
let db: Database.Database;
let root: string;
beforeEach(() => { db = new Database(':memory:'); root = makeTempDir('pof-who-'); execFileSync('git', ['-C', root, 'init', '-q'], { stdio: 'ignore' }); });
afterEach(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });
const game = (): FloorGame => ({ id: G, def: { id: G, title: 'Lanternfall', engine: { kind: 'web', root } }, root, snapshot: buildSnapshot(G, T0, { db }), db, now: T0, dataIds: [G] });

describe('the production rooms', () => {
  it('say who wrote the record last, on which day, and that it is the whole record\u2019s date', () => {
    const r = setProduction(G, {
      acts: [{ id: 'one', label: 'One' }], characters: [{ id: 'ann', name: 'Ann', role: 'Guide', acts: [], facets: {} }],
      inventory: [{ id: 'props', label: 'Props', room: 'art', kind: 'props', items: [{ name: 'Bell', state: 'todo' }] }],
    }, { db, now: T0 });
    if (!r.ok) throw new Error(r.error);
    const g = game(), snap = g.snapshot!, by = snap.production!.by;
    const sources = [inventoryCollection(g, snap.production!.inventory[0], undefined), charactersCollection(g, snap, undefined)!, actsCollection(g, snap, undefined, [])!].map((c) => c.source);
    for (const s of sources) expect(s).toContain(`last written by ${by} on 21 Dec 2026; that is not the date of any one entry.`);
  });
});

describe('the page of an imported file', () => {
  it('says when it was imported and what the room says since', () => {
    fs.mkdirSync(path.join(root, 'art'));
    fs.writeFileSync(path.join(root, 'art/bell.txt'), 'bell');
    const r = importAssets(G, [{ id: 'bell', name: 'Bell', path: 'art/bell.txt' }], { db, now: T0, places: { gameRoot: root } });
    if (!r.ok) throw new Error(r.error);
    fs.writeFileSync(path.join(root, 'art/bell.txt'), 'a much louder bell');
    const entry = assetFilePage(game(), assetFileIndex(game())[0].key)!;
    const facts = JSON.stringify(entry.item);
    const row = assetFilesCollection(game(), undefined)!.rows[0];
    expect(facts).toContain('Imported or last updated');
    expect(facts).toContain('21 Dec 2026');
    expect(row.sinceImport).toBe('Changed');
    expect(facts).toContain(`Changed. ${row.detail!.file}`);
  });
});
