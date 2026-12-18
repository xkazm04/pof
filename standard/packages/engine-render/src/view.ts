/**
 * Per-frame view math, pure and renderer-independent, so every adapter draws the same picture:
 * layer transforms (camera + parallax + shake), the lights an adapter should submit for a tier
 * (culled to the viewport, capped by the tier's budget), the flash overlay, and the flat-lit colour
 * the floor tier tints sprites with. All outputs are in screen (CSS) pixels.
 */
import type { FidelityTier } from '@pof-std/contracts';
import type { Scene } from './scene.ts';

/** What each tier may spend on lighting. Lives with the effect; adapters read it per frame. */
export interface LightingBudget {
  maxPointLights: number;
  /** Per-pixel normal-map lighting; false = one flat-lit tint per sprite. */
  normalMaps: boolean;
  rim: boolean;
  emissive: boolean;
}
export const MAX_POINT_LIGHTS = 8;
export const LIGHTING_BUDGET: Readonly<Record<FidelityTier, Readonly<LightingBudget>>> = {
  full: { maxPointLights: MAX_POINT_LIGHTS, normalMaps: true, rim: true, emissive: true },
  reduced: { maxPointLights: 4, normalMaps: true, rim: true, emissive: true },
  floor: { maxPointLights: 2, normalMaps: false, rim: false, emissive: false },
};

export type Rgb = readonly [number, number, number];

export function rgbOf(color: number): Rgb {
  return [((color >> 16) & 0xff) / 255, ((color >> 8) & 0xff) / 255, (color & 0xff) / 255];
}
export function colorOf(rgb: Rgb): number {
  const c = (v: number): number => Math.max(0, Math.min(255, Math.round(v * 255)));
  return (c(rgb[0]) << 16) | (c(rgb[1]) << 8) | c(rgb[2]);
}

export interface Viewport {
  width: number;
  height: number;
}

export interface LayerTransform {
  x: number;
  y: number;
  scale: number;
}

export interface ScreenPointLight {
  id: string;
  x: number;
  y: number;
  /** Height, screen px. */
  z: number;
  radius: number;
  /** colour * intensity. */
  rgb: Rgb;
}

export interface FrameView {
  layers: Record<string, LayerTransform>;
  shakeX: number;
  shakeY: number;
  pointLights: ScreenPointLight[];
  ambient: Rgb;
  /** Unit direction the rim light travels (screen, y down) and its colour * intensity. */
  rim?: { dirX: number; dirY: number; rgb: Rgb };
  flash?: { rgb: Rgb; alpha: number };
  /** True when the scene has no light node at all: draw albedo unlit (ambient = 1). */
  unlit: boolean;
}

export interface FrameViewOptions {
  tier: FidelityTier;
  reducedMotion?: boolean;
}

/** Deterministic shake noise in [-1, 1] from scene time (no Math.random: frames are reproducible). */
function shakeNoise(t: number, phase: number): number {
  return Math.sin(t * 0.091 + phase) * Math.cos(t * 0.037 + phase * 2.3);
}

export function frameView(scene: Scene, viewport: Viewport, opts: FrameViewOptions): FrameView {
  const { camera, timeMs } = scene;
  const budget = LIGHTING_BUDGET[opts.tier];
  let shakeAmp = camera.shake;
  let flash: FrameView['flash'];
  for (const e of scene.effects) {
    const left = 1 - Math.min(1, Math.max(0, (timeMs - e.startMs) / e.durationMs));
    if (e.kind === 'shake') shakeAmp += e.intensity * left;
    else {
      const alpha = Math.min(1, e.intensity * left);
      if (alpha > 0 && (!flash || alpha > flash.alpha)) flash = { rgb: rgbOf(e.color ?? 0xffffff), alpha };
    }
  }
  if (opts.reducedMotion) shakeAmp = 0;
  const shakeX = shakeAmp === 0 ? 0 : shakeAmp * shakeNoise(timeMs, 0.4);
  const shakeY = shakeAmp === 0 ? 0 : shakeAmp * shakeNoise(timeMs, 1.7);

  const cx = viewport.width / 2;
  const cy = viewport.height / 2;
  const z = camera.zoom;
  const layers: Record<string, LayerTransform> = {};
  for (const l of Object.values(scene.layers)) {
    layers[l.id] = { x: cx - camera.x * l.parallax * z + shakeX, y: cy - camera.y * l.parallax * z + shakeY, scale: z };
  }

  const all = Object.values(scene.lights);
  const seq = (id: string): number => scene.seq[id] ?? 0;
  let ambient: [number, number, number] = [0, 0, 0];
  let rim: FrameView['rim'];
  let rimSeq = Number.POSITIVE_INFINITY;
  const candidates: (ScreenPointLight & { strength: number; seq: number })[] = [];
  for (const l of all) {
    if (l.type === 'ambient') {
      const c = rgbOf(l.color);
      ambient = [ambient[0] + c[0] * l.intensity, ambient[1] + c[1] * l.intensity, ambient[2] + c[2] * l.intensity];
    } else if (l.type === 'rim') {
      if (!budget.rim || seq(l.id) >= rimSeq) continue;
      const len = Math.hypot(l.dirX, l.dirY) || 1;
      const c = rgbOf(l.color);
      rim = { dirX: l.dirX / len, dirY: l.dirY / len, rgb: [c[0] * l.intensity, c[1] * l.intensity, c[2] * l.intensity] };
      rimSeq = seq(l.id);
    } else {
      const sx = cx + (l.x - camera.x) * z + shakeX;
      const sy = cy + (l.y - camera.y) * z + shakeY;
      const r = l.radius * z;
      // Cull: the light's circle of influence must touch the viewport.
      const nx = Math.max(0, Math.min(viewport.width, sx));
      const ny = Math.max(0, Math.min(viewport.height, sy));
      if (Math.hypot(sx - nx, sy - ny) >= r || l.intensity <= 0) continue;
      const c = rgbOf(l.color);
      candidates.push({
        id: l.id,
        x: sx,
        y: sy,
        z: l.z * z,
        radius: r,
        rgb: [c[0] * l.intensity, c[1] * l.intensity, c[2] * l.intensity],
        strength: l.intensity * r,
        seq: seq(l.id),
      });
    }
  }
  candidates.sort((a, b) => b.strength - a.strength || a.seq - b.seq);
  const pointLights = candidates.slice(0, budget.maxPointLights).map(({ strength: _s, seq: _q, ...p }) => p);
  const unlit = all.length === 0;
  if (unlit) ambient = [1, 1, 1];
  return { layers, shakeX, shakeY, pointLights, ambient, unlit, ...(rim ? { rim } : {}), ...(flash ? { flash } : {}) };
}

/** Light falloff shared with every adapter's shader: smooth, reaching zero at the radius. */
export function attenuation(dist: number, radius: number): number {
  const k = Math.max(0, 1 - dist / radius);
  return k * k;
}

/** Lambert term for a point light with a surface normal (screen y down, normal +Y up). */
export function lambert(nx: number, ny: number, nz: number, dx: number, dyDown: number, height: number): number {
  const lx = dx;
  const ly = -dyDown;
  const len = Math.hypot(lx, ly, height) || 1;
  return Math.max(0, (nx * lx + ny * ly + nz * height) / len);
}

/** The flat-lit colour at a screen point (normal facing the viewer): the floor tier's sprite tint. */
export function flatLightAt(view: FrameView, x: number, y: number): Rgb {
  let r = view.ambient[0];
  let g = view.ambient[1];
  let b = view.ambient[2];
  for (const l of view.pointLights) {
    const dx = l.x - x;
    const dy = l.y - y;
    const k = lambert(0, 0, 1, dx, dy, l.z) * attenuation(Math.hypot(dx, dy), l.radius);
    r += l.rgb[0] * k;
    g += l.rgb[1] * k;
    b += l.rgb[2] * k;
  }
  return [r, g, b];
}
