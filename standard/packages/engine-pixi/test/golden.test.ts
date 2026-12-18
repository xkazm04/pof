/**
 * Golden-image + pixel-sampling test of the lit sample scene, in headless Chromium on SwiftShader
 * (software GL: deterministic, needs no GPU). Writes the golden when it is missing or when
 * `POF_UPDATE_GOLDEN=1`; otherwise compares with a tolerance.
 * Informational perf: `POF_RENDER_PERF=1` adds a 200-lit-sprite run on SwiftShader and on the GPU.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openHarness, type Harness } from './harness/serve.ts';

const GOLDEN_DIR = fileURLToPath(new URL('./golden/', import.meta.url));
const GOLDEN = `${GOLDEN_DIR}lit-sample-full.png`;
/** A pixel mismatches when a channel differs by more than this; at most 0.5 % may mismatch. */
const CHANNEL_TOLERANCE = 6;
const MAX_MISMATCH_SHARE = 0.005;

const H = (h: Harness) => h.page;

describe('engine-pixi lit sample scene (headless Chromium, SwiftShader)', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await openHarness('swiftshader');
  }, 120_000);
  afterAll(async () => {
    await h?.close();
  });

  it('runs WebGL with the normal-lighting path', async () => {
    const gl = await H(h).evaluate(() => window.__harness!.gl);
    expect(gl.toLowerCase()).toContain('swiftshader');
    const { stats } = await H(h).evaluate(() => window.__harness!.renderAt('full'));
    expect(stats.backend).toBe('webgl');
    expect(stats.lighting).toBe('normal');
    expect(stats.sprites).toBe(4);
    expect(stats.visibleSprites).toBe(4);
    expect(stats.lights).toBe(2);
    expect(stats.textures).toBe(4); // bg, orb, orb.n + bg's flat-normal twin
    expect(stats.drawCalls).toBeGreaterThan(0);
    expect(stats.assetErrors).toEqual([]);
  });

  it('matches the golden image within tolerance', async () => {
    const { png } = await H(h).evaluate(() => window.__harness!.renderAt('full'));
    const update = process.env.POF_UPDATE_GOLDEN === '1';
    if (!update && !existsSync(GOLDEN)) throw new Error(`golden missing: ${GOLDEN} (run once with POF_UPDATE_GOLDEN=1 and review the PNG)`);
    if (update) {
      mkdirSync(GOLDEN_DIR, { recursive: true });
      writeFileSync(GOLDEN, Buffer.from(png.replace(/^data:image\/png;base64,/, ''), 'base64'));
    }
    const goldenUrl = `data:image/png;base64,${readFileSync(GOLDEN).toString('base64')}`;
    const r = await H(h).evaluate(([u, t]) => window.__harness!.compare(u, t), [goldenUrl, CHANNEL_TOLERANCE] as const);
    expect(r.mismatched / r.total, JSON.stringify(r)).toBeLessThanOrEqual(MAX_MISMATCH_SHARE);
  });

  it('lights by normal map: an orb is brighter on the side facing its near light', async () => {
    const { probes } = await H(h).evaluate(() => window.__harness!.renderAt('full'));
    // orbA sits 60 px right of the warm light: its left flank faces it.
    expect(probes.orbA_left).toBeGreaterThan(probes.orbA_right * 1.3);
    // orbA's lit flank is brighter than orbB's left flank (orbB is 205 px from the warm light).
    expect(probes.orbA_left).toBeGreaterThan(probes.orbB_left * 1.2);
  });

  it('floor tier: no normal lighting, one flat tint per sprite (flanks equal)', async () => {
    const { probes, stats } = await H(h).evaluate(() => window.__harness!.renderAt('floor'));
    expect(stats.lighting).toBe('flat-tint');
    expect(Math.abs(probes.orbA_left - probes.orbA_right)).toBeLessThan(2);
    // still lit: orbA (near the warm light) is tinted brighter than orbB
    expect(probes.orbA_left).toBeGreaterThan(probes.orbB_left);
  });

  it('command-list submits: culls off-screen sprites, adds emissive, caps lights by tier', async () => {
    const r = await H(h).evaluate(() => window.__harness!.commandsCheck());
    expect(r.visibleAfterMove).toBe(3);
    expect(r.coreAfter).toBeGreaterThan(r.coreBefore + 20);
    expect(r.lightsReduced).toBe(4);
    expect(r.lightingBefore).toBe('normal');
  });

  it('skips a frame when nothing changed', async () => {
    const r = await H(h).evaluate(() => window.__harness!.skipCheck());
    expect(r).toEqual({ first: true, second: false });
    expect(h.errors).toEqual([]);
  });
});

describe.runIf(process.env.POF_RENDER_PERF === '1')('perf note: 200 lit sprites (informational)', () => {
  for (const gl of ['swiftshader', 'gpu'] as const) {
    it(`measures on ${gl}`, async () => {
      const h = await openHarness(gl);
      try {
        const info = await h.page.evaluate(() => window.__harness!.gl);
        const r = await h.page.evaluate(() => window.__harness!.perf(200, 240));
        console.error(`[perf] ${gl} | ${info} | ${JSON.stringify(r)}`);
        expect(r.stats.sprites).toBeGreaterThanOrEqual(200);
      } finally {
        await h.close();
      }
    }, 180_000);
  }
});
