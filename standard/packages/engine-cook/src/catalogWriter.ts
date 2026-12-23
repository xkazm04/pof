import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { CATALOG_FORMAT, CATALOG_SHARD_FORMAT, WORLD_FORMAT, parseCatalog, parseCatalogShard, parseWorld } from '@pof-std/contracts';
import type { CatalogShard, CellEntry, LayerEntry, MaterialEntry, MaterialKind, Placement, ResourceDescriptor, World } from '@pof-std/contracts';
import { shardOf } from '@pof-std/engine-world';
import type { Grid } from '@pof-std/engine-world';
import { canonicalJson } from './cache.ts';
import { retryTransient } from './retry.ts';
import { openBlobStore } from './store.ts';

export interface SimDraft {
  heightfield: ResourceDescriptor;
  boxes: CellEntry['sim']['boxes'];
  interactables: CellEntry['sim']['interactables'];
}

/** A material with its textures as descriptors. `kind` is required: the writer writes format revision 2. */
export type MaterialDraft = Omit<MaterialEntry, 'baseColor' | 'normal' | 'orm' | 'emissive' | 'light' | 'kind'> & {
  kind: MaterialKind;
  baseColor?: ResourceDescriptor;
  normal?: ResourceDescriptor;
  orm?: ResourceDescriptor;
  emissive?: ResourceDescriptor;
  light?: ResourceDescriptor;
};

export interface LayerDraft {
  /** Extras only: the writer adds the terrain heightfield, every placed mesh and every texture the layer uses. */
  resources: ResourceDescriptor[];
  terrain?: { heightfield: ResourceDescriptor; stride: number; material: MaterialDraft; entity: number };
  placements: {
    entity: number;
    mesh: ResourceDescriptor;
    lod: number;
    materials: MaterialDraft[];
    t: [number, number, number];
    r: [number, number, number, number];
    s: number;
    /** Written only when it is not the default (white; light 255 and 255). */
    tint?: [number, number, number, number];
    light?: { sun: number; sky: number };
  }[];
}

export interface CellProducts {
  /** Cell coordinates in the whole grid. */
  x: number;
  z: number;
  sim: SimDraft;
  coarse: LayerDraft;
  detail: LayerDraft;
  rooms?: { id: string; detail: LayerDraft }[];
}

export interface CatalogWriter {
  /** `x`, `z` are shard coordinates. Interns descriptors and materials, validates, writes `shards/<x>_<z>.json`. */
  addShard(x: number, z: number, coarse: LayerDraft, cells: CellProducts[]): Promise<void>;
  finish(o: { world: Omit<World, 'catalog' | 'format'>; root: LayerDraft }): Promise<{ worldPath: string; catalogSha256: string }>;
}

const SLOTS = ['baseColor', 'normal', 'orm', 'emissive', 'light'] as const;

/** One document's resource and material tables. */
class Tables {
  readonly resources: ResourceDescriptor[] = [];
  readonly materials: MaterialEntry[] = [];
  private readonly resourceAt = new Map<string, number>();
  private readonly materialAt = new Map<string, number>();

  resource(d: ResourceDescriptor): number {
    const known = this.resourceAt.get(d.sha256);
    if (known !== undefined) {
      if (canonicalJson(this.resources[known]) !== canonicalJson(d)) {
        throw new Error(`two different resource descriptors share sha256 ${d.sha256}`);
      }
      return known;
    }
    this.resources.push(d);
    this.resourceAt.set(d.sha256, this.resources.length - 1);
    return this.resources.length - 1;
  }

  material(m: MaterialDraft): { index: number; textures: number[] } {
    const entry: Record<string, unknown> = {};
    const textures: number[] = [];
    for (const slot of SLOTS) {
      const d = m[slot];
      if (d === undefined) continue;
      const i = this.resource(d);
      entry[slot] = i;
      textures.push(i);
    }
    for (const k of ['normalSpace', 'vertexColor', 'alpha', 'wrap', 'uvScale', 'uvOffset', 'kind'] as const) entry[k] = m[k];
    // Optional keys are omitted, never written as null or undefined.
    if (m.family !== undefined) entry.family = m.family;
    if (m.alphaCutoff !== undefined) entry.alphaCutoff = m.alphaCutoff;
    const key = canonicalJson(entry);
    let index = this.materialAt.get(key);
    if (index === undefined) {
      this.materials.push(entry as MaterialEntry);
      index = this.materials.length - 1;
      this.materialAt.set(key, index);
    }
    return { index, textures };
  }

  /** Converts a draft; fills `entities` with the layer's entity ids and rejects one used twice in the layer. */
  layer(d: LayerDraft, where: string): { entry: LayerEntry; entities: number[] } {
    const resident = new Set<number>();
    const order: number[] = [];
    const need = (i: number) => {
      if (!resident.has(i)) {
        resident.add(i);
        order.push(i);
      }
    };
    d.resources.forEach((r) => need(this.resource(r)));
    const entities: number[] = [];
    const entry: LayerEntry = { resources: order, placements: [] };
    if (d.terrain) {
      const hf = this.resource(d.terrain.heightfield);
      need(hf);
      const m = this.material(d.terrain.material);
      m.textures.forEach(need);
      entry.terrain = { heightfield: hf, stride: d.terrain.stride, material: m.index, entity: d.terrain.entity };
      entities.push(d.terrain.entity);
    }
    for (const p of d.placements) {
      const mesh = this.resource(p.mesh);
      need(mesh);
      const materials = p.materials.map((pm) => {
        const m = this.material(pm);
        m.textures.forEach(need);
        return m.index;
      });
      const placed: Placement = { entity: p.entity, mesh, lod: p.lod, materials, t: p.t, r: p.r, s: p.s };
      // Defaults are omitted: a world has thousands of placements, and readers supply the default.
      if (p.tint !== undefined && p.tint.some((v) => v !== 255)) placed.tint = p.tint;
      if (p.light !== undefined && (p.light.sun !== 255 || p.light.sky !== 255)) placed.light = p.light;
      entry.placements.push(placed);
      entities.push(p.entity);
    }
    const seen = new Set<number>();
    for (const e of entities) {
      if (seen.has(e)) throw new Error(`${where}: entity ${e} appears twice in one layer`);
      seen.add(e);
    }
    return { entry, entities };
  }
}

function claim(seen: Set<number>, entities: number[], where: string): void {
  for (const e of entities) {
    if (seen.has(e)) throw new Error(`${where}: entity ${e} is used twice in the shard`);
  }
  for (const e of entities) seen.add(e);
}

async function writeAtomic(path: string, bytes: Uint8Array): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  const tmp = `${path}.${process.pid}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    await writeFile(tmp, bytes);
    await retryTransient(`rename ${path}`, () => rename(tmp, path));
  } catch (err) {
    await unlink(tmp).catch(() => {});
    throw err;
  }
}

const sha256Of = (b: Uint8Array): string => createHash('sha256').update(b).digest('hex');
const issueText = (issues: { path: string; message: string }[]): string =>
  issues.map((i) => `${i.path || '(root)'}: ${i.message}`).join('; ');

export function openCatalogWriter(root: string, worldId: string, revision: number, grid: Grid): CatalogWriter {
  const store = openBlobStore(root);
  const shardsX = Math.floor(grid.cellsX / grid.shardCells);
  const shardsZ = Math.floor(grid.cellsZ / grid.shardCells);
  const worldPath = join(root, 'world.json');
  const added = new Map<string, { x: number; z: number; path: string; sha256: string; bytes: number }>();
  const keyOf = (x: number, z: number) => `${x},${z}`;

  async function requireBlobs(tables: Tables, where: string): Promise<void> {
    for (const r of tables.resources) {
      if (!(await store.has(r.sha256))) throw new Error(`${where}: blob ${r.sha256} (${r.kind}) is not in the store`);
    }
  }

  /**
   * Replaces one of the world's documents. A finished world on disk lists them by hash, so its `world.json` goes
   * first when the bytes change: a cook that stops half way leaves no world, never one that does not match its files.
   */
  async function replaceDocument(path: string, bytes: Uint8Array): Promise<void> {
    const old = await readFile(path).catch(() => undefined);
    if (old?.equals(bytes)) return;
    await retryTransient(`remove ${worldPath}`, () => rm(worldPath, { force: true }));
    await writeAtomic(path, bytes);
  }

  return {
    async addShard(x, z, coarse, cells) {
      const where = `shard (${x}, ${z})`;
      if (!Number.isInteger(x) || !Number.isInteger(z) || x < 0 || z < 0 || x >= shardsX || z >= shardsZ) {
        throw new Error(`${where} is outside the ${shardsX} x ${shardsZ} shard grid`);
      }
      if (added.has(keyOf(x, z))) throw new Error(`${where} was already added; a shard is written once`);
      const wantCells = grid.shardCells * grid.shardCells;
      const have = new Set<string>();
      for (const c of cells) {
        const s = Number.isInteger(c.x) && Number.isInteger(c.z) && c.x >= 0 && c.z >= 0 && c.x < grid.cellsX && c.z < grid.cellsZ ? shardOf(grid, c.x, c.z) : undefined;
        if (!s || s.x !== x || s.z !== z) throw new Error(`${where}: cell (${c.x}, ${c.z}) does not belong to this shard`);
        if (have.has(keyOf(c.x, c.z))) throw new Error(`${where}: cell (${c.x}, ${c.z}) is given twice`);
        have.add(keyOf(c.x, c.z));
      }
      if (cells.length !== wantCells) throw new Error(`${where}: ${cells.length} cells given, the shard has ${wantCells} cells`);

      const tables = new Tables();
      const shardCoarse = tables.layer(coarse, `${where} coarse`);
      const detailSeen = new Set<number>();
      const coarseSeen = new Set<number>();
      const entries: CellEntry[] = [];
      for (const c of [...cells].sort((a, b) => a.z - b.z || a.x - b.x)) {
        const at = `${where} cell (${c.x}, ${c.z})`;
        const sim = { heightfield: tables.resource(c.sim.heightfield), boxes: c.sim.boxes, interactables: c.sim.interactables };
        const cc = tables.layer(c.coarse, `${at} coarse`);
        const cd = tables.layer(c.detail, `${at} detail`);
        claim(coarseSeen, cc.entities, `${at} coarse`);
        claim(detailSeen, cd.entities, `${at} detail`);
        const entry: CellEntry = { x: c.x, z: c.z, sim, coarse: cc.entry, detail: cd.entry };
        if (c.rooms) {
          entry.rooms = c.rooms.map((r) => {
            const rl = tables.layer(r.detail, `${at} room ${r.id}`);
            claim(detailSeen, rl.entities, `${at} room ${r.id}`);
            return { id: r.id, detail: rl.entry };
          });
        }
        entries.push(entry);
      }
      await requireBlobs(tables, where);

      const shard: CatalogShard = {
        format: CATALOG_SHARD_FORMAT, world: worldId, revision, x, z,
        resources: tables.resources, materials: tables.materials, coarse: shardCoarse.entry, cells: entries,
      };
      const parsed = parseCatalogShard(shard);
      if (!parsed.ok) throw new Error(`${where} fails ${CATALOG_SHARD_FORMAT}: ${issueText(parsed.issues)}`);
      const bytes = new TextEncoder().encode(canonicalJson(shard));
      const path = `shards/${x}_${z}.json`;
      await replaceDocument(join(root, path), bytes);
      added.set(keyOf(x, z), { x, z, path, sha256: sha256Of(bytes), bytes: bytes.byteLength });
    },

    async finish({ world, root: rootDraft }) {
      for (let z = 0; z < shardsZ; z++) {
        for (let x = 0; x < shardsX; x++) {
          if (!added.has(keyOf(x, z))) throw new Error(`shard (${x}, ${z}) was never added`);
        }
      }
      if (world.id !== worldId || world.revision !== revision) {
        throw new Error(`world draft ${world.id} r${world.revision} does not match the writer's ${worldId} r${revision}`);
      }
      if (canonicalJson(world.grid) !== canonicalJson(grid)) throw new Error('world draft grid differs from the writer grid');

      const tables = new Tables();
      const rootLayer = tables.layer(rootDraft, 'root');
      await requireBlobs(tables, 'root');
      const catalog = {
        format: CATALOG_FORMAT, world: worldId, revision,
        shards: [...added.values()].sort((a, b) => a.z - b.z || a.x - b.x),
        root: rootLayer.entry, resources: tables.resources, materials: tables.materials,
      };
      const pc = parseCatalog(catalog);
      if (!pc.ok) throw new Error(`catalog fails ${CATALOG_FORMAT}: ${issueText(pc.issues)}`);
      const catalogBytes = new TextEncoder().encode(canonicalJson(catalog));
      const catalogSha256 = sha256Of(catalogBytes);

      const manifest = {
        ...world,
        format: WORLD_FORMAT,
        catalog: { path: 'catalog.json', sha256: catalogSha256, bytes: catalogBytes.byteLength },
      };
      const pw = parseWorld(manifest);
      if (!pw.ok) throw new Error(`world fails pof.world/1: ${issueText(pw.issues)}`);

      await replaceDocument(join(root, 'catalog.json'), catalogBytes);
      await writeAtomic(worldPath, new TextEncoder().encode(canonicalJson(manifest)));
      return { worldPath, catalogSha256 };
    },
  };
}
