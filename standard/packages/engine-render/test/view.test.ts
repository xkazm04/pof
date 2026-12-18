import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { applyCommands, createScene, flatLightAt, frameView, LIGHTING_BUDGET, type SceneCommand } from '../src/index.ts';

const point = (id: string, x: number, y: number, intensity = 1, radius = 200): SceneCommand => ({
  op: 'add',
  node: { kind: 'light', id, type: 'point', x, y, z: 60, color: 0xffffff, intensity, radius },
});

const scene = (cmds: SceneCommand[]) =>
  applyCommands(createScene({ camera: { x: 160, y: 100 } }), [
    { op: 'add', node: { kind: 'layer', id: 'bg', parallax: 0.5, sort: 'none', order: 0 } },
    { op: 'add', node: { kind: 'layer', id: 'actors', parallax: 1, sort: 'depth', order: 1 } },
    ...cmds,
  ]).scene;

const VIEW = { width: 320, height: 200 };

describe('frameView', () => {
  it('applies camera and parallax to layers', () => {
    const v = frameView(scene([]), VIEW, { tier: 'full' });
    expect(v.layers.actors).toEqual({ x: 0, y: 0, scale: 1 });
    expect(v.layers.bg).toEqual({ x: 80, y: 50, scale: 1 });
    expect(v.unlit).toBe(true);
    expect(v.ambient).toEqual([1, 1, 1]);
  });

  it('caps point lights by the tier budget, strongest first, and culls lights off screen', () => {
    const lights = Array.from({ length: 10 }, (_, i) => point(`l${i}`, 20 + i * 30, 100, 1 + i * 0.1));
    const s = scene([...lights, point('far', 5000, 100, 9)]);
    const full = frameView(s, VIEW, { tier: 'full' });
    expect(full.pointLights).toHaveLength(LIGHTING_BUDGET.full.maxPointLights);
    expect(full.pointLights[0].id).toBe('l9');
    expect(full.pointLights.some((l) => l.id === 'far')).toBe(false);
    expect(frameView(s, VIEW, { tier: 'reduced' }).pointLights).toHaveLength(4);
    expect(frameView(s, VIEW, { tier: 'floor' }).pointLights).toHaveLength(2);
  });

  it('rim only where the budget allows it', () => {
    const s = scene([{ op: 'add', node: { kind: 'light', id: 'rim', type: 'rim', dirX: 3, dirY: 4, color: 0x0000ff, intensity: 2 } }]);
    expect(frameView(s, VIEW, { tier: 'full' }).rim).toEqual({ dirX: 0.6, dirY: 0.8, rgb: [0, 0, 2] });
    expect(frameView(s, VIEW, { tier: 'floor' }).rim).toBeUndefined();
  });

  it('flash fades and shake is deterministic; reducedMotion removes shake', () => {
    let s = applyCommands(scene([]), [
      { op: 'effect', effect: { kind: 'flash', durationMs: 100, intensity: 0.8, color: 0xff0000 } },
      { op: 'effect', effect: { kind: 'shake', durationMs: 100, intensity: 10 } },
      { op: 'advance', dtMs: 50 },
    ]).scene;
    const v = frameView(s, VIEW, { tier: 'full' });
    expect(v.flash?.alpha).toBeCloseTo(0.4);
    expect(v.flash?.rgb).toEqual([1, 0, 0]);
    expect(v.shakeX).toBe(frameView(s, VIEW, { tier: 'full' }).shakeX);
    expect(Math.abs(v.shakeX) + Math.abs(v.shakeY)).toBeGreaterThan(0);
    expect(frameView(s, VIEW, { tier: 'full', reducedMotion: true }).shakeX).toBe(0);
    s = applyCommands(s, [{ op: 'advance', dtMs: 60 }]).scene;
    expect(frameView(s, VIEW, { tier: 'full' }).flash).toBeUndefined();
  });

  it('flat light is brighter nearer the light and fades to ambient at the radius', () => {
    const s = scene([point('p', 100, 100), { op: 'add', node: { kind: 'light', id: 'amb', type: 'ambient', color: 0xffffff, intensity: 0.2 } }]);
    const v = frameView(s, VIEW, { tier: 'floor' });
    const near = flatLightAt(v, 110, 100)[0];
    const far = flatLightAt(v, 250, 100)[0];
    expect(near).toBeGreaterThan(far);
    expect(flatLightAt(v, 100, 310)[0]).toBeCloseTo(0.2);
  });
});

describe('engine-render stays renderer-independent', () => {
  it('no source file imports pixi.js (or any renderer library) and tests run in node', () => {
    const src = fileURLToPath(new URL('../src', import.meta.url));
    const files = readdirSync(src).filter((f) => f.endsWith('.ts'));
    expect(files.length).toBeGreaterThan(0);
    for (const f of files) {
      const text = readFileSync(join(src, f), 'utf8');
      expect(text, f).not.toMatch(/from\s+['"](pixi\.js|@pixi\/|three)/);
      expect(text, f).not.toMatch(/import\s*\(\s*['"]pixi/);
    }
    expect(typeof document).toBe('undefined');
  });
});
