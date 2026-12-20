/**
 * Test helper: an executor that follows the resource, world, busy, loss and viewport rules for real (the shared
 * ledger, render world and `planDraw`) but draws nothing. Its captures are hand-built: the background everywhere,
 * and at each sample pixel of the frame's number the colour and entity id a table says. That lets the harness's
 * boundary-2 steps be run end to end in Node before any executor draws at boundary 2 (Task 5 onwards): drawing
 * LODs, culling, textures and debug roles for real would mean a texture sampler, far more than a test fake should
 * hold. Knobs break one rule each, so a test can show that the step checking it fails and no other. The boundary-3
 * steps run on it the same way: it applies `frameViolation`, reports a shadow pass for a frame with a shadow block, and
 * its captures of the lit views are the scene's own expected samples.
 */
import {
  BUSY_DETAIL, createRenderWorld, createResourceLedger, frameViolation, layoutHasTangents, materialReady, needsTangent, notInitialised, planDraw,
} from '@pof-std/engine-render3d';
import type {
  Capture, ConformanceSample, ConformanceScene, Executor, ExecutorInfo, ExecutorInit, ExecutorStats, FrameRequest, RenderWorld, ResourceBatch, ResourceLedger,
  ResourceResult, TextureTarget,
} from '@pof-std/engine-render3d';

export interface ScriptKnobs {
  features?: string[];
  /** The executor it reports itself as (default the cpu reference). */
  executor?: ExecutorInfo['executor'];
  /** Answer an overlapping applyResources as if it were alone (breaks `busy`). */
  neverBusy?: boolean;
  /** Check every release before any command rule (breaks `refusal-order`). */
  releasesFirst?: boolean;
  /** The texture targets it reports (default rgba8 alone). */
  textureTargets?: TextureTarget[];
  /** Leave its target list out of the ledger's check, so a texture it does not list is accepted (breaks `refusal-order`). */
  ignoreTargets?: boolean;
  /** Skip the levelBytes rule (breaks `failed-replace`). */
  acceptShortLevels?: boolean;
  /** Clamp a bad viewport to the canvas size instead of refusing it (breaks `viewport-limit`). */
  clampViewport?: boolean;
  /** Keep accepting resources after a loss (breaks `forced-loss`). */
  applyAfterLoss?: boolean;
  /** Leave the canvas backing store as it is in render (breaks `viewport-differs` on an executor with a canvas). */
  keepCanvasSize?: boolean;
  /** Draw a frame whatever look it names (breaks `unknown-look` and `wrong-look-hash`). */
  drawsAnyLook?: boolean;
  /** Report no shadow pass (breaks `shadow` and `shadow-part`). */
  noShadowPass?: boolean;
}

/** Every sample pixel by frame number: the eleven steps' mid-tone and wide-id pixels, every boundary-2 view and every boundary-3 view. */
export function samplesByFrame(s: ConformanceScene): Map<number, ConformanceSample[]> {
  const m = new Map<number, ConformanceSample[]>();
  m.set(s.frame.frame, [
    { name: 'mid-tone', x: s.midTone.x, y: s.midTone.y, entityId: 7, color: [s.midTone.color[0], s.midTone.color[1], s.midTone.color[2]] },
    { name: 'wide-id', x: s.wideId.x, y: s.wideId.y, entityId: s.wideId.entityId, color: [10, 200, 30] },
  ]);
  const views = [
    s.lodsAndParts.view, s.cull.view, s.textured.view, ...s.roles.views, s.replaceTexture.before, s.replaceTexture.after, s.sharedTextureWraps.view, s.failedReplace.before,
    s.failedReplace.after, s.viewportDiffers.view, s.viewportLimit.view, s.forcedLoss.view,
  ];
  const b = s.boundary3;
  for (const lit of [
    b.diffuse, b.specular, b.environment, b.ambient, b.emissive, b.fog, b.displayCurve, b.stylisedBands, b.stylisedShade, b.stylisedSuppression, b.sunVisibility,
    b.rowTint, b.debugOutputs, b.shadow, b.shadowPart, b.water, b.maskedCoverage,
  ]) views.push(...lit.views);
  views.push(b.setAttributes.before, b.setAttributes.after, b.unknownLook.valid, b.wrongLookHash.valid);
  for (const v of views) m.set(v.frame.frame, v.samples.map((p) => ({ ...p })));
  return m;
}

interface State {
  world: RenderWorld;
  ledger: ResourceLedger;
  meshes: Map<number, { lods: number; parts: number; tangents: boolean }>;
  materials: Map<number, { textures: readonly number[]; needsTangent: boolean }>;
  textures: Set<number>;
  init: ExecutorInit;
  applying: boolean;
  lost: boolean;
  last: Pick<ExecutorStats, 'drawCalls' | 'instances' | 'skippedInstances' | 'ignoredHandles'>;
  /** Casters of the last frame's shadow plan; undefined when the frame had no shadow block. */
  casters?: number;
  lastRenderError?: { frame: number; message: string };
}

const MAX = 64;

export function createScriptedExecutor(table: Map<number, ConformanceSample[]>, k: ScriptKnobs = {}): Executor {
  const targets: readonly TextureTarget[] = k.textureTargets ?? ['rgba8'];
  let s: State | undefined;
  const live = (): State => {
    if (!s) throw notInitialised();
    return s;
  };
  /** The shared frame rules, less what a knob switches off. */
  const badFrame = (f: FrameRequest): string | undefined => {
    const why = frameViolation(f, { maxTextureSize: MAX });
    if (why === undefined) return undefined;
    if (k.clampViewport && why.startsWith('viewport')) return undefined;
    if (k.drawsAnyLook && why.startsWith('look ')) return undefined;
    return why;
  };
  const plan = (st: State, f: FrameRequest): void => {
    const p = planDraw(st.world.view(), f, (id) => {
      const m = st.meshes.get(id);
      return m && { mesh: id, ...m };
    }, (id) => {
      const t = st.materials.get(id);
      return t && { material: id, ready: materialReady(t.textures, st.textures), needsTangent: t.needsTangent };
    });
    st.last = { drawCalls: p.groups.length, instances: p.instances, skippedInstances: p.skipped, ignoredHandles: p.ignored };
    if (p.shadow && !k.noShadowPass) st.casters = p.shadow.instances;
    else delete st.casters;
  };

  return {
    async init(o) {
      if (s) return { ok: false, reason: 'init-failed', detail: 'already initialised' };
      s = {
        world: createRenderWorld(64), ledger: createResourceLedger(), meshes: new Map(), materials: new Map(), textures: new Set(), init: o,
        applying: false, lost: false, last: { drawCalls: 0, instances: 0, skippedInstances: 0, ignoredHandles: 0 },
      };
      return { ok: true, info: { executor: k.executor ?? 'cpu', api: o.api, adapter: 'scripted', features: [...(k.features ?? [])], textureTargets: [...targets], maxTextureSize: MAX, maxAnisotropy: 1, capabilities: { skinning: false } } };
    },

    async applyResources(b: ResourceBatch): Promise<ResourceResult> {
      const st = live();
      if (st.applying && !k.neverBusy) return { ok: false, reason: 'busy', detail: BUSY_DETAIL };
      st.applying = true;
      try {
        await Promise.resolve();
        if (st.lost && !k.applyAfterLoss) return { ok: false, reason: 'failed', detail: 'the scripted executor is lost' };
        if (k.releasesFirst) {
          const gone = b.commands.find((c) => c.op === 'release' && !(c.kind === 'mesh' ? st.meshes.has(c.id) : c.kind === 'material' ? st.materials.has(c.id) : st.textures.has(c.id)));
          if (gone) return { ok: false, reason: 'unknown-id', detail: 'a release first' };
        }
        const commands = k.acceptShortLevels
          ? b.commands.map((c) => (c.op === 'createTexture' ? { ...c, levels: c.levels.map((_, l) => new Uint8Array(4 * Math.max(1, c.width >> l) * Math.max(1, c.height >> l))) } : c))
          : b.commands;
        const r = st.ledger.check({ ...b, commands }, { mesh: st.meshes.keys(), material: st.materials.keys(), texture: st.textures }, k.ignoreTargets ? { maxTextureSize: MAX } : { maxTextureSize: MAX, textureTargets: targets });
        if (!r.ok) return r;
        for (const c of b.commands) {
          if (c.op === 'createMesh') st.meshes.set(c.id, { lods: c.lods.length, parts: c.lods[0].parts.length / 2, tangents: layoutHasTangents(c.layout) });
          else if (c.op === 'createMaterial') st.materials.set(c.id, { textures: [...c.textures], needsTangent: needsTangent(c) });
          else if (c.op === 'createTexture') st.textures.add(c.id);
          else if (c.kind === 'mesh') st.meshes.delete(c.id);
          else if (c.kind === 'material') st.materials.delete(c.id);
          else st.textures.delete(c.id);
        }
        st.ledger.commit(b);
        return { ok: true, seq: st.ledger.seq() };
      } finally {
        st.applying = false;
      }
    },

    applyWorld: (b) => live().world.apply(b),

    render(f) {
      const st = live();
      const why = st.lost ? 'the scripted executor is lost' : badFrame(f);
      if (why !== undefined) {
        st.lastRenderError = { frame: f.frame, message: why };
        return { drawn: false };
      }
      const c = st.init.canvas;
      if (c && !k.keepCanvasSize) {
        c.width = f.viewport.width;
        c.height = f.viewport.height;
      }
      plan(st, f);
      delete st.lastRenderError;
      return { drawn: true };
    },

    async capture(f): Promise<Capture> {
      const st = live();
      if (st.lost) throw new Error('capture failed: the scripted executor is lost');
      const why = badFrame(f);
      if (why !== undefined) throw new Error(`capture failed: ${why}`);
      plan(st, f);
      const width = f.viewport.width > 0 && f.viewport.width <= MAX ? f.viewport.width : CANVAS;
      const height = f.viewport.height > 0 && f.viewport.height <= MAX ? f.viewport.height : CANVAS;
      const color = new Uint8Array(width * height * 4);
      for (let p = 3; p < color.length; p += 4) color[p] = 255;
      const entityIds = new Uint32Array(width * height);
      const depth = new Float32Array(width * height).fill(1);
      for (const p of table.get(f.frame) ?? []) {
        const i = p.y * width + p.x;
        color.set(p.color, i * 4);
        entityIds[i] = p.entityId;
        depth[i] = p.depth ?? 0.4;
      }
      return { width, height, color, entityIds, depth };
    },

    stats(): ExecutorStats {
      const st = live();
      return {
        ...st.last, triangles: 0,
        passes: { colour: { drawCalls: st.last.drawCalls, triangles: 0, instances: st.last.instances }, ...(st.casters === undefined ? {} : { shadow: { drawCalls: 1, triangles: 0, instances: st.casters } }) },
        resourceBytes: {}, appliedRevision: st.world.revision(), appliedResourceSeq: st.ledger.seq(),
        ...(st.lastRenderError === undefined ? {} : { lastRenderError: { ...st.lastRenderError } }),
      };
    },

    isLost: () => live().lost,
    forceLoss() {
      live().lost = true;
    },
    destroy() {
      s = undefined;
    },
  };
}

const CANVAS = 64;
