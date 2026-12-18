/**
 * Adapter #1 of the Poof render seam: `Renderer` (from @pof-std/engine-render) on PixiJS v8.
 * No Pixi type leaves this package; game code holds a `Scene` and a `Renderer`, nothing else.
 *
 * Frame structure (submission economy first, effects second):
 *  - every sprite is three batched Pixi sprites in three mirrored stages: albedo, normal, emissive;
 *    each layer is one container per stage (camera + parallax), depth-sorted by zIndex only when a
 *    sprite in it moved in the sort; frame views over a page share the page's texture source, so
 *    the batcher groups them by page;
 *  - sprites outside the viewport are culled (renderable = false) before submission;
 *  - a frame where nothing changed is skipped;
 *  - `normal` lighting (full / reduced): albedo and normal stages render to two targets, then one
 *    full-screen pass lights each pixel with N point lights + ambient + one rim, and adds emissive;
 *  - `flat-tint` (floor, or a backend without the GLSL pass): the albedo stage renders straight to
 *    the screen with one CPU-computed light tint per sprite (no normal maps, 2 lights);
 *  - `unlit`: a scene with no light node renders albedo straight to the screen.
 */
import {
  Assets,
  Container,
  Mesh,
  MeshGeometry,
  Rectangle,
  RenderTexture,
  Shader,
  Sprite,
  Texture,
  UniformGroup,
  autoDetectRenderer,
  type Renderer as PixiRenderer,
  type TextureSourceLike,
} from 'pixi.js';
import type { FidelityTier } from '@pof-std/contracts';
import {
  LIGHTING_BUDGET,
  MAX_POINT_LIGHTS,
  applyCommands,
  colorOf,
  createScene,
  diffScenes,
  flatLightAt,
  frameView,
  isEmptyDiff,
  orderedLayers,
  rgbOf,
  sortLayerSprites,
  type AssetId,
  type FrameRect,
  type LightingMode,
  type RenderCanvas,
  type RenderStats,
  type Renderer,
  type RendererInitOptions,
  type Scene,
  type SceneCommand,
  type SpriteNode,
  type SubmitResult,
} from '@pof-std/engine-render';
import { flattenFragment, lightingFragment, quadVertex } from './shaders.ts';

interface Page {
  state: 'loading' | 'ready' | 'error';
  texture?: Texture;
  /** Flat-normal twin of the page (same alpha shape), made on first need. */
  flat?: RenderTexture;
  fromAssets: boolean;
  users: Set<string>;
  promise: Promise<void>;
}

interface LayerViews {
  albedo: Container;
  normal: Container;
  emissive: Container;
  sortDirty: boolean;
}

interface Entry {
  node: SpriteNode;
  albedo: Sprite;
  normal: Sprite;
  emissive: Sprite;
}

export interface PixiRendererExtras {
  /** The backend actually in use after init. */
  readonly backend: 'webgl' | 'webgpu' | undefined;
}

function quadGeometry(w: number, h: number): MeshGeometry {
  return new MeshGeometry({
    positions: new Float32Array([0, 0, w, 0, w, h, 0, h]),
    uvs: new Float32Array([0, 0, 1, 0, 1, 1, 0, 1]),
    indices: new Uint32Array([0, 1, 2, 0, 2, 3]),
  });
}

const frameKey = (page: AssetId, variant: 'tex' | 'flat', f: FrameRect | undefined): string =>
  f ? `${variant}|${page}|${f.x},${f.y},${f.w},${f.h}` : `${variant}|${page}|*`;

export function createPixiRenderer(): Renderer & PixiRendererExtras {
  let r: PixiRenderer | undefined;
  let opts: RendererInitOptions | undefined;
  let width = 0;
  let height = 0;
  let resolution = 1;
  let backend: 'webgl' | 'webgpu' | undefined;
  let tier: FidelityTier = 'full';
  let reducedMotion = false;
  let scene: Scene | undefined;
  let needsRender = true;
  let lastMode: LightingMode | undefined;
  let framesDrawn = 0;
  let framesSkipped = 0;
  let drawCalls = 0;
  let lastDrawCalls: number | undefined;
  let lastLights = 0;
  let visibleSprites = 0;
  let emissiveUsers = 0;
  const assetErrors: { id: AssetId; reason: string }[] = [];

  const pages = new Map<AssetId, Page>();
  const frames = new Map<string, Texture>();
  const layers = new Map<string, LayerViews>();
  const entries = new Map<string, Entry>();
  const dirtySprites = new Set<string>();

  const albedoStage = new Container();
  const normalStage = new Container();
  const emissiveStage = new Container();
  const overlay = new Container();
  const composite = new Container();
  let flashSprite: Sprite | undefined;
  let albedoRT: RenderTexture | undefined;
  let normalRT: RenderTexture | undefined;
  let emissiveRT: RenderTexture | undefined;
  let lightMesh: Mesh<MeshGeometry, Shader> | undefined;
  let lightUniforms: UniformGroup | undefined;

  const need = (): PixiRenderer => {
    if (!r) throw new Error('engine-pixi: init() has not completed');
    return r;
  };

  // ---------- assets ----------
  async function loadTexture(id: AssetId): Promise<{ texture: Texture; fromAssets: boolean }> {
    const src = opts?.assets;
    if (!src) throw new Error('no AssetSource');
    if (src.load) {
      const image = await src.load(id);
      return { texture: Texture.from(image as unknown as TextureSourceLike, true), fromAssets: false };
    }
    return { texture: await Assets.load<Texture>(src.url(id)), fromAssets: true };
  }

  function ensurePage(id: AssetId): Page {
    const existing = pages.get(id);
    if (existing) return existing;
    const page: Page = { state: 'loading', fromAssets: false, users: new Set(), promise: Promise.resolve() };
    page.promise = loadTexture(id).then(
      ({ texture, fromAssets }) => {
        page.state = 'ready';
        page.texture = texture;
        page.fromAssets = fromAssets;
        for (const u of page.users) dirtySprites.add(u);
        needsRender = true;
      },
      (err: unknown) => {
        page.state = 'error';
        assetErrors.push({ id, reason: err instanceof Error ? err.message : String(err) });
        for (const u of page.users) dirtySprites.add(u);
        needsRender = true;
      },
    );
    pages.set(id, page);
    return page;
  }

  function flatOf(page: Page): RenderTexture | undefined {
    if (page.flat || !page.texture) return page.flat;
    const renderer = need();
    const src = page.texture.source;
    const rt = RenderTexture.create({ width: src.width, height: src.height, resolution: src.resolution });
    const shader = Shader.from({ gl: { vertex: quadVertex, fragment: flattenFragment }, resources: { uTexture: src } });
    const mesh = new Mesh({ geometry: quadGeometry(src.width, src.height), shader });
    renderer.render({ container: mesh, target: rt, clear: true, clearColor: [0, 0, 0, 0] });
    mesh.destroy({ children: true });
    shader.destroy();
    page.flat = rt;
    return rt;
  }

  /** A view of a ready page (or of its flat twin) for a frame; undefined while loading or failed. */
  function textureFor(pageId: AssetId, frame: FrameRect | undefined, variant: 'tex' | 'flat'): Texture | undefined {
    const page = pages.get(pageId);
    if (!page || page.state !== 'ready' || !page.texture) return undefined;
    const base = variant === 'flat' ? flatOf(page) : page.texture;
    if (!base) return undefined;
    if (!frame) return base;
    const key = frameKey(pageId, variant, frame);
    let t = frames.get(key);
    if (!t) {
      t = new Texture({ source: base.source, frame: new Rectangle(frame.x, frame.y, frame.w, frame.h) });
      frames.set(key, t);
    }
    return t;
  }

  // ---------- scene sync ----------
  function viewsOf(layerId: string): LayerViews | undefined {
    return layers.get(layerId);
  }

  function addLayer(id: string): void {
    if (layers.has(id)) return;
    const lv: LayerViews = { albedo: new Container(), normal: new Container(), emissive: new Container(), sortDirty: true };
    lv.albedo.sortableChildren = true;
    lv.normal.sortableChildren = true;
    lv.emissive.sortableChildren = true;
    layers.set(id, lv);
  }

  function restackLayers(next: Scene): void {
    let i = 0;
    for (const l of orderedLayers(next)) {
      const lv = layers.get(l.id);
      if (!lv) continue;
      albedoStage.addChildAt(lv.albedo, Math.min(i, albedoStage.children.length));
      normalStage.addChildAt(lv.normal, Math.min(i, normalStage.children.length));
      emissiveStage.addChildAt(lv.emissive, Math.min(i, emissiveStage.children.length));
      i++;
    }
  }

  function removeLayer(id: string): void {
    const lv = layers.get(id);
    if (!lv) return;
    lv.albedo.destroy();
    lv.normal.destroy();
    lv.emissive.destroy();
    layers.delete(id);
  }

  function releaseUses(node: SpriteNode): void {
    for (const id of [node.material.albedo, node.material.normal, node.material.emissive]) if (id !== undefined) pages.get(id)?.users.delete(node.id);
    if (node.material.emissive !== undefined) emissiveUsers--;
  }

  function syncSprite(e: Entry, prev: SpriteNode | undefined): void {
    const n = e.node;
    const m = n.material;
    if (prev) releaseUses(prev);
    for (const id of [m.albedo, m.normal, m.emissive]) if (id !== undefined) ensurePage(id).users.add(n.id);
    if (m.emissive !== undefined) emissiveUsers++;

    const lv = viewsOf(n.layer);
    if (lv && e.albedo.parent !== lv.albedo) {
      lv.albedo.addChild(e.albedo);
      lv.normal.addChild(e.normal);
      lv.emissive.addChild(e.emissive);
    }
    if (lv) lv.sortDirty = true;

    const albedo = textureFor(m.albedo, n.frame, 'tex');
    // Normal: its own map when loaded; the flat twin while it loads or if it failed (lit flat, but
    // still occluding the normals of whatever is behind it).
    const normal = (m.normal !== undefined ? textureFor(m.normal, n.frame, 'tex') : undefined) ?? (albedo && backend === 'webgl' ? textureFor(m.albedo, n.frame, 'flat') : undefined);
    const emissive = m.emissive !== undefined ? textureFor(m.emissive, n.frame, 'tex') : undefined;

    e.albedo.texture = albedo ?? Texture.EMPTY;
    e.normal.texture = normal ?? Texture.EMPTY;
    // No emissive map: the albedo shape in black, so it occludes the glow of what is behind it.
    e.emissive.texture = emissive ?? albedo ?? Texture.EMPTY;
    e.emissive.tint = emissive ? 0xffffff : 0x000000;

    const visible = n.visible ?? true;
    const ax = n.anchorX ?? 0.5;
    const ay = n.anchorY ?? 0.5;
    for (const s of [e.albedo, e.normal, e.emissive]) {
      s.anchor.set(ax, ay);
      s.position.set(n.x, n.y);
      s.scale.set(n.scaleX ?? 1, n.scaleY ?? 1);
      s.rotation = n.rotation ?? 0;
      s.alpha = n.alpha ?? 1;
    }
    e.albedo.visible = visible && albedo !== undefined;
    // Only normally blended sprites write the lighting buffers; add/multiply sprites are effects.
    e.normal.visible = e.albedo.visible && m.blend === 'normal';
    e.emissive.visible = e.albedo.visible && m.blend === 'normal';
    e.albedo.blendMode = m.blend;
    e.albedo.tint = m.tint ?? 0xffffff;
  }

  function addSprite(node: SpriteNode): void {
    const e: Entry = { node, albedo: new Sprite(), normal: new Sprite(), emissive: new Sprite() };
    entries.set(node.id, e);
    syncSprite(e, undefined);
  }

  function removeSprite(id: string): void {
    const e = entries.get(id);
    if (!e) return;
    releaseUses(e.node);
    const lv = viewsOf(e.node.layer);
    if (lv) lv.sortDirty = true;
    e.albedo.destroy();
    e.normal.destroy();
    e.emissive.destroy();
    entries.delete(id);
    dirtySprites.delete(id);
  }

  /** Brings the Pixi graph in line with `next`. Returns false when nothing at all changed. */
  function applyScene(next: Scene): boolean {
    const d = diffScenes(scene, next);
    if (isEmptyDiff(d) && dirtySprites.size === 0) return false;
    for (const id of d.sprites.removed) removeSprite(id);
    for (const id of d.layers.removed) removeLayer(id);
    for (const id of d.layers.added) addLayer(id);
    if (d.layers.added.length || d.layers.changed.length || d.layers.removed.length) {
      restackLayers(next);
      for (const id of d.layers.changed) {
        const lv = layers.get(id);
        if (lv) lv.sortDirty = true;
      }
    }
    for (const id of d.sprites.added) addSprite(next.sprites[id]);
    for (const id of d.sprites.changed) {
      const e = entries.get(id);
      if (!e) continue;
      const prev = e.node;
      e.node = next.sprites[id];
      const prevViews = prev.layer !== e.node.layer ? viewsOf(prev.layer) : undefined;
      if (prevViews) prevViews.sortDirty = true;
      syncSprite(e, prev);
      dirtySprites.delete(id);
    }
    scene = next;
    for (const id of dirtySprites) {
      const e = entries.get(id);
      if (e) syncSprite(e, e.node);
    }
    dirtySprites.clear();
    return true;
  }

  function sortLayers(): void {
    if (!scene) return;
    const byLayer = new Map<string, SpriteNode[]>();
    for (const e of entries.values()) {
      const lv = layers.get(e.node.layer);
      if (!lv?.sortDirty) continue;
      const list = byLayer.get(e.node.layer);
      if (list) list.push(e.node);
      else byLayer.set(e.node.layer, [e.node]);
    }
    for (const [id, lv] of layers) {
      if (!lv.sortDirty) continue;
      lv.sortDirty = false;
      const layer = scene.layers[id];
      if (!layer) continue;
      sortLayerSprites(scene, layer, byLayer.get(id) ?? []).forEach((s, i) => {
        const e = entries.get(s.id);
        if (!e) return;
        e.albedo.zIndex = i;
        e.normal.zIndex = i;
        e.emissive.zIndex = i;
      });
    }
  }

  // ---------- frame ----------
  function targets(): void {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    if (!albedoRT) {
      albedoRT = RenderTexture.create({ width: w, height: h, resolution });
      normalRT = RenderTexture.create({ width: w, height: h, resolution });
      emissiveRT = RenderTexture.create({ width: w, height: h, resolution });
    } else {
      albedoRT.resize(w, h, resolution);
      normalRT?.resize(w, h, resolution);
      emissiveRT?.resize(w, h, resolution);
    }
    if (!lightMesh) {
      lightUniforms = new UniformGroup({
        uLightPos: { value: new Float32Array(4 * MAX_POINT_LIGHTS), type: 'vec4<f32>', size: MAX_POINT_LIGHTS },
        uLightColor: { value: new Float32Array(4 * MAX_POINT_LIGHTS), type: 'vec4<f32>', size: MAX_POINT_LIGHTS },
        uLightCount: { value: 0, type: 'f32' },
        uAmbient: { value: new Float32Array(3), type: 'vec3<f32>' },
        uRimDir: { value: new Float32Array(3), type: 'vec3<f32>' },
        uRimColor: { value: new Float32Array(3), type: 'vec3<f32>' },
        uUseEmissive: { value: 0, type: 'f32' },
      });
      const shader = Shader.from({
        gl: { vertex: quadVertex, fragment: lightingFragment },
        resources: { uAlbedo: albedoRT.source, uNormal: normalRT!.source, uEmissive: emissiveRT!.source, lighting: lightUniforms },
      });
      lightMesh = new Mesh({ geometry: quadGeometry(w, h), shader });
      composite.addChild(lightMesh);
    } else {
      const pos = lightMesh.geometry.positions;
      pos[2] = w;
      pos[4] = w;
      pos[5] = h;
      pos[7] = h;
      lightMesh.geometry.getBuffer('aPosition').update();
    }
    if (flashSprite) {
      flashSprite.width = w;
      flashSprite.height = h;
    }
  }

  function draw(): void {
    const renderer = need();
    const s = scene;
    if (!s) return;
    const budget = LIGHTING_BUDGET[tier];
    const view = frameView(s, { width, height }, { tier, reducedMotion });

    for (const [id, lv] of layers) {
      const t = view.layers[id];
      if (!t) continue;
      for (const c of [lv.albedo, lv.normal, lv.emissive]) {
        c.position.set(t.x, t.y);
        c.scale.set(t.scale);
      }
    }
    sortLayers();

    const mode: LightingMode = view.unlit ? 'unlit' : budget.normalMaps && backend === 'webgl' ? 'normal' : 'flat-tint';
    const tintChanged = mode !== lastMode;
    lastMode = mode;

    // Cull before submission: whatever is off screen is not handed to the GPU at all.
    visibleSprites = 0;
    for (const e of entries.values()) {
      if (!e.albedo.visible) continue;
      const b = e.albedo.getBounds();
      const on = b.maxX > 0 && b.minX < width && b.maxY > 0 && b.minY < height;
      e.albedo.renderable = on;
      e.normal.renderable = on;
      e.emissive.renderable = on;
      if (!on) continue;
      visibleSprites++;
      if (mode === 'flat-tint') {
        const light = flatLightAt(view, (b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2);
        const base = rgbOf(e.node.material.tint ?? 0xffffff);
        e.albedo.tint = colorOf([base[0] * light[0], base[1] * light[1], base[2] * light[2]]);
      } else if (tintChanged) e.albedo.tint = e.node.material.tint ?? 0xffffff;
    }

    if (flashSprite) {
      flashSprite.visible = view.flash !== undefined;
      if (view.flash) {
        flashSprite.tint = colorOf(view.flash.rgb);
        flashSprite.alpha = view.flash.alpha;
      }
    }

    drawCalls = 0;
    const bg = s.background;
    if (mode !== 'normal') {
      lastLights = mode === 'flat-tint' ? view.pointLights.length : 0;
      renderer.render({ container: albedoStage, clear: true, clearColor: bg });
    } else {
      const useEmissive = budget.emissive && emissiveUsers > 0;
      renderer.render({ container: albedoStage, target: albedoRT!, clear: true, clearColor: bg });
      renderer.render({ container: normalStage, target: normalRT!, clear: true, clearColor: [0, 0, 0, 0] });
      if (useEmissive) renderer.render({ container: emissiveStage, target: emissiveRT!, clear: true, clearColor: [0, 0, 0, 0] });
      const u = lightUniforms!.uniforms as {
        uLightPos: Float32Array;
        uLightColor: Float32Array;
        uLightCount: number;
        uAmbient: Float32Array;
        uRimDir: Float32Array;
        uRimColor: Float32Array;
        uUseEmissive: number;
      };
      view.pointLights.forEach((l, i) => {
        u.uLightPos.set([l.x, l.y, l.z, l.radius], i * 4);
        u.uLightColor.set([l.rgb[0], l.rgb[1], l.rgb[2], 1], i * 4);
      });
      u.uLightCount = view.pointLights.length;
      u.uAmbient.set(view.ambient);
      if (view.rim) {
        u.uRimDir.set([view.rim.dirX, -view.rim.dirY, 1]);
        u.uRimColor.set(view.rim.rgb);
      } else u.uRimDir.set([0, 0, 0]);
      u.uUseEmissive = useEmissive ? 1 : 0;
      lightUniforms!.update();
      lastLights = view.pointLights.length;
      renderer.render({ container: composite, clear: true, clearColor: [0, 0, 0, 1] });
    }
    if (flashSprite?.visible) renderer.render({ container: overlay, clear: false });
    lastDrawCalls = backend === 'webgl' ? drawCalls : undefined;
  }

  function countDrawCalls(renderer: PixiRenderer): void {
    const gl = (renderer as unknown as { gl?: WebGL2RenderingContext }).gl;
    if (!gl) return;
    const wrap = (name: 'drawElements' | 'drawArrays' | 'drawElementsInstanced' | 'drawArraysInstanced'): void => {
      const original = gl[name] as (...args: unknown[]) => void;
      if (typeof original !== 'function') return;
      (gl as unknown as Record<string, unknown>)[name] = (...args: unknown[]): void => {
        drawCalls++;
        original.apply(gl, args);
      };
    };
    wrap('drawElements');
    wrap('drawArrays');
    wrap('drawElementsInstanced');
    wrap('drawArraysInstanced');
  }

  return {
    get backend() {
      return backend;
    },

    async init(canvas: RenderCanvas, o: RendererInitOptions): Promise<void> {
      opts = o;
      width = o.width;
      height = o.height;
      resolution = o.resolution ?? 1;
      tier = o.tier ?? 'full';
      reducedMotion = o.reducedMotion ?? false;
      const preference: ('webgl' | 'webgpu')[] = o.backend === 'webgpu' ? ['webgpu', 'webgl'] : ['webgl'];
      r = await autoDetectRenderer({
        canvas: canvas as HTMLCanvasElement,
        width,
        height,
        resolution,
        antialias: o.antialias ?? false,
        preference,
        preserveDrawingBuffer: o.preserveDrawingBuffer ?? false,
        backgroundAlpha: 1,
      });
      backend = r.name === 'webgpu' ? 'webgpu' : 'webgl';
      if (backend === 'webgl') countDrawCalls(r);
      flashSprite = new Sprite(Texture.WHITE);
      flashSprite.visible = false;
      overlay.addChild(flashSprite);
      targets();
      needsRender = true;
    },

    async preload(ids: readonly AssetId[]): Promise<void> {
      await Promise.all(ids.map((id) => ensurePage(id).promise));
    },

    submit(input: Scene | readonly SceneCommand[]): SubmitResult {
      need();
      const next = Array.isArray(input) ? applyCommands(scene ?? createScene(), input as readonly SceneCommand[]).scene : (input as Scene);
      const changed = applyScene(next);
      if (!changed && !needsRender) {
        framesSkipped++;
        return { drawn: false };
      }
      needsRender = false;
      draw();
      framesDrawn++;
      return { drawn: true };
    },

    resize(w: number, h: number, res?: number): void {
      width = w;
      height = h;
      if (res !== undefined) resolution = res;
      need().resize(w, h, resolution);
      targets();
      needsRender = true;
    },

    setTier(t: FidelityTier): void {
      if (t === tier) return;
      tier = t;
      needsRender = true;
    },

    setReducedMotion(v: boolean): void {
      if (v === reducedMotion) return;
      reducedMotion = v;
      needsRender = true;
    },

    stats(): RenderStats {
      let textures = 0;
      for (const p of pages.values()) {
        if (p.state === 'ready') textures++;
        if (p.flat) textures++;
      }
      return {
        backend: backend ?? 'webgl',
        tier,
        lighting: lastMode ?? 'unlit',
        sprites: entries.size,
        visibleSprites,
        textures,
        lights: lastLights,
        ...(lastDrawCalls !== undefined ? { drawCalls: lastDrawCalls } : {}),
        framesDrawn,
        framesSkipped,
        assetErrors: [...assetErrors],
      };
    },

    destroy(): void {
      for (const id of [...entries.keys()]) removeSprite(id);
      for (const id of [...layers.keys()]) removeLayer(id);
      for (const t of frames.values()) t.destroy(false);
      frames.clear();
      for (const [id, p] of pages) {
        p.flat?.destroy(true);
        if (p.fromAssets && opts) void Assets.unload(opts.assets.url(id));
        else p.texture?.destroy(true);
      }
      pages.clear();
      lightMesh?.destroy();
      albedoRT?.destroy(true);
      normalRT?.destroy(true);
      emissiveRT?.destroy(true);
      flashSprite?.destroy();
      r?.destroy();
      r = undefined;
      scene = undefined;
    },
  };
}
