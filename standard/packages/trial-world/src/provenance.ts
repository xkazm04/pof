/**
 * The provenance stage of the cook: `provenance.json` beside the world, naming every source file the
 * cooked world was made from (each asset's mesh file and the image files of its materials, each ground
 * set's images: path relative to the kits root, sha256, licence, and the assets and ground sets made
 * from it), what the generator made itself (synthetic stand-ins, the interior's
 * room shell, the mill worker's segments) and the costumes the mill worker wears. Not a wire format; no timestamps and no absolute paths, so the same cook writes the same
 * file.
 */
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { canonicalJson, writeAtomic } from '@pof-std/engine-cook';
import type { GroundSet } from './groundSets.ts';
import type { KitAsset } from './kits/kitTypes.ts';

export interface ProvenanceFile {
  kit: string;
  /** Relative to the kits root, `/`-separated. */
  path: string;
  sha256: string;
  licence: string;
  assets: string[];
  groundSets: string[];
}

export interface Provenance {
  world: string;
  synthetic: boolean;
  files: ProvenanceFile[];
  /** Assets and ground sets the generator made itself. */
  generated: { assets: string[]; groundSets: string[] };
  /** Kit assets the generator changed at cook time, and how (bridgeEnds.ts); absent when none was. */
  edits?: { asset: string; edits: string[] }[];
  /** The mill worker's costumes the world wears (only when it has a figure): the versioned source files, `file` relative to the mannequin's source-asset folder (standard/trials/phase3/mannequin/). */
  costumes?: { id: string; file: string; sha256: string; generatedBy: string; templateSha256: string; date: string }[];
}

export async function buildProvenance(o: {
  world: string;
  synthetic: boolean;
  kitsRoot: string;
  /** The assets the world places. */
  assets: Pick<KitAsset, 'id' | 'provenance'>[];
  groundSets: Pick<GroundSet, 'name' | 'source'>[];
  /** Ids of meshes the generator built (the room shell, the figure's segments). */
  generatedAssets: string[];
  costumes?: Provenance['costumes'];
}): Promise<Provenance> {
  const files = new Map<string, ProvenanceFile>();
  const generated = { assets: [...o.generatedAssets], groundSets: [] as string[] };
  const fileOf = (kit: string, path: string, licence: string): ProvenanceFile => {
    let f = files.get(path);
    if (!f) files.set(path, (f = { kit, path, sha256: '', licence, assets: [], groundSets: [] }));
    return f;
  };
  for (const a of o.assets) {
    if (o.synthetic || a.provenance.kit === 'synthetic') {
      generated.assets.push(a.id);
      continue;
    }
    // The mesh file, then every image file the asset's materials were made from.
    for (const rel of [a.provenance.file, ...a.provenance.images]) {
      const f = fileOf(a.provenance.kit, `${a.provenance.kit}/${rel}`.replace(/\\/g, '/'), a.provenance.licence);
      if (!f.assets.includes(a.id)) f.assets.push(a.id);
    }
  }
  for (const s of o.groundSets) {
    if (o.synthetic || s.source.files.length === 0) generated.groundSets.push(s.name);
    for (const file of o.synthetic ? [] : s.source.files) fileOf(s.source.kit, file.replace(/\\/g, '/'), s.source.licence).groundSets.push(s.name);
  }
  const list = [...files.values()].sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  for (const f of list) f.sha256 = createHash('sha256').update(await readFile(join(o.kitsRoot, f.path))).digest('hex');
  generated.assets.sort();
  const p: Provenance = { world: o.world, synthetic: o.synthetic, files: list, generated };
  if (o.costumes !== undefined && o.costumes.length > 0) p.costumes = o.costumes;
  const edits = o.assets.filter((a) => a.provenance.edits !== undefined).map((a) => ({ asset: a.id, edits: [...a.provenance.edits!] }));
  if (edits.length > 0) p.edits = edits.sort((a, b) => (a.asset < b.asset ? -1 : a.asset > b.asset ? 1 : 0));
  return p;
}

export async function writeProvenance(root: string, p: Provenance): Promise<string> {
  const path = join(root, 'provenance.json');
  await writeAtomic(path, canonicalJson(p));
  return path;
}
