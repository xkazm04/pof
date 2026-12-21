/**
 * The `asset` pages (`@/lib/floor/read/l2/asset`) on a synthetic game folder: header facts, files that belong
 * together, the drawings inside a sheet, and honest pages for a picture that is lost or was never made.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FloorL2Schema } from '@/lib/floor/types';
import { buildL2Index, buildL2Page } from '@/lib/floor/read/l2';
import type { FloorGame } from '@/lib/floor/read/game';
import type { AssetItem } from '@/lib/floor/model/l2/asset';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { setProduction } from '@/lib/game-status/productionWrites';
import { REGISTERED_GAME_SHAPE } from '@/lib/games/registry';
import { artState } from '@/lib/floor/read/l2/artState';
import { inventoryCollection } from '@/lib/floor/read/l1/snapshot';
import { displayName, useKind } from '@/lib/floor/read/l2/asset';
import { framesOfGrid, gridOf } from '@/lib/floor/read/l2/assetCells';
import { headerFacts, sharedTail } from '@/lib/floor/read/l2/assetPictures';
import { numbered, relatedFiles } from '@/lib/floor/read/l2/assetRelated';

const G = 'lanternfall-assets';
const T0 = new Date('2026-12-21T10:00:00.000Z');
let db: Database.Database;
let root: string;
beforeEach(() => { db = new Database(':memory:'); root = fs.mkdtempSync(path.join(os.tmpdir(), 'pof-asset-')); });
afterEach(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });

/** The first bytes of a PNG: enough for its header, not a drawable picture. */
function png(w: number, h: number, colour = 2): Buffer {
  const b = Buffer.alloc(64);
  b.writeUInt32BE(0x89504e47, 0);
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  b[25] = colour;
  return b;
}
function put(rel: string, body: Buffer | string): void {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), body);
}
function game(): FloorGame {
  return { id: G, def: { id: G, title: 'Lanternfall', engine: { kind: 'web', root }, ...REGISTERED_GAME_SHAPE }, root, snapshot: buildSnapshot(G, T0, { db }), db, now: T0, dataIds: [G] };
}
function seed(): void {
  const r = setProduction(G, {
    acts: [{ id: 'one', label: 'The first night' }], characters: [],
    inventory: [
      { id: 'props', label: 'Props', room: 'art', kind: 'props', items: [
        { name: 'castNet', state: 'done', act: 'one', image: { path: 'art/net.png' } },
        { name: 'Lantern', state: 'partial', image: { path: 'art/gone_forever.png' } },
        { name: 'Bell', state: 'todo' },
      ] },
      { id: 'sfx', label: 'Sounds', room: 'sound', kind: 'sfx', items: [{ name: 'Bell ring', state: 'todo' }] },
    ],
  }, { db, now: T0 });
  if (!r.ok) throw new Error(r.error);
}
function page(key: string): AssetItem {
  const p = FloorL2Schema.parse(buildL2Page(game(), 'asset', key));
  if (p.item.kind !== 'asset') throw new Error('not an asset');
  return p.item as AssetItem;
}

describe('asset pages', () => {
  it('gives every picture row a page and leaves sounds to their own kind', () => {
    seed();
    const ix = buildL2Index(game());
    const kinds = Object.values(ix).flatMap((r) => Object.values(r).flat());
    expect(kinds.filter((e) => e.kind === 'asset').map((e) => e.key)).toEqual(['props-1', 'props-2', 'props-3']);
    expect(kinds.filter((e) => e.kind === 'audio').map((e) => e.key)).toEqual(['sfx-1']);
  });

  it('shows the picture with the facts of its header, its numbered files and its siblings', () => {
    put('art/net.png', png(320, 200));
    put('art/net_1.png', png(320, 200));
    put('art/net_2.png', png(320, 200));
    put('art/tree.png', png(10, 10));
    seed();
    const it = page('props-1');
    expect(it.title).toBe('Cast net');
    expect(it.act).toEqual({ id: 'one', label: 'The first night' });
    expect(it.picture).toMatchObject({ path: 'art/net.png', w: 320, h: 200, format: 'PNG', alpha: false });
    expect(it.sets?.find((s) => s.key === 'folder')?.pictures.some((p) => p.path === 'art/tree.png')).toBe(true);
    expect(it.siblings.map((x) => [x.name, x.picture !== undefined])).toEqual([['Cast net', true], ['Lantern', false], ['Bell', false]]);
    // Not a git checkout: nobody searched, so the page must not say "none".
    expect(it.uses).toBeUndefined();
  });

  it('says which picture is lost, and shows none for work still to do', () => {
    seed();
    const lost = page('props-2');
    expect(lost.picture).toBeUndefined();
    expect(lost.named).toContain('gone_forever.png');
    const todo = page('props-3');
    expect(todo.picture).toBeUndefined();
    expect(todo.named).toBeUndefined();
    expect(todo.state).toBe('missing');
  });

  it('a picture the game no longer holds makes finished work partial, on the page and in the room', () => {
    seed();
    const g = game();
    const inv = g.snapshot?.production?.inventory[0];
    if (!inv) throw new Error('no inventory');
    const lost = inv.items[1];
    expect(artState(g, { ...lost, state: 'done' })).toMatchObject({ state: 'partial', gone: true });
    expect(artState(g, { ...lost, state: 'todo' }).state).toBe('missing');
    expect(artState(g, { state: 'done' })).toEqual({ state: 'done', gone: false });
    const row = inventoryCollection(g, inv, undefined).rows[1];
    expect(page('props-2').checks[0]).toMatchObject({ state: row.coverage[Object.keys(row.coverage)[0]] });
  });

  it('answers null for a key nobody has', () => {
    seed();
    expect(buildL2Page(game(), 'asset', 'props-99')).toBeNull();
    expect(buildL2Page(game(), 'asset', 'sfx-1')).toBeNull();
  });
});

describe('picture headers and names', () => {
  it('reads PNG alpha and GIF size, and nothing from other bytes', () => {
    expect(headerFacts(png(8, 4, 6))).toEqual({ format: 'PNG', w: 8, h: 4, alpha: true });
    const gif = Buffer.from('GIF89a\x10\x00\x08\x00', 'latin1');
    expect(headerFacts(gif)).toEqual({ format: 'GIF', w: 16, h: 8 });
    expect(headerFacts(Buffer.from('not a picture at all'))).toBeUndefined();
    expect(headerFacts(Buffer.alloc(0))).toBeUndefined();
  });

  it('names, use kinds and shared path ends', () => {
    expect(displayName('castNet')).toBe('Cast net');
    expect(displayName('Traffic atlas (d1)')).toBe('Traffic atlas (d1)');
    expect(useKind('scenes/yard.tscn')).toBe('scene');
    expect(useKind('tests/test_yard.gd')).toBe('test');
    expect(useKind('tools/cards.py')).toBe('tool');
    expect(useKind('art/recolour.py')).toBe('tool');
    expect(useKind('data/city.json')).toBe('data');
    expect(sharedTail('kept/a/poses/arc.webp', 'art/poses/ARC.webp')).toBe(2);
  });

  it('keeps numbered files, versions and strangers apart', () => {
    expect(numbered('arc_10')).toEqual({ base: 'arc', n: 10 });
    expect(numbered('sedan')).toEqual({ base: 'sedan' });
    const r = relatedFiles('fx/arc_0.png', { here: ['fx/arc_0.png', 'fx/arc_1.png', 'fx/arc_2.png', 'fx/smoke.png'], near: [] }, 'Arc', '');
    expect(r.numbered).toEqual(['fx/arc_0.png', 'fx/arc_1.png', 'fx/arc_2.png']);
    expect([...r.versions, ...r.named]).not.toContain('fx/smoke.png');
  });
});

describe('the drawings inside a sheet', () => {
  /** Alpha plane with filled rectangles [x, y, w, h]. */
  const plane = (w: number, h: number, rects: [number, number, number, number][]) => {
    const a = new Uint8Array(w * h);
    for (const [x, y, rw, rh] of rects) for (let j = y; j < y + rh; j++) a.fill(255, j * w + x, j * w + x + rw);
    return a;
  };

  it('finds two by two, even when one drawing reaches over its cell', () => {
    const g = gridOf(plane(100, 100, [[10, 10, 30, 30], [60, 10, 30, 30], [10, 60, 45, 30], [62, 60, 30, 30]]), 100, 100);
    expect(g).toMatchObject({ cols: 2, rows: 2 });
    expect(g?.ink?.[2]).toEqual([0.1, 0.6, 0.55, 0.9]);
    const frames = framesOfGrid(g ?? { cols: 1, rows: 1 });
    // Every frame is widened by the same reach, so frames keep one size.
    for (const f of frames) { expect(f[2] - f[0]).toBeCloseTo(0.55); expect(f[3] - f[1]).toBeCloseTo(0.5); }
  });

  it('keeps one picture, a stripe pattern and a scattered atlas whole', () => {
    expect(gridOf(plane(100, 100, [[20, 20, 60, 60]]), 100, 100)).toBeUndefined();
    expect(gridOf(plane(340, 40, Array.from({ length: 17 }, (_, i): [number, number, number, number] => [i * 20 + 4, 4, 10, 32])), 340, 40)).toBeUndefined();
    expect(gridOf(plane(100, 100, [[2, 2, 50, 20], [60, 30, 20, 60], [5, 40, 20, 20]]), 100, 100)).toBeUndefined();
    expect(gridOf(new Uint8Array(100 * 100), 100, 100)).toBeUndefined();
  });

  it('ignores sparks around a drawing', () => {
    expect(gridOf(plane(200, 100, [[20, 20, 60, 60], [120, 20, 60, 60], [2, 2, 3, 3], [104, 90, 4, 4]]), 200, 100)).toMatchObject({ cols: 2, rows: 1 });
  });
});
