/**
 * Server-only: the city grid a zone page sits in, read from the game's OWN data tables (port of the L2 stager's
 * `zoneMaps.district_*`, `derivations/l2/lib/rtai.mjs` "zones"), generic over the data's shape, never a game id:
 *
 *  - Where: the folders of the tables the game declares (`GameDef.combatLab.tables`, the one declared tables location),
 *    for every data id. Absent declaration or folder -> no grid (the page keeps its own map, never a stand-in).
 *  - The district table: a JSON table shaped `{ id, chunks, zone_map: { default, rects: [{ chunks: [x, y, w, h], zone }] },
 *    zones: [{ id, ... }] }`. Every chunk takes `default`, then each rect paints its zone over it (later rects win), as
 *    the table's own doc states.
 *  - The chunk size in metres: no table states it, so it is read from the game's source where the constant named after
 *    the table's unit is defined (`chunks` -> `CHUNK_M`), in a constants file under the tables' top folder. Not found ->
 *    the grid has no metres and no area (never assumed).
 *  - The places table: a JSON table `{ places: [{ id, zone, doc?, rule? }] }`.
 *  - Which zone a row sits in: the row's own words (name + note) name a zone id or a place id (`turf_a` -> "turf a",
 *    `dock_9` -> "Dock 9"); a row that names the district itself (its id, or its `zone_map`: "zone map") is the whole
 *    district. A row that names neither gets no grid.
 */
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { readJsonFile } from '@/lib/floor/door';
import { builtInGame, isBuiltInGameId } from '@/lib/games/registry';
import { gameRootFor } from '@/lib/games/gameRoot';
import { dependOnFile, fileStamp } from '../deps';
import type { FloorGame } from '../game';
import { dependOnProject } from './projectFiles';

const DistrictSchema = z.object({
  id: z.string().min(1).max(80),
  chunks: z.number().int().positive().max(256),
  zone_map: z.object({
    default: z.string().min(1).max(80),
    rects: z.array(z.object({ chunks: z.tuple([z.number().int(), z.number().int(), z.number().int(), z.number().int()]), zone: z.string().min(1).max(80) })),
  }),
  zones: z.array(z.object({ id: z.string().min(1).max(80) }).catchall(z.unknown())),
});
const PlacesSchema = z.object({
  places: z.array(z.object({ id: z.string().min(1).max(80), zone: z.string().min(1).max(80), doc: z.string().optional(), rule: z.string().optional() })),
});

export type ZoneRow = z.infer<typeof DistrictSchema>['zones'][number];
export interface Place { id: string; zone: string; doc?: string; rule?: string }

export interface CityGrid {
  /** The district table's id (`district_01`). */
  id: string;
  cols: number;
  rows: number;
  /** Metres per chunk, when the game's source defines it. */
  cellM?: number;
  sizeM?: [number, number];
  /** `cells[row]`: a comma list of zone ids per chunk, x left to right, y top to bottom. */
  cells: string[];
  legend: string[];
  chunksPerZone: Record<string, number>;
  note: string;
  source: string;
}

export interface City {
  grid: CityGrid;
  zones: ZoneRow[];
  places: Place[];
  /** The district table, relative to the game root. */
  file: string;
}

/** The zone map painted: `default` everywhere, then each rect in order (later rects win, out-of-range chunks ignored). */
export function paintGrid(n: number, zoneMap: { default: string; rects: { chunks: [number, number, number, number]; zone: string }[] }): string[][] {
  const grid = Array.from({ length: n }, () => Array<string>(n).fill(zoneMap.default));
  for (const r of zoneMap.rects) {
    const [x, y, w, h] = r.chunks;
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) if (j >= 0 && j < n && i >= 0 && i < n) grid[j][i] = r.zone;
  }
  return grid;
}

const NUM = String.raw`(\d+(?:\.\d+)?)`;

/** `CHUNK_M` defined in a constants file (`const CHUNK_M: float = 128.0`, `const CHUNK_M := 128`, `CHUNK_M = 128`, `"name": "CHUNK_M" ... "value": 128`). */
export function constantIn(text: string, name: string): number | undefined {
  const code = new RegExp(String.raw`\b${name}\b\s*(?::\s*\w*)?\s*=\s*${NUM}`).exec(text);
  const json = code ? null : new RegExp(String.raw`"name"\s*:\s*"${name}"[^{}]*?"value"\s*:\s*${NUM}`).exec(text);
  const v = Number((code ?? json)?.[1]);
  return Number.isFinite(v) && v > 0 ? v : undefined;
}

const CODE_EXT = /\.(gd|ts|js|mjs|cs|py|h|hpp|json)$/i;
const constCache = new Map<string, { stamp: string; hit?: { value: number; file: string } }>();
/** What an answer stands on: the project's list of files (outside a checkout, the folder) and the file that answered. */
const constStamp = (dir: string, file?: string): string => {
  const list = dependOnProject(dir);
  for (const f of [list === undefined ? dir : undefined, file]) if (f) dependOnFile(f);
  return `${list ?? fileStamp(dir)}|${file ? fileStamp(file) : ''}`;
};

/** The first constants file (name contains "const") under `dir` that defines `name`; walked again when the project changes. */
export function findConstant(dir: string, name: string): { value: number; file: string } | undefined {
  const key = `${dir}\u0000${name}`;
  const c = constCache.get(key);
  if (c && c.stamp === constStamp(dir, c.hit?.file)) return c.hit;
  let hit: { value: number; file: string } | undefined;
  const walk = (d: string, depth: number): void => {
    if (hit || depth > 12) return;
    let es: fs.Dirent[];
    try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of es) {
      if (hit) return;
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p, depth + 1);
      else if (/const/i.test(e.name) && CODE_EXT.test(e.name)) {
        let text = '';
        try { if (fs.statSync(p).size < 512 * 1024) text = fs.readFileSync(p, 'utf8'); } catch { /* unreadable: skip */ }
        const v = text.includes(name) ? constantIn(text, name) : undefined;
        if (v !== undefined) hit = { value: v, file: p };
      }
    }
  };
  walk(dir, 0);
  constCache.set(key, { stamp: constStamp(dir, hit?.file), hit });
  return hit;
}

/** The folders of the tables each data id declares, with the game root they sit under. */
export function tableDirs(game: FloorGame): { root: string; dir: string }[] {
  const out: { root: string; dir: string }[] = [];
  for (const id of game.dataIds) {
    const tables = builtInGame(id)?.combatLab?.tables;
    const root = isBuiltInGameId(id) ? gameRootFor(id) : null;
    if (!tables || !root) continue;
    for (const rel of Object.values(tables)) {
      if (typeof rel !== 'string') continue;
      const dir = path.resolve(root, path.dirname(rel));
      if (!out.some((x) => x.dir === dir) && fs.existsSync(dir)) out.push({ root, dir });
    }
  }
  return out;
}

const posix = (root: string, abs: string) => path.relative(root, abs).split(path.sep).join('/');

/** The city of a tables folder: the first district table in it (file order), its places, its chunk size. */
export function readCity(root: string, dir: string): City | undefined {
  let files: string[];
  try { files = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort(); } catch { return undefined; }
  let district: { d: z.infer<typeof DistrictSchema>; file: string } | undefined;
  let places: Place[] = [];
  let placesFile: string | undefined;
  for (const f of files) {
    const abs = path.join(dir, f);
    let text = '';
    try { text = fs.readFileSync(abs, 'utf8'); } catch { continue; }
    if (!district && text.includes('"zone_map"')) {
      const raw = readJsonFile(abs);
      const r = raw.ok ? DistrictSchema.safeParse(raw.data) : undefined;
      if (r?.success) district = { d: r.data, file: abs };
    } else if (!placesFile && text.includes('"places"') && text.includes('"zone"')) {
      const raw = readJsonFile(abs);
      const r = raw.ok ? PlacesSchema.safeParse(raw.data) : undefined;
      if (r?.success) { places = r.data.places; placesFile = abs; }
    }
  }
  if (!district) return undefined;
  const { d, file } = district;
  const n = d.chunks;
  const cells = paintGrid(n, d.zone_map);
  const chunksPerZone: Record<string, number> = {};
  for (const id of cells.flat()) chunksPerZone[id] = (chunksPerZone[id] ?? 0) + 1;
  const top = posix(root, dir).split('/')[0];
  const cell = top && top !== '..' ? findConstant(path.join(root, top), 'CHUNK_M') : undefined;
  const rel = posix(root, file);
  const grid: CityGrid = {
    id: d.id, cols: n, rows: n,
    ...(cell ? { cellM: cell.value, sizeM: [n * cell.value, n * cell.value] as [number, number] } : {}),
    cells: cells.map((row) => row.join(',')), legend: Object.keys(chunksPerZone), chunksPerZone,
    note: `cells[row] is a comma list of zone ids per chunk (x left to right, y top to bottom), painted from ${rel} zone_map (default, then rects in order; later rects win).${cell ? '' : ' No source in the game defines CHUNK_M, so the grid carries no metres.'}`,
    source: [`${rel} zone_map + zones`, cell ? `${posix(root, cell.file)} CHUNK_M ${cell.value}` : undefined, placesFile ? `${posix(root, placesFile)} places` : undefined].filter(Boolean).join('; '),
  };
  return { grid, zones: d.zones, places, file: rel };
}

/** The game's city: the first declared tables folder that holds a district table. */
export function cityOf(game: FloorGame): City | undefined {
  for (const { root, dir } of tableDirs(game)) {
    const c = readCity(root, dir);
    if (c) return c;
  }
  return undefined;
}

const words = (id: string) => id.toLowerCase().replace(/[_-]+/g, ' ').trim();
const names = (text: string, id: string): boolean => {
  const w = words(id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/ /g, '[\\s_-]+');
  return new RegExp(`(^|[^a-z0-9])${w}($|[^a-z0-9])`, 'i').test(text);
};

/** Where a row sits: the zones its words name (directly or through a place), or the whole district, or nothing. */
export function zonesOfRow(city: City, text: string): { whole: true } | { zones: string[]; places: string[] } | undefined {
  const legend = city.grid.legend;
  const zones = legend.filter((z) => names(text, z));
  const places = city.places.filter((p) => names(text, p.id));
  for (const p of places) if (legend.includes(p.zone) && !zones.includes(p.zone)) zones.push(p.zone);
  if (zones.length) return { zones, places: places.map((p) => p.id) };
  if (names(text, city.grid.id) || names(text, 'zone_map')) return { whole: true };
  return undefined;
}

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

/** The zone's measures as its row writes them (`density_min`, `ped_*`, `<x>_share`, `water_tiles`) plus its painted chunks. */
export function zoneStats(city: City, zone: string): Record<string, unknown> {
  const row = city.zones.find((z) => z.id === zone) ?? { id: zone };
  const chunks = city.grid.chunksPerZone[zone];
  const cellM = city.grid.cellM;
  const pick = (re: RegExp) => Object.fromEntries(Object.entries(row).flatMap(([k, v]) => {
    const m = re.exec(k);
    const n = num(v);
    return m && n !== undefined ? [[m[1], n]] : [];
  }));
  const ped = pick(/^ped_([a-z]+)$/);
  const shares = pick(/^([a-z]+)_share$/);
  return Object.fromEntries(Object.entries({
    chunks,
    areaKm2: chunks && cellM ? +((chunks * cellM * cellM) / 1e6).toFixed(2) : undefined,
    densityMin: num(row.density_min),
    pedDensity: Object.keys(ped).length ? ped : undefined,
    shares: Object.keys(shares).length ? shares : undefined,
    waterTiles: num(row.water_tiles),
  }).filter(([, v]) => v !== undefined));
}
