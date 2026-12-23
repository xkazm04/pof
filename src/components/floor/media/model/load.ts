/**
 * Reads a 3D model file: glTF (`.glb`, `.gltf` with its files beside it), FBX and OBJ. Each loader, and each decoder a
 * glTF file needs, is fetched only when a file calls for it, always from Poof itself. A file names its textures beside
 * it, so those are asked for in the model's own folder; one that is not there is named, not hidden.
 */
import { LoadingManager, type AnimationClip, type Material, type MeshStandardMaterial, type Object3D, type Texture, type WebGLRenderer } from 'three';
import { extOf } from '@/lib/floor/mediaKind';
import { isMesh, materialsOf } from './measure';

export interface LoadedModel {
  root: Object3D;
  clips: AnimationClip[];
  /** What one unit of the file is in metres; undefined when the format does not say. */
  metresPerUnit?: number;
  /** Textures it names that were not found (filled while they load, which an FBX does after it is drawn). */
  lost: string[];
  /** When every file beside it has arrived or was given up. */
  settled: Promise<void>;
  dispose: () => void;
}
type Read = Omit<LoadedModel, 'lost' | 'settled'>;

export interface LoadAsk {
  /** The address of a file of the game, by its path. */
  urlOf: (path: string) => string;
  signal: AbortSignal;
  onProgress: (loaded: number, total?: number) => void;
  /** A side file (a texture) arrived or was given up. */
  onSide: () => void;
  renderer: WebGLRenderer;
}

const SIDE = 'beside-the-model/';
/** The colour of a surface that has none, linear. */
export const CLAY = [0.62, 0.6, 0.57] as const;

/** Where a file named by the model is: beside it, or up from there. A path of another computer is looked for by its name. */
export function besidePath(model: string, named: string): string {
  const dir = model.split('/').slice(0, -1), raw = named.replace(/\\/g, '/');
  if (/^(?:[a-z]:)?\//i.test(raw)) return [...dir, raw.split('/').pop() ?? raw].join('/');
  const at = [...dir];
  for (const part of raw.split('/')) {
    if (part === '..') { if (!at.length) return [...dir, raw.split('/').pop() ?? raw].join('/'); at.pop(); } else if (part && part !== '.') at.push(part);
  }
  return at.join('/');
}

/** What an address inside a model means: something the file carries itself, a file of the game, or a file on another computer, which is never asked for. */
export function sideOf(model: string, url: string): 'inside' | 'elsewhere' | { path: string } {
  if (/^(?:data|blob):/i.test(url)) return 'inside';
  let name = url.startsWith(SIDE) ? url.slice(SIDE.length) : url;
  try { name = decodeURIComponent(name); } catch { /* a name with a lone percent sign is used as it stands */ }
  return /^(?:[a-z][a-z0-9+.-]+:)?\/\//i.test(name) ? 'elsewhere' : { path: besidePath(model, name) };
}

/** A surface without a colour of its own (white) in the colour of clay. */
function toClay(m: Material): void {
  const own = (m as MeshStandardMaterial).color;
  if (own?.getHex() === 0xffffff) own.setRGB(...CLAY);
}

/** Takes a texture that never arrived off its material: drawn without a picture it would be black, not plain. */
export function dropEmpty(root: Object3D): void {
  root.traverse((o) => {
    if (!isMesh(o)) return;
    for (const m of materialsOf(o)) for (const [key, t] of Object.entries(m)) {
      if (!t || typeof t !== 'object' || (t as Texture).isTexture !== true || (t as Texture).image) continue;
      Object.assign(m, { [key]: null });
      if (key === 'map') toClay(m);
      m.needsUpdate = true;
    }
  });
}

async function bytesOf(url: string, { signal, onProgress }: LoadAsk): Promise<ArrayBuffer> {
  const res = await fetch(url, { signal });
  if (!res.ok || !res.body) throw new Error(res.status === 404 ? 'The file is not there any more.' : 'The file could not be read.');
  const total = Number(res.headers.get('content-length')) || undefined, parts: Uint8Array[] = [];
  let loaded = 0;
  for (const reader = res.body.getReader(); ;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    loaded += value.length;
    onProgress(loaded, total);
  }
  const all = new Uint8Array(loaded);
  let at = 0;
  for (const p of parts) { all.set(p, at); at += p.length; }
  return all.buffer;
}

/** The part of a glTF file that says what it needs: the whole text, or a `.glb`'s first chunk. */
export function gltfHead(data: ArrayBuffer): string {
  const view = new DataView(data), binary = data.byteLength > 20 && view.getUint32(0, true) === 0x46546c67;
  const [from, length] = binary ? [20, Math.min(view.getUint32(12, true), data.byteLength - 20)] : [0, data.byteLength];
  return new TextDecoder().decode(new Uint8Array(data, from, length));
}

async function readGltf(data: ArrayBuffer, manager: LoadingManager, renderer: WebGLRenderer): Promise<Read> {
  const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
  const loader = new GLTFLoader(manager), head = gltfHead(data), done: (() => void)[] = [];
  if (head.includes('KHR_draco_mesh_compression')) {
    const { DRACOLoader } = await import('three/examples/jsm/loaders/DRACOLoader.js'), draco = new DRACOLoader();
    loader.setDRACOLoader(draco);
    done.push(() => draco.dispose());
  }
  if (head.includes('meshopt_compression')) loader.setMeshoptDecoder((await import('three/examples/jsm/libs/meshopt_decoder.module.js')).MeshoptDecoder);
  if (head.includes('KHR_texture_basisu')) {
    const { KTX2Loader } = await import('three/examples/jsm/loaders/KTX2Loader.js'), ktx = new KTX2Loader().detectSupport(renderer);
    loader.setKTX2Loader(ktx);
    done.push(() => ktx.dispose());
  }
  const gltf = await loader.parseAsync(data, SIDE);
  return { root: gltf.scene, clips: gltf.animations, metresPerUnit: 1, dispose: () => { for (const f of done) f(); } };
}

async function readFbx(data: ArrayBuffer, manager: LoadingManager): Promise<Read> {
  const { FBXLoader } = await import('three/examples/jsm/loaders/FBXLoader.js');
  const root = new FBXLoader(manager).parse(data, SIDE), factor: unknown = root.userData.unitScaleFactor;
  // FBX counts in centimetres times the factor its writer states.
  return { root, clips: root.animations, metresPerUnit: (typeof factor === 'number' && factor > 0 ? factor : 1) / 100, dispose: () => undefined };
}

async function readObj(data: ArrayBuffer): Promise<Read> {
  const { OBJLoader } = await import('three/examples/jsm/loaders/OBJLoader.js'), root = new OBJLoader().parse(new TextDecoder().decode(data));
  // Its colours are in another file, which most exports leave behind: plain clay is seen better than white on white.
  root.traverse((o) => { if (isMesh(o)) for (const m of materialsOf(o)) toClay(m); });
  return { root, clips: [], dispose: () => undefined };
}

/** The model at `path`. Rejects with words a person can act on. */
export async function loadModel(path: string, ask: LoadAsk): Promise<LoadedModel> {
  const lost: string[] = [], manager = new LoadingManager(), ext = extOf(path);
  let root: Object3D | undefined, waits = false, settle = () => {};
  const settled = new Promise<void>((done) => { settle = done; });
  const named = new Map<string, string>();
  manager.setURLModifier((url) => {
    const side = sideOf(path, url);
    if (side === 'inside') return url;
    // Nothing answers this address, so the texture counts as not found.
    const to = side === 'elsewhere' ? `data:,${encodeURIComponent(url)}` : ask.urlOf(side.path);
    named.set(to, url);
    return to;
  });
  manager.onError = (url) => { lost.push((named.get(url) ?? 'a texture').split(/[\\/]/).pop() ?? url); ask.onSide(); };
  manager.onProgress = () => ask.onSide();
  manager.onStart = () => { waits = true; };
  manager.onLoad = () => { waits = false; if (lost.length && root) { dropEmpty(root); ask.onSide(); } if (root) settle(); };
  const data = await bytesOf(ask.urlOf(path), ask);
  try {
    const read = ext === '.fbx' ? await readFbx(data, manager) : ext === '.obj' ? await readObj(data) : await readGltf(data, manager, ask.renderer);
    root = read.root;
    if (lost.length) dropEmpty(root);
    if (!waits) settle();
    return { ...read, lost, settled };
  } catch (e) {
    const half = lost.find((f) => extOf(f) === '.bin');
    if (half) throw new Error(`The model needs ${half} beside it, and that file is not there.`, { cause: e });
    throw new Error(`The file could not be opened as a ${ext === '.fbx' ? 'FBX' : ext === '.obj' ? 'OBJ' : 'glTF'} model.`, { cause: e });
  }
}
