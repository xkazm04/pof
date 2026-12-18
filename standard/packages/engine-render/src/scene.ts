/**
 * The retained scene as data. A game never touches a renderer object: it holds a `Scene`, edits it
 * with a typed command list through `applyCommands` (pure), and hands the result to a `Renderer`.
 * Nodes are plain JSON-friendly records keyed by id; an unchanged node keeps its object identity
 * across applies, which is what lets an adapter keep what did not change (`diffScenes`).
 *
 * Coordinates: world pixels, x right, y down. A sprite's `z` is its DEPTH for the 2.5D sort
 * (larger = farther = drawn first). A light's `z` is its HEIGHT toward the viewer above the
 * picture plane (larger = flatter, wider light). Colours are 0xRRGGBB numbers.
 */

/** A renderer-independent asset id, resolved by the host's `AssetSource`; never a URL in game data. */
export type AssetId = string;

export type BlendMode = 'normal' | 'add' | 'multiply';

export interface Material {
  albedo: AssetId;
  /** Tangent-space normal map, same page layout as `albedo` (OpenGL convention, +Y up). Absent = lit flat. */
  normal?: AssetId;
  /** Emissive map, same page layout as `albedo`; added after lighting. */
  emissive?: AssetId;
  blend: BlendMode;
  /** Multiplies the albedo, 0xRRGGBB. */
  tint?: number;
}

/** A frame rectangle in page pixels, shared by the albedo, normal and emissive pages of one material. */
export interface FrameRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface SpriteFields {
  layer: string;
  material: Material;
  /** Absent = the whole page. */
  frame?: FrameRect;
  /** 0..1 within the frame; absent = centre (0.5, 0.5). */
  anchorX?: number;
  anchorY?: number;
  x: number;
  y: number;
  /** Depth for the 2.5D sort: larger is farther and drawn earlier. */
  z: number;
  scaleX?: number;
  scaleY?: number;
  /** Radians. */
  rotation?: number;
  alpha?: number;
  visible?: boolean;
}
export interface SpriteNode extends SpriteFields {
  kind: 'sprite';
  id: string;
}

export interface PointLightFields {
  type: 'point';
  x: number;
  y: number;
  /** Height above the picture plane, world px. */
  z: number;
  color: number;
  intensity: number;
  /** World px at which the light's contribution reaches zero. */
  radius: number;
}
export interface AmbientLightFields {
  type: 'ambient';
  color: number;
  intensity: number;
}
/** A directional rim: `dirX/dirY` is the direction the light travels (screen space, y down). */
export interface RimLightFields {
  type: 'rim';
  dirX: number;
  dirY: number;
  color: number;
  intensity: number;
}
export type LightFields = PointLightFields | AmbientLightFields | RimLightFields;
export type LightNode = LightFields & { kind: 'light'; id: string };

export type SortMode = 'depth' | 'y' | 'none';
export interface LayerFields {
  /** 1 = moves with the camera, 0 = fixed to the screen, 0.5 = half speed (background). */
  parallax: number;
  sort: SortMode;
  /** Draw order between layers, ascending; ties keep insertion order. */
  order: number;
}
export interface LayerNode extends LayerFields {
  kind: 'layer';
  id: string;
}

export type SceneNode = SpriteNode | LightNode | LayerNode;

export interface Camera {
  /** The world point at the centre of the viewport. */
  x: number;
  y: number;
  zoom: number;
  /** A standing shake amplitude in screen px (0 = none); timed shakes come from `effect`. */
  shake: number;
}

export type EffectKind = 'flash' | 'shake';
export interface EffectSpec {
  kind: EffectKind;
  durationMs: number;
  /** flash: peak overlay alpha 0..1; shake: amplitude in screen px. */
  intensity: number;
  /** flash colour, default white. */
  color?: number;
}
export interface ActiveEffect extends EffectSpec {
  startMs: number;
}

export interface Scene {
  layers: Readonly<Record<string, LayerNode>>;
  sprites: Readonly<Record<string, SpriteNode>>;
  lights: Readonly<Record<string, LightNode>>;
  camera: Camera;
  effects: readonly ActiveEffect[];
  /** Scene time, advanced only by the `advance` command: the engine owns no clock. */
  timeMs: number;
  /** Clear colour behind every layer. */
  background: number;
  /** Insertion sequence per node id (stable tie-break for sorting). */
  seq: Readonly<Record<string, number>>;
  nextSeq: number;
}

type Patch<T> = Partial<T>;
export type SpritePatch = Patch<SpriteFields>;
export type LightPatch = Patch<PointLightFields> | Patch<AmbientLightFields> | Patch<RimLightFields>;
export type LayerPatch = Patch<LayerFields>;

export type SceneCommand =
  | { op: 'add'; node: SceneNode }
  | { op: 'set'; kind: 'sprite'; id: string; patch: SpritePatch }
  | { op: 'set'; kind: 'light'; id: string; patch: LightPatch }
  | { op: 'set'; kind: 'layer'; id: string; patch: LayerPatch }
  | { op: 'remove'; id: string }
  | { op: 'camera'; patch: Partial<Camera> }
  | { op: 'effect'; effect: EffectSpec }
  | { op: 'background'; color: number }
  /** Moves scene time forward and expires finished effects. */
  | { op: 'advance'; dtMs: number };

export interface CommandIssue {
  index: number;
  op: SceneCommand['op'];
  reason: string;
}

export interface ApplyResult {
  scene: Scene;
  issues: readonly CommandIssue[];
}

export function createScene(init: { camera?: Partial<Camera>; background?: number } = {}): Scene {
  return {
    layers: {},
    sprites: {},
    lights: {},
    camera: { x: 0, y: 0, zoom: 1, shake: 0, ...init.camera },
    effects: [],
    timeMs: 0,
    background: init.background ?? 0x000000,
    seq: {},
    nextSeq: 0,
  };
}

function tableOf(kind: SceneNode['kind']): 'sprites' | 'lights' | 'layers' {
  return kind === 'sprite' ? 'sprites' : kind === 'light' ? 'lights' : 'layers';
}

function findKind(scene: Scene, id: string): SceneNode['kind'] | undefined {
  if (Object.hasOwn(scene.sprites, id)) return 'sprite';
  if (Object.hasOwn(scene.lights, id)) return 'light';
  if (Object.hasOwn(scene.layers, id)) return 'layer';
  return undefined;
}

const RESERVED_PATCH_KEYS = ['kind', 'id'];

/**
 * Applies commands in order and returns a new scene; the input is never mutated, and nodes no
 * command touched keep their identity. A command that cannot apply (duplicate id, unknown id,
 * kind mismatch, sprite on a missing layer, removing a layer that still holds sprites) is skipped
 * and reported in `issues`, never thrown.
 */
export function applyCommands(scene: Scene, cmds: readonly SceneCommand[]): ApplyResult {
  const issues: CommandIssue[] = [];
  // Copy-on-first-write per table, so a batch of N commands copies each table at most once.
  let sprites = scene.sprites as Record<string, SpriteNode>;
  let lights = scene.lights as Record<string, LightNode>;
  let layers = scene.layers as Record<string, LayerNode>;
  let seq = scene.seq as Record<string, number>;
  const owned = { sprites: false, lights: false, layers: false, seq: false };
  let camera = scene.camera;
  let effects = scene.effects;
  let timeMs = scene.timeMs;
  let background = scene.background;
  let nextSeq = scene.nextSeq;

  const own = (t: 'sprites' | 'lights' | 'layers'): Record<string, SceneNode> => {
    if (!owned[t]) {
      owned[t] = true;
      if (t === 'sprites') sprites = { ...sprites };
      else if (t === 'lights') lights = { ...lights };
      else layers = { ...layers };
    }
    return (t === 'sprites' ? sprites : t === 'lights' ? lights : layers) as Record<string, SceneNode>;
  };
  const ownSeq = (): Record<string, number> => {
    if (!owned.seq) {
      owned.seq = true;
      seq = { ...seq };
    }
    return seq;
  };
  const current = (): Scene => ({ ...scene, sprites, lights, layers });

  cmds.forEach((cmd, index) => {
    const fail = (reason: string): void => {
      issues.push({ index, op: cmd.op, reason });
    };
    switch (cmd.op) {
      case 'add': {
        const node = cmd.node;
        if (findKind(current(), node.id) !== undefined) return fail(`id '${node.id}' already exists`);
        if (node.kind === 'sprite' && !Object.hasOwn(layers, node.layer)) return fail(`sprite '${node.id}' names missing layer '${node.layer}'`);
        own(tableOf(node.kind))[node.id] = node;
        ownSeq()[node.id] = nextSeq++;
        return;
      }
      case 'set': {
        const kind = findKind(current(), cmd.id);
        if (kind === undefined) return fail(`unknown id '${cmd.id}'`);
        if (kind !== cmd.kind) return fail(`id '${cmd.id}' is a ${kind}, not a ${cmd.kind}`);
        const patch = cmd.patch as Record<string, unknown>;
        if (RESERVED_PATCH_KEYS.some((k) => Object.hasOwn(patch, k))) return fail('a patch may not change kind or id');
        if (cmd.kind === 'sprite' && cmd.patch.layer !== undefined && !Object.hasOwn(layers, cmd.patch.layer)) {
          return fail(`sprite '${cmd.id}' names missing layer '${cmd.patch.layer}'`);
        }
        const table = own(tableOf(kind));
        table[cmd.id] = { ...table[cmd.id], ...patch } as SceneNode;
        return;
      }
      case 'remove': {
        const kind = findKind(current(), cmd.id);
        if (kind === undefined) return fail(`unknown id '${cmd.id}'`);
        if (kind === 'layer' && Object.values(sprites).some((s) => s.layer === cmd.id)) return fail(`layer '${cmd.id}' still holds sprites`);
        delete own(tableOf(kind))[cmd.id];
        delete ownSeq()[cmd.id];
        return;
      }
      case 'camera':
        camera = { ...camera, ...cmd.patch };
        return;
      case 'effect':
        if (!(cmd.effect.durationMs > 0)) return fail('effect durationMs must be > 0');
        effects = [...effects, { ...cmd.effect, startMs: timeMs }];
        return;
      case 'background':
        background = cmd.color;
        return;
      case 'advance': {
        if (!(cmd.dtMs >= 0)) return fail('advance dtMs must be >= 0');
        timeMs += cmd.dtMs;
        const t = timeMs;
        if (effects.some((e) => t - e.startMs >= e.durationMs)) effects = effects.filter((e) => t - e.startMs < e.durationMs);
        return;
      }
    }
  });

  const changed =
    owned.sprites || owned.lights || owned.layers || owned.seq || camera !== scene.camera || effects !== scene.effects || timeMs !== scene.timeMs || background !== scene.background;
  if (!changed) return { scene, issues };
  return { scene: { layers, sprites, lights, camera, effects, timeMs, background, seq, nextSeq }, issues };
}

export interface TableDiff {
  added: string[];
  changed: string[];
  removed: string[];
}
export interface SceneDiff {
  sprites: TableDiff;
  lights: TableDiff;
  layers: TableDiff;
  camera: boolean;
  effects: boolean;
  time: boolean;
  background: boolean;
}

function diffTable<T>(prev: Readonly<Record<string, T>>, next: Readonly<Record<string, T>>): TableDiff {
  const out: TableDiff = { added: [], changed: [], removed: [] };
  if (prev === next) return out;
  for (const id in next) {
    if (!Object.hasOwn(prev, id)) out.added.push(id);
    else if (prev[id] !== next[id]) out.changed.push(id);
  }
  for (const id in prev) if (!Object.hasOwn(next, id)) out.removed.push(id);
  return out;
}

/** What changed between two scenes, by node identity: O(1) per untouched table, O(n) otherwise. */
export function diffScenes(prev: Scene | undefined, next: Scene): SceneDiff {
  const base = prev ?? createScene();
  return {
    sprites: diffTable(prev ? base.sprites : {}, next.sprites),
    lights: diffTable(prev ? base.lights : {}, next.lights),
    layers: diffTable(prev ? base.layers : {}, next.layers),
    camera: !prev || prev.camera !== next.camera,
    effects: !prev || prev.effects !== next.effects,
    time: !prev || prev.timeMs !== next.timeMs,
    background: !prev || prev.background !== next.background,
  };
}

export function isEmptyDiff(d: SceneDiff): boolean {
  const empty = (t: TableDiff): boolean => t.added.length === 0 && t.changed.length === 0 && t.removed.length === 0;
  return empty(d.sprites) && empty(d.lights) && empty(d.layers) && !d.camera && !d.effects && !d.time && !d.background;
}

/** Every asset id the scene's materials reference, deduplicated, in first-seen order. */
export function assetIdsOf(scene: Scene): AssetId[] {
  const seen = new Set<AssetId>();
  for (const s of Object.values(scene.sprites)) {
    seen.add(s.material.albedo);
    if (s.material.normal !== undefined) seen.add(s.material.normal);
    if (s.material.emissive !== undefined) seen.add(s.material.emissive);
  }
  return [...seen];
}
