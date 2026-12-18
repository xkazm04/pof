/**
 * Browser side of the engine-pixi harness (served by vite, driven by Playwright).
 * Builds the fixed sample scene from procedurally generated textures (no files, no network),
 * renders it through the public Renderer seam only, and exposes `window.__harness`.
 */
import type { FidelityTier } from '@pof-std/contracts';
import { createPixiRenderer } from '@pof-std/engine-pixi';
import { applyCommands, createScene, type AssetSource, type RenderStats, type Scene, type SceneCommand } from '@pof-std/engine-render';

export const VIEW = { width: 320, height: 200 } as const;
const ORB = 64;

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
}

/** Background page: a cool vertical gradient with faint stripes (no normal map: lit flat). */
function bgPage(): HTMLCanvasElement {
  const [c, g] = canvas(VIEW.width, VIEW.height);
  const grad = g.createLinearGradient(0, 0, 0, VIEW.height);
  grad.addColorStop(0, '#5a6478');
  grad.addColorStop(1, '#8a8478');
  g.fillStyle = grad;
  g.fillRect(0, 0, VIEW.width, VIEW.height);
  g.fillStyle = 'rgba(0,0,0,0.08)';
  for (let x = 0; x < VIEW.width; x += 16) g.fillRect(x, 0, 8, VIEW.height);
  return c;
}

/** Disc albedo, hard-edged so premultiplication cannot drift the edge. */
function orbAlbedo(): HTMLCanvasElement {
  const [c, g] = canvas(ORB, ORB);
  const img = g.createImageData(ORB, ORB);
  const r = ORB / 2 - 1;
  for (let y = 0; y < ORB; y++)
    for (let x = 0; x < ORB; x++) {
      const dx = x + 0.5 - ORB / 2;
      const dy = y + 0.5 - ORB / 2;
      const i = (y * ORB + x) * 4;
      if (dx * dx + dy * dy > r * r) continue;
      img.data[i] = 210;
      img.data[i + 1] = 196;
      img.data[i + 2] = 172;
      img.data[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  return c;
}

/** Sphere normal map for the disc: tangent space, OpenGL convention (+Y up). */
function orbNormal(): HTMLCanvasElement {
  const [c, g] = canvas(ORB, ORB);
  const img = g.createImageData(ORB, ORB);
  const r = ORB / 2 - 1;
  for (let y = 0; y < ORB; y++)
    for (let x = 0; x < ORB; x++) {
      const nx = (x + 0.5 - ORB / 2) / r;
      const ny = -(y + 0.5 - ORB / 2) / r;
      const d2 = nx * nx + ny * ny;
      const i = (y * ORB + x) * 4;
      if (d2 > 1) continue;
      const nz = Math.sqrt(1 - d2);
      img.data[i] = Math.round((nx * 0.5 + 0.5) * 255);
      img.data[i + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      img.data[i + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      img.data[i + 3] = 255;
    }
  g.putImageData(img, 0, 0);
  return c;
}

/** Emissive page for the orb: a bright core, black elsewhere. */
function orbEmissive(): HTMLCanvasElement {
  const [c, g] = canvas(ORB, ORB);
  g.fillStyle = '#000';
  g.fillRect(0, 0, ORB, ORB);
  g.fillStyle = '#ff3010';
  g.beginPath();
  g.arc(ORB / 2, ORB / 2, 8, 0, Math.PI * 2);
  g.fill();
  return c;
}

const PAGES: Record<string, () => HTMLCanvasElement> = { bg: bgPage, orb: orbAlbedo, 'orb.n': orbNormal, 'orb.e': orbEmissive };
const assets: AssetSource = {
  url: (id) => `/never/${id}.png`,
  load: async (id) => {
    const make = PAGES[id];
    if (!make) throw new Error(`unknown asset ${id}`);
    return make();
  },
};

/** The fixed golden scene: a parallax background, 3 normal-mapped orbs, 2 point lights, ambient, rim. */
export function sampleScene(): Scene {
  const cmds: SceneCommand[] = [
    { op: 'add', node: { kind: 'layer', id: 'bg', parallax: 0.5, sort: 'none', order: 0 } },
    { op: 'add', node: { kind: 'layer', id: 'actors', parallax: 1, sort: 'depth', order: 1 } },
    { op: 'add', node: { kind: 'sprite', id: 'backdrop', layer: 'bg', material: { albedo: 'bg', blend: 'normal' }, x: 80, y: 50, z: 0 } },
    { op: 'add', node: { kind: 'sprite', id: 'orbA', layer: 'actors', material: { albedo: 'orb', normal: 'orb.n', blend: 'normal' }, x: 90, y: 120, z: 1 } },
    { op: 'add', node: { kind: 'sprite', id: 'orbB', layer: 'actors', material: { albedo: 'orb', normal: 'orb.n', blend: 'normal' }, x: 235, y: 120, z: 2 } },
    {
      op: 'add',
      node: { kind: 'sprite', id: 'orbC', layer: 'actors', material: { albedo: 'orb', normal: 'orb.n', blend: 'normal', tint: 0xa8d0ff }, x: 165, y: 60, z: 3, scaleX: 0.75, scaleY: 0.75 },
    },
    { op: 'add', node: { kind: 'light', id: 'warm', type: 'point', x: 30, y: 120, z: 40, color: 0xffb060, intensity: 1.8, radius: 230 } },
    { op: 'add', node: { kind: 'light', id: 'cool', type: 'point', x: 290, y: 30, z: 60, color: 0x80b0ff, intensity: 1.1, radius: 200 } },
    { op: 'add', node: { kind: 'light', id: 'amb', type: 'ambient', color: 0x383848, intensity: 1 } },
    { op: 'add', node: { kind: 'light', id: 'rim', type: 'rim', dirX: -1, dirY: 0.3, color: 0x6080ff, intensity: 0.5 } },
  ];
  const { scene, issues } = applyCommands(createScene({ camera: { x: 160, y: 100 }, background: 0x101018 }), cmds);
  if (issues.length) throw new Error(JSON.stringify(issues));
  return scene;
}

/** A perf scene: `count` normal-mapped orbs in a grid, 8 lights. */
function perfScene(count: number): Scene {
  let scene = sampleScene();
  const cmds: SceneCommand[] = [];
  for (let i = 0; i < count; i++) {
    cmds.push({
      op: 'add',
      node: { kind: 'sprite', id: `p${i}`, layer: 'actors', material: { albedo: 'orb', normal: 'orb.n', blend: 'normal' }, x: 10 + (i % 20) * 15, y: 10 + Math.floor(i / 20) * 18, z: i % 7, scaleX: 0.4, scaleY: 0.4 },
    });
  }
  for (let i = 0; i < 6; i++) cmds.push({ op: 'add', node: { kind: 'light', id: `pl${i}`, type: 'point', x: 30 + i * 50, y: 100, z: 40, color: 0xffffff, intensity: 0.6, radius: 150 } });
  scene = applyCommands(scene, cmds).scene;
  return scene;
}

const el = document.getElementById('view') as HTMLCanvasElement;
const renderer = createPixiRenderer();

function capture(): { data: number[]; png: string } {
  const [c, g] = canvas(VIEW.width, VIEW.height);
  g.drawImage(el, 0, 0);
  return { data: Array.from(g.getImageData(0, 0, VIEW.width, VIEW.height).data), png: c.toDataURL('image/png') };
}

function luminanceAt(data: number[], x: number, y: number, r = 2): number {
  let sum = 0;
  let n = 0;
  for (let yy = y - r; yy <= y + r; yy++)
    for (let xx = x - r; xx <= x + r; xx++) {
      const i = (yy * VIEW.width + xx) * 4;
      sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      n++;
    }
  return sum / n;
}

/** Sample points: each orb's left and right flank (12 px in from its 31 px rim). */
const PROBES = {
  orbA_left: [90 - 19, 120],
  orbA_right: [90 + 19, 120],
  orbB_left: [235 - 19, 120],
  orbB_right: [235 + 19, 120],
} as const;

async function renderAt(tier: FidelityTier): Promise<{ png: string; probes: Record<string, number>; stats: RenderStats }> {
  renderer.setTier(tier);
  renderer.submit(sampleScene());
  const { data, png } = capture();
  const probes: Record<string, number> = {};
  for (const [k, [x, y]] of Object.entries(PROBES)) probes[k] = luminanceAt(data, x, y);
  return { png, probes, stats: renderer.stats() };
}

async function loadPixels(url: string): Promise<number[]> {
  const img = new Image();
  img.src = url;
  await img.decode();
  const [, g] = canvas(img.width, img.height);
  g.drawImage(img, 0, 0);
  return Array.from(g.getImageData(0, 0, img.width, img.height).data);
}

/** Per-pixel compare: a pixel mismatches when any channel differs by more than `channelTolerance`. */
async function compare(goldenUrl: string, channelTolerance: number): Promise<{ total: number; mismatched: number; maxDiff: number; meanDiff: number }> {
  const golden = await loadPixels(goldenUrl);
  const { data } = capture();
  let mismatched = 0;
  let maxDiff = 0;
  let sum = 0;
  const total = VIEW.width * VIEW.height;
  if (golden.length !== data.length) return { total, mismatched: total, maxDiff: 255, meanDiff: 255 };
  for (let p = 0; p < total; p++) {
    let worst = 0;
    for (let c = 0; c < 3; c++) worst = Math.max(worst, Math.abs(golden[p * 4 + c] - data[p * 4 + c]));
    maxDiff = Math.max(maxDiff, worst);
    sum += worst;
    if (worst > channelTolerance) mismatched++;
  }
  return { total, mismatched, maxDiff, meanDiff: sum / total };
}

/** Measures `frames` frames of `count` lit sprites moving every frame (rAF paced). */
async function perf(count: number, frames: number): Promise<{ fps: number; p50FrameMs: number; p95FrameMs: number; submitMsMean: number; stats: RenderStats }> {
  renderer.setTier('full');
  let scene = perfScene(count);
  renderer.submit(scene);
  const intervals: number[] = [];
  let submitTotal = 0;
  let last = performance.now();
  for (let f = 0; f < frames; f++) {
    await new Promise<number>((res) => requestAnimationFrame(res));
    const now = performance.now();
    intervals.push(now - last);
    last = now;
    const cmds: SceneCommand[] = [];
    for (let i = 0; i < count; i += 1) cmds.push({ op: 'set', kind: 'sprite', id: `p${i}`, patch: { y: 10 + Math.floor(i / 20) * 18 + Math.sin((f + i) * 0.2) * 3 } });
    cmds.push({ op: 'set', kind: 'light', id: 'pl0', patch: { x: 30 + (f % 260) } });
    cmds.push({ op: 'advance', dtMs: 16 });
    scene = applyCommands(scene, cmds).scene;
    const t0 = performance.now();
    renderer.submit(scene);
    submitTotal += performance.now() - t0;
  }
  const sorted = intervals.slice(10).sort((a, b) => a - b);
  const q = (p: number): number => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))];
  const mean = sorted.reduce((a, b) => a + b, 0) / sorted.length;
  return { fps: 1000 / mean, p50FrameMs: q(0.5), p95FrameMs: q(0.95), submitMsMean: submitTotal / frames, stats: renderer.stats() };
}

function glInfo(): string {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return 'no webgl2';
  const ext = gl.getExtension('WEBGL_debug_renderer_info');
  return ext ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER));
}

/** Command-list submits: cull an orb off screen, then give orbB an emissive core. */
async function commandsCheck(): Promise<{ visibleAfterMove: number; lightingBefore: string; coreBefore: number; coreAfter: number; lightsReduced: number }> {
  renderer.setTier('full');
  renderer.submit(sampleScene());
  const before = capture().data;
  const coreBefore = luminanceAt(before, 235, 120);
  renderer.submit([{ op: 'set', kind: 'sprite', id: 'orbA', patch: { x: 2000 } }]);
  const visibleAfterMove = renderer.stats().visibleSprites;
  await renderer.preload(['orb.e']);
  renderer.submit([{ op: 'set', kind: 'sprite', id: 'orbB', patch: { material: { albedo: 'orb', normal: 'orb.n', emissive: 'orb.e', blend: 'normal' } } }]);
  const coreAfter = luminanceAt(capture().data, 235, 120);
  // 6 extra lights on screen; the reduced tier submits at most 4.
  renderer.setTier('reduced');
  const extra: SceneCommand[] = Array.from({ length: 6 }, (_, i) => ({
    op: 'add',
    node: { kind: 'light', id: `x${i}`, type: 'point', x: 40 + i * 40, y: 100, z: 40, color: 0xffffff, intensity: 0.3, radius: 120 },
  }));
  renderer.submit(extra);
  const lightsReduced = renderer.stats().lights;
  return { visibleAfterMove, lightingBefore: renderer.stats().lighting, coreBefore, coreAfter, lightsReduced };
}

declare global {
  interface Window {
    __harness?: {
      ready: boolean;
      gl: string;
      renderAt: typeof renderAt;
      compare: typeof compare;
      perf: typeof perf;
      commandsCheck: typeof commandsCheck;
      skipCheck: () => { first: boolean; second: boolean };
    };
  }
}

await renderer.init(el, { ...VIEW, assets, preserveDrawingBuffer: true, tier: 'full' });
await renderer.preload(['bg', 'orb', 'orb.n']);
window.__harness = {
  ready: true,
  gl: glInfo(),
  renderAt,
  compare,
  perf,
  commandsCheck,
  skipCheck: () => {
    const s = sampleScene();
    const first = renderer.submit(s).drawn;
    const second = renderer.submit(s).drawn;
    return { first, second };
  },
};
