/**
 * The city grid a zone page sits in (`@/lib/floor/read/l2/cityGrid`), read from a game's own tables in a temp folder:
 * the zone map painted in order (later rects win), the chunk size only from a constants file that defines it (absent:
 * no metres, never assumed), a row placed by the zones or places its words name, the whole district for a row that
 * names the zone map, nothing for any other row, and the zone measures as the zone row writes them.
 */
import fs from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { constantIn, paintGrid, readCity, zoneStats, zonesOfRow } from '@/lib/floor/read/l2/cityGrid';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

let root: string;
const tables = () => path.join(root, 'project', 'data', 'tables');

function write(rel: string, body: unknown): void {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, typeof body === 'string' ? body : JSON.stringify(body));
}

beforeEach(() => {
  root = makeTempDir('pof-citygrid-');
  write('project/data/tables/city_district.json', {
    id: 'district_01', chunks: 4,
    zone_map: { default: 'mixed', rects: [{ chunks: [2, 0, 2, 4], zone: 'docks' }, { chunks: [3, 3, 5, 5], zone: 'turf_a' }] },
    zones: [{ id: 'mixed', density_min: 0.45, ped_corner: 90, plaza_share: 0.12, plaza_prop_share: 0.6 }, { id: 'docks', water_tiles: 3, alley_share: 0.5 }],
  });
  write('project/data/tables/places.json', { places: [{ id: 'dock_9', zone: 'docks', doc: 'The warehouse block nearest the quay.' }] });
});
afterEach(() => { fs.rmSync(root, { recursive: true, force: true }); });

describe('city grid', () => {
  it('paints the default, then each rect in order, ignoring chunks off the grid', () => {
    expect(paintGrid(3, { default: 'a', rects: [{ chunks: [1, 0, 5, 1], zone: 'b' }, { chunks: [2, 0, 1, 1], zone: 'c' }] }))
      .toEqual([['a', 'b', 'c'], ['a', 'a', 'a'], ['a', 'a', 'a']]);
  });

  it('reads a constant from code or a constants JSON, never a near name', () => {
    expect(constantIn('const CHUNK_M: float = 128.0  # metres', 'CHUNK_M')).toBe(128);
    expect(constantIn('const CHUNK_M := 32', 'CHUNK_M')).toBe(32);
    expect(constantIn('{"name": "CHUNK_M", "type": "float", "value": 64}', 'CHUNK_M')).toBe(64);
    expect(constantIn('const CHUNK_MAX = 9', 'CHUNK_M')).toBeUndefined();
  });

  it('carries no metres when no constants file defines the chunk size', () => {
    const c = readCity(root, tables());
    expect(c?.grid.cellM).toBeUndefined();
    expect(c?.grid.sizeM).toBeUndefined();
    expect(c?.grid.note).toMatch(/no metres/);
    expect(zoneStats(c!, 'docks').areaKm2).toBeUndefined();
  });

  it('builds the grid, places a row by its words, and measures its zone', () => {
    write('project/features/sim/sim_constants.gd', 'const CHUNK_M: float = 100.0  # metres per chunk\n');
    const c = readCity(root, tables());
    if (!c) throw new Error('no city');
    expect(c.grid).toMatchObject({ id: 'district_01', cols: 4, rows: 4, cellM: 100, sizeM: [400, 400] });
    expect(c.grid.cells).toEqual(['mixed,mixed,docks,docks', 'mixed,mixed,docks,docks', 'mixed,mixed,docks,docks', 'mixed,mixed,docks,turf_a']);
    expect(c.grid.chunksPerZone).toEqual({ mixed: 8, docks: 7, turf_a: 1 });
    expect(c.grid.source).toContain('project/features/sim/sim_constants.gd CHUNK_M 100');
    expect(zonesOfRow(c, 'Docks: apron and quay')).toEqual({ zones: ['docks'], places: [] });
    expect(zonesOfRow(c, 'Dock 9 and the office door')).toEqual({ zones: ['docks'], places: ['dock_9'] });
    expect(zonesOfRow(c, 'Mixed + turf_a zones')).toEqual({ zones: ['mixed', 'turf_a'], places: [] });
    expect(zonesOfRow(c, 'District zone map | n18 lane')).toEqual({ whole: true });
    expect(zonesOfRow(c, 'Roof and building sheets')).toBeUndefined();
    expect(zoneStats(c, 'mixed')).toEqual({ chunks: 8, areaKm2: 0.08, densityMin: 0.45, pedDensity: { corner: 90 }, shares: { plaza: 0.12 } });
    expect(zoneStats(c, 'docks')).toEqual({ chunks: 7, areaKm2: 0.07, shares: { alley: 0.5 }, waterTiles: 3 });
  });

  it('answers nothing for a tables folder with no district table', () => {
    fs.rmSync(path.join(tables(), 'city_district.json'));
    expect(readCity(root, tables())).toBeUndefined();
  });
});
