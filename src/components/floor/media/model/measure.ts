/**
 * What a loaded 3D model is, measured from the model itself: how heavy it is, how large, what it moves. Pure: no
 * drawing. Levels of detail and collision shapes that a file carries beside the model are found by the names engines
 * give them, so the page draws the model once and says what else is in the file.
 */
import { Box3, Vector3, type AnimationClip, type BufferGeometry, type InstancedMesh, type Material, type Mesh, type Object3D, type Texture } from 'three';

export interface ModelFacts {
  triangles: number;
  vertices: number;
  meshes: number;
  materials: number;
  textures: number;
  /** The longest side of its largest texture, pixels. */
  largestTexture?: number;
  bones: number;
  /** Width, height, depth: metres, or the file's own units when it does not say which. */
  size: [number, number, number];
  metres: boolean;
  clips: string[];
  /** In the file but not drawn. */
  aside: { detail: number; collision: number };
}

export const isMesh = (o: Object3D): o is Mesh => (o as Mesh).isMesh === true;
const isCopies = (o: Object3D): o is InstancedMesh => (o as InstancedMesh).isInstancedMesh === true;
export const materialsOf = (m: Mesh): Material[] => (Array.isArray(m.material) ? m.material : [m.material]);
export const texturesOf = (m: Material): Texture[] => Object.values(m).filter((v): v is Texture => !!v && typeof v === 'object' && (v as Texture).isTexture === true);

const COLLISION = /^(?:UCX|UBX|USP|UCP)_|-(?:col|colonly|convcol|convcolonly)$/i;
const DETAIL = /_LOD([1-9]\d*)$/i;
const namedLike = (o: Object3D, re: RegExp): boolean => { for (let n: Object3D | null = o; n; n = n.parent) if (re.test(n.name)) return true; return false; };

/** Hides collision shapes and the lower levels of detail that stand beside a first one; says how many meshes that is. */
export function setAside(root: Object3D): ModelFacts['aside'] {
  const meshes: Mesh[] = [];
  root.traverse((o) => { if (isMesh(o)) meshes.push(o); });
  const collision = meshes.filter((m) => namedLike(m, COLLISION)), first = meshes.some((m) => namedLike(m, /_LOD0$/i));
  const detail = first ? meshes.filter((m) => !collision.includes(m) && namedLike(m, DETAIL)) : [];
  // A file that holds nothing but shapes of that kind is drawn as it is.
  if (collision.length + detail.length === meshes.length) return { detail: 0, collision: 0 };
  for (const m of [...collision, ...detail]) m.visible = false;
  return { detail: detail.length, collision: collision.length };
}

const trianglesOf = (g: BufferGeometry): number => Math.floor((g.index ? g.index.count : g.attributes.position?.count ?? 0) / 3);

/** The box around what is drawn. */
export function boxOf(root: Object3D): Box3 {
  const box = new Box3(), one = new Box3();
  root.updateMatrixWorld(true);
  root.traverseVisible((o) => { if (isMesh(o)) box.union(one.setFromObject(o)); });
  return box;
}

export function measureModel(root: Object3D, clips: readonly AnimationClip[], metres: boolean, aside: ModelFacts['aside']): ModelFacts {
  const materials = new Set<Material>(), textures = new Set<Texture>(), bones = new Set<Object3D>();
  let triangles = 0, vertices = 0, meshes = 0;
  root.traverseVisible((o) => {
    if ((o as { isBone?: boolean }).isBone) bones.add(o);
    if (!isMesh(o)) return;
    const n = isCopies(o) ? o.count : 1;
    meshes += n;
    triangles += trianglesOf(o.geometry) * n;
    vertices += (o.geometry.attributes.position?.count ?? 0) * n;
    for (const m of materialsOf(o)) { materials.add(m); for (const t of texturesOf(m)) textures.add(t); }
  });
  const s = boxOf(root).getSize(new Vector3());
  const sides = [...textures].map((t) => { const i = t.image as { width?: number; height?: number } | null; return Math.max(i?.width ?? 0, i?.height ?? 0); });
  // One picture used for two channels (metalness and roughness) is one texture.
  const images = new Set([...textures].map((t) => t.source.uuid)).size, largest = Math.max(0, ...sides);
  return { triangles, vertices, meshes, materials: materials.size, textures: images, ...(largest ? { largestTexture: largest } : {}), bones: bones.size, size: [s.x, s.y, s.z], metres, clips: clips.map((c) => c.name), aside };
}

const n = (v: number): string => v.toLocaleString('en-US');
const some = (count: number, one: string, many = `${one}s`): string => `${n(count)} ${count === 1 ? one : many}`;

/** "2.3 × 0.42 × 0.9 m", in centimetres when the longest side is under a metre. */
export function sizeWords({ size, metres }: Pick<ModelFacts, 'size' | 'metres'>): string {
  const longest = Math.max(...size), cm = metres && longest < 1, k = cm ? 100 : 1;
  const one = (v: number) => (v * k).toLocaleString('en-US', { maximumFractionDigits: longest * k >= 100 ? 0 : longest * k >= 10 ? 1 : 2 });
  return `${size.map(one).join(' \u00D7 ')} ${metres ? (cm ? 'cm' : 'm') : 'units'}`;
}

/** The facts of a model, each with its name. */
export function factRows(f: ModelFacts): { label: string; value: string }[] {
  return [
    { label: 'Size', value: sizeWords(f) }, { label: 'Triangles', value: n(f.triangles) }, { label: 'Parts', value: n(f.meshes) }, { label: 'Materials', value: n(f.materials) },
    { label: 'Textures', value: f.textures ? `${n(f.textures)}${f.largestTexture ? `, up to ${f.largestTexture} px` : ''}` : 'None' },
    ...(f.bones ? [{ label: 'Bones', value: n(f.bones) }] : []), ...(f.clips.length ? [{ label: 'Animations', value: n(f.clips.length) }] : []),
  ];
}

/** What a person should know before they trust the picture. `lost`: the textures its file names that were not found. */
export function modelNotes(f: ModelFacts, lost: readonly string[]): string[] {
  const longest = Math.max(...f.size), out: string[] = [];
  if (!f.triangles) out.push('The file holds no surface to draw.');
  if (lost.length) out.push(`${some(lost.length, 'texture')} its file names ${lost.length === 1 ? 'was' : 'were'} not found: ${lost.slice(0, 3).join(', ')}${lost.length > 3 ? ' and more' : ''}. Those surfaces are drawn plain.`);
  if (!f.metres) out.push('This format does not say which unit it uses, so its real size is not known.');
  // The size a generator gives a model when nobody sets one (registry: generated-asset-world-scale, normalisation band).
  else if (longest >= 0.9 && longest <= 1.1) out.push('Its longest side is about 1 m. Generators give that size by default, so its real size may not have been set.');
  else if (longest > 100) out.push('It is more than 100 m long. The file may have been written in centimetres.');
  const { detail, collision } = f.aside;
  if (detail || collision) out.push(`Also in the file and not drawn: ${[detail ? some(detail, 'lower level of detail', 'lower levels of detail') : '', collision ? some(collision, 'collision shape') : ''].filter(Boolean).join(' and ')}.`);
  return out;
}
