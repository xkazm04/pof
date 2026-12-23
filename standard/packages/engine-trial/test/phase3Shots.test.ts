/**
 * `phase3 shots`: the argument parser, the command's resolution of views against a world's teleports (in Node, no
 * browser: on the mini world, none of the review set's anchors exist), and one shot end to end. The end-to-end case
 * needs a real GPU and a visible Chrome window (`POF_TRIAL_GPU=1`) and the cooked 1 km world (`POF_TRIAL_WORLD=1`):
 * it takes one view of a test-only review set anchored at the control world's `town-centre` teleport, because the
 * control world was cooked before the review anchors existed. Otherwise it is skipped with its reason.
 */
import { mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadReviewSet, runPhase3 } from '../src/phase3.ts';
import { DEFAULT_SHOTS_OUT, parseShotsArgs, reviewShots } from '../src/phase3Shots.ts';
import { worldDirFromEnv } from '../src/references.ts';
import type { ReviewSet } from '../src/reviewSet.ts';

const GPU = process.env.POF_TRIAL_GPU === '1';
const WORLD = process.env.POF_TRIAL_WORLD === '1';
const NEEDS_GPU = 'needs a real GPU and a visible Chrome window: set POF_TRIAL_GPU=1 to run it';
const NEEDS_WORLD = 'needs the cooked 1 km world as well: set POF_TRIAL_WORLD=1 (and POF_TRIAL_GPU=1) to run it';
const MINI = fileURLToPath(new URL('../../engine-world/test/fixtures/mini-world/', import.meta.url));

function io(): { log: string[]; error: string[]; io: { log(s: string): void; error(s: string): void } } {
  const log: string[] = [];
  const error: string[] = [];
  return { log, error, io: { log: (s) => log.push(s), error: (s) => error.push(s) } };
}

describe('parseShotsArgs', () => {
  it('needs --world and fills the defaults: every view that resolves, poof on WebGPU, 1920 x 1080, a folder in the temporary space', () => {
    expect(parseShotsArgs(['--world', 'w'])).toEqual({ worldDir: 'w', pilot: false, executors: ['poof'], apis: ['webgpu'], outDir: DEFAULT_SHOTS_OUT, size: { width: 1920, height: 1080 } });
    expect(parseShotsArgs([])).toEqual({ error: '--world expects a folder' });
    expect(DEFAULT_SHOTS_OUT).toBe(join(tmpdir(), 'poof-phase3-shots'));
  });

  it('reads every option', () => {
    expect(parseShotsArgs(['--world', 'w', '--views', 'a,b,a', '--only', 'executor=wgpu,poof', '--apis', 'webgl2,webgpu', '--out', 'o', '--size', '640x360'])).toEqual({
      worldDir: 'w', views: ['a', 'b'], pilot: false, executors: ['wgpu', 'poof'], apis: ['webgl2', 'webgpu'], outDir: 'o', size: { width: 640, height: 360 },
    });
    expect(parseShotsArgs(['--world', 'w', '--pilot'])).toMatchObject({ pilot: true });
    // A look, with the runtime's shadow block or without it.
    expect(parseShotsArgs(['--world', 'w', '--look', 'stylised-v1'])).toMatchObject({ lighting: { look: 'stylised-v1', shadows: true } });
    expect(parseShotsArgs(['--world', 'w', '--no-shadows', '--look', 'realistic-v1'])).toMatchObject({ lighting: { look: 'realistic-v1', shadows: false } });
    expect(parseShotsArgs(['--world', 'w', '--config', 'msaa4'])).toMatchObject({ config: 'msaa4' });
    expect(parseShotsArgs(['--world', 'w', '--config', 'MSAA 4'])).toEqual({ error: '--config expects an id of lowercase letters, digits and dashes' });
  });

  it('refuses a bad value, naming the option', () => {
    expect(parseShotsArgs(['--world', 'w', '--size', '640'])).toEqual({ error: '--size expects WxH, two positive integers' });
    expect(parseShotsArgs(['--world', 'w', '--size', '0x360'])).toEqual({ error: '--size expects WxH, two positive integers' });
    expect(parseShotsArgs(['--world', 'w', '--only', 'executor=cpu'])).toMatchObject({ error: expect.stringMatching(/^--only expects executor=/) });
    expect(parseShotsArgs(['--world', 'w', '--apis', 'cpu'])).toEqual({ error: '--apis expects a comma list of webgl2, webgpu' });
    expect(parseShotsArgs(['--world', 'w', '--views', ','])).toEqual({ error: '--views expects a comma list of view ids' });
    expect(parseShotsArgs(['--world', 'w', '--views', 'a', '--pilot'])).toEqual({ error: 'give --views or --pilot, not both' });
    expect(parseShotsArgs(['--world', '--pilot'])).toEqual({ error: '--world expects a value, not --pilot' });
    expect(parseShotsArgs(['--world', 'w', '--look', 'storm'])).toEqual({ error: '--look expects one of realistic-v1, stylised-v1, not storm' });
    expect(parseShotsArgs(['--world', 'w', '--no-shadows'])).toEqual({ error: '--no-shadows needs --look: an unlit frame carries no shadow block' });
    expect(parseShotsArgs(['--world', 'w', '--lit'])).toEqual({ error: 'unknown argument --lit' });
  });
});

describe('phase3 shots, before any browser', () => {
  it('says why each requested view cannot be resolved and exits 1 without opening a browser', async () => {
    const o = io();
    const code = await runPhase3(['shots', '--world', MINI, '--views', 'land-cliff-valley,town-street-1,no-such-view'], o.io);
    expect(code).toBe(1);
    expect(o.log).toEqual([
      "land-cliff-valley: not taken: view land-cliff-valley: the world has no anchor 'cliff-rim'",
      "town-street-1: not taken: view town-street-1: the world has no anchor 'street-1-mid'",
      "no-such-view: not taken: the review set has no view 'no-such-view'",
      '0 of 3 written',
    ]);
  });

  it('exits 1 when, asked for every view that resolves, none does', async () => {
    const o = io();
    expect(await runPhase3(['shots', '--world', MINI], o.io)).toBe(1);
    expect(o.log).toHaveLength(21);
    expect(o.log.at(-1)).toBe('no view of the review set resolves in this world: nothing written');
  });

  it('refuses bad arguments with the usage', async () => {
    const o = io();
    expect(await runPhase3(['shots', '--size', 'big'], o.io)).toBe(2);
    expect(o.error[0]).toMatch(/--world expects a folder|--size expects WxH/);
    expect(o.error.join('\n')).toMatch(/usage: cli.ts phase3 shots --world <dir>/);
  });
});

describe('phase3 shots in installed Chrome (real GPU)', () => {
  it('takes one view of a test-only set at the control world\'s town-centre teleport and writes a picture of the world', async ({ skip }) => {
    if (!GPU) skip(NEEDS_GPU);
    if (!WORLD) skip(NEEDS_WORLD);
    const committed = loadReviewSet();
    if (!committed.ok) throw new Error(committed.errors.join('; '));
    const set: ReviewSet = {
      ...committed.value,
      views: [{ id: 'test-town-oblique', group: 'town', anchor: 'town-centre', offset: [0, -40], height: 20, lookAt: { anchor: 'town-centre', height: 2 }, tick: 0, shows: 'test only' }],
    };
    const out = mkdtempSync(join(tmpdir(), 'phase3-shots-'));
    try {
      const lines: string[] = [];
      const r = await reviewShots({ worldDir: worldDirFromEnv(), set, executors: ['poof'], apis: ['webgpu'], outDir: out, size: { width: 640, height: 360 }, log: (s) => lines.push(s) });
      process.stdout.write(`${lines.join('\n')}\n`);
      expect(r).toEqual([expect.objectContaining({ id: 'test-town-oblique', ok: true, file: join(out, 'poof-webgpu-test-town-oblique.png') })]);
      const png = readFileSync(r[0].file!);
      expect([...png.subarray(1, 4)].map((b) => String.fromCharCode(b)).join('')).toBe('PNG');
      // A uniform 640 x 360 frame compresses to a few kilobytes; a drawn world does not.
      expect(statSync(r[0].file!).size).toBeGreaterThan(30_000);
    } finally {
      rmSync(out, { recursive: true, force: true });
    }
  }, 300_000);
});
