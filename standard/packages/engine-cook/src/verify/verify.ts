/**
 * The independent verifier of a cooked world. It reads only the files under the world folder and re-derives
 * everything: file hashes, the grid, entity uniqueness, every heightfield against its frame, every blob decoded
 * (meshes and heightfields whole, every texture level inflated to its UASTC length) and compared with its
 * descriptor, stored bytes, the bootstrap set and route demand; a seeded sample of textures is transcoded. It imports no encoder, no writer and no generator
 * (test/verifyIndependence.test.ts holds that line).
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseCatalog, parseCatalogShard, parseWorld } from '@pof-std/contracts';
import type { Catalog, CatalogShard, LayerEntry, ResourceDescriptor, World } from '@pof-std/contracts';
import { catalogShardMismatch, routeDemand, type DemandPolicy, type DemandResult } from '@pof-std/engine-world';
import { canonicalJson } from '../cache.ts';
import { checkHeightfield, checkMesh, checkTextureContainer, sha256Of } from './blobChecks.ts';
import { loadTranscoder, type Transcoder } from './transcode.ts';
import { renderViews, type ViewPoint } from './views.ts';

export interface VerifyOptions {
  root: string;
  /** Textures transcoded to BC7, chosen by a shuffle of the sorted hashes seeded from `world.seed`. */
  transcodeSample: number;
  views: boolean;
  /** Default `<root>/views`. */
  viewsDir?: string;
  /** The texture target the views sample at (default 256); views only. */
  viewTexels?: number;
  /** Extra viewpoints: `at-<k>-eye.png` and `at-<k>-oblique.png` per point; one outside the grid is a `world` problem. */
  viewAt?: ViewPoint[];
}

type Kind = 'texture' | 'mesh' | 'heightfield';

export interface VerifyReport {
  format: 'pof.cook-verify/1';
  world: string;
  revision: number;
  catalogSha256: string;
  ok: boolean;
  /** `where`: `world`, `catalog`, `shard <x>,<z>`, `cell <x>,<z> detail|coarse|sim|room <id>` or `root`. */
  problems: { blob?: string; where: string; detail: string }[];
  /** Distinct blobs read whole with a matching sha256; the totals below count only these. */
  blobs: number;
  storedBytes: number;
  /** Blobs missing, unreadable or failing their hash: left out of every total, never counted as zero. */
  unreadableBlobs: number;
  byKind: Record<Kind, { blobs: number; storedBytes: number }>;
  /** Blobs whose decoded content (texture: size and inflated level 0) equals another blob's, over every blob. */
  containerOnlyDuplicates: number;
  passesFourGiB: boolean;
  bootstrap: { blobs: number; storedBytes: number; plusManifestAndCatalog: number; codeAndDecoders: 'unmeasured' };
  demand: Record<string, { desktop: DemandResult; phoneFloor: DemandResult }>;
  transcoded: { sampled: number; failed: number; msPerMegapixel: { bc7: number } | 'unmeasured' };
  cells: number;
  shards: number;
  entities: number;
}

export const DEMAND_DESKTOP: DemandPolicy = { detailRadiusCells: 2, coarseRadiusShards: 3, ceilingBytes: 838_860_800 };
export const DEMAND_PHONE_FLOOR: DemandPolicy = { ...DEMAND_DESKTOP, ceilingBytes: 419_430_400 };
const FOUR_GIB = 4_294_967_296;
const BLOB_CONCURRENCY = 8;

type Add = (where: string, detail: string, blob?: string) => void;
interface Ref { d: ResourceDescriptor; where: string }
/** `length` only when the blob was read and hashes to its name. */
interface Outcome { unreadable?: boolean; length?: number; fingerprint?: string; transcode?: { ok: boolean; msPerMegapixel?: number } }

const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

async function readBytes(path: string): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; detail: string }> {
  try {
    const b = await readFile(path);
    return { ok: true, bytes: new Uint8Array(b.buffer, b.byteOffset, b.byteLength) };
  } catch (e) {
    return { ok: false, detail: (e as NodeJS.ErrnoException).code === 'ENOENT' ? 'missing' : `unreadable: ${message(e)}` };
  }
}

type Parse<T> = (x: unknown) => { ok: true; value: T } | { ok: false; issues: { path: string; message: string }[] };
function parseJson<T>(bytes: Uint8Array, parse: Parse<T>, name: string, fail: (d: string) => void): T | undefined {
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder().decode(bytes));
  } catch (e) {
    fail(`${name} is not JSON: ${message(e)}`);
    return undefined;
  }
  const r = parse(json);
  if (r.ok) return r.value;
  fail(`${name} fails its contract: ${r.issues.map((i) => `${i.path || '(root)'}: ${i.message}`).join('; ')}`);
  return undefined;
}

/** Reads one listed file and checks its length and hash against the listing. */
async function listedFile(root: string, path: string, bytes: number, sha256: string, fail: (d: string) => void): Promise<Uint8Array | undefined> {
  const f = await readBytes(join(root, path));
  if (!f.ok) {
    fail(`${path} is ${f.detail}`);
    return undefined;
  }
  if (f.bytes.length !== bytes) fail(`${path} is ${f.bytes.length} bytes, the listing says ${bytes}`);
  const actual = sha256Of(f.bytes);
  if (actual !== sha256) fail(`${path} hashes to ${actual}, the listing says ${sha256}`);
  return f.bytes;
}

async function loadShards(root: string, world: World, catalog: Catalog, add: Add): Promise<CatalogShard[]> {
  const g = world.grid;
  const [sx, sz] = [g.cellsX / g.shardCells, g.cellsZ / g.shardCells];
  const out: CatalogShard[] = [];
  for (const e of catalog.shards) {
    const where = `shard ${e.x},${e.z}`;
    if (e.x >= sx || e.z >= sz) add(where, `is outside the ${sx} x ${sz} shard grid`);
    const bytes = await listedFile(root, e.path, e.bytes, e.sha256, (d) => add(where, d));
    if (!bytes) continue;
    const s = parseJson(bytes, parseCatalogShard, e.path, (d) => add(where, d));
    if (!s) continue;
    if (s.x !== e.x || s.z !== e.z) add(where, `${e.path} holds shard ${s.x},${s.z}`);
    const mixed = catalogShardMismatch(catalog, world.catalog.path, s, e.path);
    if (mixed !== undefined) add(where, mixed);
    if (s.world !== world.id || s.revision !== world.revision) add(where, `belongs to ${s.world} r${s.revision}, the world is ${world.id} r${world.revision}`);
    out.push(s);
  }
  const listed = new Set(catalog.shards.map((e) => `${e.x},${e.z}`));
  for (let z = 0; z < sz; z++) for (let x = 0; x < sx; x++) if (!listed.has(`${x},${z}`)) add('catalog', `shard ${x},${z} is not listed`);
  return out;
}

const LEVELS = ['root', 'shard coarse', 'cell coarse', 'detail'] as const;

/**
 * A heightfield against the frame it must span (cell, shard or grid, `sizeX` by `sizeZ` metres):
 * `(samples - 1) * spacing` must equal both sides, and a terrain's `stride` must divide `samples - 1`.
 * Read off the descriptor alone, so it holds whether or not the contract has run.
 */
export function heightfieldFrameProblems(d: ResourceDescriptor | undefined, sizeX: number, sizeZ: number, stride?: number): string[] {
  if (!d) return ['the heightfield index names no resource'];
  if (d.kind !== 'heightfield') return [`the heightfield index names a ${d.kind}`];
  const out: string[] = [];
  const intervals = d.samples - 1;
  const extent = intervals * d.spacing;
  const near = (a: number, b: number) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(b));
  if (!near(extent, sizeX) || !near(extent, sizeZ)) {
    out.push(`heightfield spans ${extent} m ((${d.samples} - 1) x ${d.spacing} m), the frame is ${sizeX} x ${sizeZ} m`);
  }
  if (stride !== undefined && intervals % stride !== 0) out.push(`stride ${stride} does not divide the heightfield's ${intervals} intervals`);
  return out;
}

/**
 * Grid coverage, entity uniqueness per level of detail, interactable targets, positions, every heightfield against
 * its frame (`heightfieldFrameProblems`); collects every reachable resource.
 */
function checkStructure(world: World, catalog: Catalog, shards: CatalogShard[], add: Add) {
  const g = world.grid;
  const refs = new Map<string, Ref>();
  const ref = (d: ResourceDescriptor | undefined, where: string) => {
    if (!d) return;
    const known = refs.get(d.sha256);
    if (!known) refs.set(d.sha256, { d, where });
    else if (canonicalJson(known.d) !== canonicalJson(d)) add(where, `is described differently here and at ${known.where}`, d.sha256);
  };
  const owners = new Map<(typeof LEVELS)[number], Map<number, string>>(LEVELS.map((l) => [l, new Map()]));
  const entities = new Set<number>();
  const frame = (d: ResourceDescriptor | undefined, size: [number, number], where: string, stride?: number) => {
    for (const p of heightfieldFrameProblems(d, size[0], size[1], stride)) add(where, p, d?.sha256);
  };
  const cellFrame: [number, number] = [g.cellSize, g.cellSize];
  const shardFrame: [number, number] = [g.shardCells * g.cellSize, g.shardCells * g.cellSize];
  const gridFrame: [number, number] = [g.cellsX * g.cellSize, g.cellsZ * g.cellSize];
  const layer = (l: LayerEntry, table: readonly ResourceDescriptor[], level: (typeof LEVELS)[number], where: string, size: [number, number]) => {
    for (const i of l.resources) ref(table[i], where);
    if (l.terrain) frame(table[l.terrain.heightfield], size, where, l.terrain.stride);
    const ids = l.placements.map((p) => p.entity);
    if (l.terrain) ids.unshift(l.terrain.entity);
    const seen = owners.get(level)!;
    for (const id of ids) {
      entities.add(id);
      const first = seen.get(id);
      if (first === undefined) seen.set(id, where);
      else add(where, `entity ${id} appears twice at one level of detail (${level}): at ${first} and here`);
    }
  };

  const cells = new Map<string, string>();
  const rooms = new Set<string>();
  const targets: { where: string; id: string; target: string }[] = [];
  for (const s of shards) {
    const sw = `shard ${s.x},${s.z}`;
    for (const c of s.cells) {
      const cw = `cell ${c.x},${c.z}`;
      const key = `${c.x},${c.z}`;
      if (c.x >= g.cellsX || c.z >= g.cellsZ) add(sw, `${cw} is outside the ${g.cellsX} x ${g.cellsZ} grid`);
      else if (Math.floor(c.x / g.shardCells) !== s.x || Math.floor(c.z / g.shardCells) !== s.z) add(sw, `${cw} does not belong to this shard`);
      if (cells.has(key)) add(sw, `${cw} appears again (first in ${cells.get(key)})`);
      else cells.set(key, sw);
      ref(s.resources[c.sim.heightfield], `${cw} sim`);
      frame(s.resources[c.sim.heightfield], cellFrame, `${cw} sim`);
      for (const it of c.sim.interactables) if (it.target !== undefined) targets.push({ where: `${cw} sim`, id: it.id, target: it.target });
      layer(c.detail, s.resources, 'detail', `${cw} detail`, cellFrame);
      for (const room of c.rooms ?? []) {
        rooms.add(room.id);
        layer(room.detail, s.resources, 'detail', `${cw} room ${room.id}`, cellFrame);
      }
      layer(c.coarse, s.resources, 'cell coarse', `${cw} coarse`, cellFrame);
    }
    layer(s.coarse, s.resources, 'shard coarse', sw, shardFrame);
  }
  layer(catalog.root, catalog.resources, 'root', 'root', gridFrame);

  const loaded = new Set(shards.map((s) => `${s.x},${s.z}`));
  for (let z = 0; z < g.cellsZ; z++) {
    for (let x = 0; x < g.cellsX; x++) {
      const shard = `${Math.floor(x / g.shardCells)},${Math.floor(z / g.shardCells)}`;
      if (loaded.has(shard) && !cells.has(`${x},${z}`)) add(`shard ${shard}`, `cell ${x},${z} is not in the catalog`);
    }
  }

  const teleports = new Set(world.teleports.map((t) => t.id));
  for (const t of targets) if (!teleports.has(t.target) && !rooms.has(t.target)) add(t.where, `interactable ${t.id} targets ${t.target}, which is neither a teleport nor a room`);

  const [maxX, maxZ] = [g.originX + g.cellsX * g.cellSize, g.originZ + g.cellsZ * g.cellSize];
  const inside = (x: number, z: number) => x >= g.originX && x <= maxX && z >= g.originZ && z <= maxZ;
  const at = (x: number, z: number) => `(${x}, ${z})`;
  if (!inside(world.spawn.x, world.spawn.z)) add('world', `spawn at ${at(world.spawn.x, world.spawn.z)} is outside the grid`);
  for (const t of world.teleports) if (!inside(t.x, t.z)) add('world', `teleport ${t.id} at ${at(t.x, t.z)} is outside the grid`);
  for (const r of world.routes) {
    r.points.forEach(([x, z], i) => {
      if (!inside(x, z)) return add('world', `route ${r.id} point ${i} at ${at(x, z)} is outside the grid`);
      const cx = Math.min(Math.floor((x - g.originX) / g.cellSize), g.cellsX - 1);
      const cz = Math.min(Math.floor((z - g.originZ) / g.cellSize), g.cellsZ - 1);
      if (!cells.has(`${cx},${cz}`)) add('world', `route ${r.id} point ${i} lies in cell ${cx},${cz}, which has no sim heightfield (the cell is not in the catalog)`);
    });
  }
  return { refs, cells: cells.size, entities: entities.size };
}

/** The first `n` of the sorted hashes after a Fisher-Yates shuffle driven by mulberry32(seed). */
function seededSample(hashes: string[], seed: number, n: number): Set<string> {
  const list = [...hashes].sort();
  let s = seed >>> 0;
  const next = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(next() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return new Set(list.slice(0, Math.max(0, n)));
}

/** Runs `fn` over the items, at most `limit` at once. After a rejection no new item starts, every running one settles, then the first error is thrown. */
async function eachLimit<T>(items: T[], limit: number, fn: (t: T) => Promise<void>): Promise<void> {
  let next = 0;
  let failed: { error: unknown } | undefined;
  const worker = async () => {
    while (!failed && next < items.length) {
      try {
        await fn(items[next++]);
      } catch (error) {
        failed ??= { error };
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
  if (failed) throw failed.error;
}

async function checkBlob(root: string, sha: string, ref: Ref, sampled: boolean, transcoder: Transcoder | undefined, add: Add): Promise<Outcome> {
  const fail = (detail: string) => add(ref.where, detail, sha);
  const unreadable: Outcome = sampled ? { unreadable: true, transcode: { ok: false } } : { unreadable: true };
  const f = await readBytes(join(root, 'blobs', sha.slice(0, 2), sha));
  if (!f.ok) {
    fail(f.detail === 'missing' ? `missing: no file at blobs/${sha.slice(0, 2)}/${sha}` : f.detail);
    return unreadable;
  }
  const bytes = f.bytes;
  const d = ref.d;
  if (bytes.length !== d.bytes) fail(`${d.kind} is ${bytes.length} bytes, the descriptor says ${d.bytes}`);
  const actual = sha256Of(bytes);
  if (actual !== sha) {
    fail(`${d.kind} content hashes to ${actual}, not to its name`);
    return unreadable;
  }
  const out: Outcome = { length: bytes.length };
  const check = d.kind === 'heightfield' ? checkHeightfield(bytes, d) : d.kind === 'mesh' ? await checkMesh(bytes, d) : checkTextureContainer(bytes, d);
  for (const m of check.mismatches) fail(`${d.kind} ${m}`);
  out.fingerprint = check.fingerprint;
  if (d.kind === 'texture' && sampled) {
    const bc7 = transcoder ? transcoder.transcode(bytes, 0, 'bc7') : { ok: false as const, detail: 'the transcoder is unavailable' };
    const rgba = bc7.ok && transcoder ? transcoder.transcode(bytes, 0, 'rgba32') : bc7;
    if (!bc7.ok || !rgba.ok) {
      fail(`texture does not transcode level 0: ${!bc7.ok ? bc7.detail : !rgba.ok ? rgba.detail : ''}`);
      out.transcode = { ok: false };
    } else {
      out.transcode = { ok: true, msPerMegapixel: bc7.ms / ((bc7.width * bc7.height) / 1e6) };
    }
  }
  return out;
}

function blankReport(problems: VerifyReport['problems']): VerifyReport {
  const zero = () => ({ blobs: 0, storedBytes: 0 });
  return {
    format: 'pof.cook-verify/1', world: '', revision: 0, catalogSha256: '', ok: false, problems,
    blobs: 0, storedBytes: 0, unreadableBlobs: 0, byKind: { texture: zero(), mesh: zero(), heightfield: zero() },
    containerOnlyDuplicates: 0, passesFourGiB: false,
    bootstrap: { blobs: 0, storedBytes: 0, plusManifestAndCatalog: 0, codeAndDecoders: 'unmeasured' },
    demand: {}, transcoded: { sampled: 0, failed: 0, msPerMegapixel: 'unmeasured' }, cells: 0, shards: 0, entities: 0,
  };
}

export async function verifyWorld(o: VerifyOptions): Promise<VerifyReport> {
  const problems: VerifyReport['problems'] = [];
  const report = blankReport(problems);
  const add: Add = (where, detail, blob) => problems.push(blob === undefined ? { where, detail } : { blob, where, detail });
  await verifyInto(o, report, add);
  // Workers finish in any order: sort so the same world always gives the same report.
  const key = (p: VerifyReport['problems'][number]) => [p.where, p.blob ?? '', p.detail];
  problems.sort((a, b) => {
    const [x, y] = [key(a), key(b)];
    for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i] ? -1 : 1;
    return 0;
  });
  report.ok = problems.length === 0;
  return report;
}

/** Fills `report`; returns early when a file the rest depends on cannot be read. */
async function verifyInto(o: VerifyOptions, report: VerifyReport, add: Add): Promise<void> {
  const wf = await readBytes(join(o.root, 'world.json'));
  if (!wf.ok) {
    add('world', `world.json is ${wf.detail}`);
    return;
  }
  const world = parseJson(wf.bytes, parseWorld, 'world.json', (d) => add('world', d));
  if (!world) return;
  report.world = world.id;
  report.revision = world.revision;

  const cf = await listedFile(o.root, world.catalog.path, world.catalog.bytes, world.catalog.sha256, (d) => add('catalog', d));
  if (!cf) return;
  report.catalogSha256 = sha256Of(cf);
  const catalog = parseJson(cf, parseCatalog, world.catalog.path, (d) => add('catalog', d));
  if (!catalog) return;
  if (catalog.world !== world.id || catalog.revision !== world.revision) {
    add('catalog', `belongs to ${catalog.world} r${catalog.revision}, the world is ${world.id} r${world.revision}`);
  }

  const shards = await loadShards(o.root, world, catalog, add);
  const structure = checkStructure(world, catalog, shards, add);
  const { refs } = structure;
  for (const sha of world.bootstrap) if (!refs.has(sha)) add('world', `bootstrap blob ${sha} is not a resource of the catalog`, sha);

  const textures = [...refs.values()].filter((r) => r.d.kind === 'texture').map((r) => r.d.sha256);
  const sample = seededSample(textures, world.seed, o.transcodeSample);
  let transcoder: Transcoder | undefined;
  if (sample.size > 0) {
    try {
      transcoder = await loadTranscoder();
    } catch (e) {
      add('world', `the Basis transcoder does not load: ${message(e)}`);
    }
  }
  const outcomes = new Map<string, Outcome>();
  await eachLimit([...refs.keys()].sort(), BLOB_CONCURRENCY, async (sha) => {
    const ref = refs.get(sha)!;
    try {
      outcomes.set(sha, await checkBlob(o.root, sha, ref, sample.has(sha), transcoder, add));
    } catch (e) {
      add(ref.where, `${ref.d.kind} check failed: ${message(e)}`, sha);
      outcomes.set(sha, { unreadable: true, transcode: sample.has(sha) ? { ok: false } : undefined });
    }
  });

  const fingerprints = new Map<string, number>();
  const rates: number[] = [];
  for (const [sha, out] of outcomes) {
    const kind = refs.get(sha)!.d.kind;
    if (out.unreadable) report.unreadableBlobs++;
    if (out.length !== undefined) {
      report.blobs++;
      report.storedBytes += out.length;
      report.byKind[kind].blobs++;
      report.byKind[kind].storedBytes += out.length;
    }
    if (out.fingerprint) fingerprints.set(`${kind}:${out.fingerprint}`, (fingerprints.get(`${kind}:${out.fingerprint}`) ?? 0) + 1);
    if (out.transcode?.ok) rates.push(out.transcode.msPerMegapixel!);
  }
  // A total with blobs left out is not a measurement of the world, so it cannot pass.
  report.passesFourGiB = report.unreadableBlobs === 0 && report.storedBytes > FOUR_GIB;
  for (const n of fingerprints.values()) if (n > 1) report.containerOnlyDuplicates += n;
  report.transcoded = {
    sampled: sample.size,
    failed: [...sample].filter((sha) => !outcomes.get(sha)?.transcode?.ok).length,
    msPerMegapixel: rates.length > 0 ? { bc7: rates.reduce((a, b) => a + b, 0) / rates.length } : 'unmeasured',
  };

  const bootBytes = world.bootstrap.reduce((n, sha) => n + (outcomes.get(sha)?.length ?? 0), 0);
  report.bootstrap = { blobs: world.bootstrap.length, storedBytes: bootBytes, plusManifestAndCatalog: bootBytes + wf.bytes.length + cf.length, codeAndDecoders: 'unmeasured' };

  for (const r of world.routes) {
    try {
      report.demand[r.id] = {
        desktop: routeDemand(world, catalog, shards, r.id, DEMAND_DESKTOP),
        phoneFloor: routeDemand(world, catalog, shards, r.id, DEMAND_PHONE_FLOOR),
      };
    } catch (e) {
      add('world', `route ${r.id}: demand cannot be computed: ${message(e)}`);
    }
  }

  report.cells = structure.cells;
  report.shards = shards.length;
  report.entities = structure.entities;

  if (o.views) {
    try {
      const r = await renderViews({ root: o.root, world, catalog, shards, dir: o.viewsDir ?? join(o.root, 'views'), viewTexels: o.viewTexels, viewAt: o.viewAt });
      for (const p of r.problems) add(p.where, p.detail);
    } catch (e) {
      add('world', `the views could not be rendered: ${message(e)}`);
    }
  }
}
