// @vitest-environment node
/**
 * The smart-low-poly arena's two I/O seams (scripts/visual-gen/pof_arena_io.ts).
 * FAKES ONLY: a scripted child process stands in for python, a stub fetch for the render URL.
 */
import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

type Script = (child: EventEmitter & { stdout: EventEmitter; stderr: EventEmitter }) => void;
const h = vi.hoisted(() => ({ script: null as null | Script }));

vi.mock('node:child_process', () => ({
  spawn: () => {
    const child = Object.assign(new EventEmitter(), { stdout: new EventEmitter(), stderr: new EventEmitter() });
    setImmediate(() => h.script?.(child));
    return child;
  },
}));

import { runCritiqueScript, downloadToBase64, openArenaResults } from '../../../scripts/visual-gen/pof_arena_io';

describe('runCritiqueScript', () => {
  it('keeps output that arrives after the exit event and before close', async () => {
    h.script = (c) => {
      c.emit('exit', 0);
      setTimeout(() => { c.stdout.emit('data', Buffer.from('LATE_METRICS')); c.emit('close', 0); }, 20);
    };
    const r = await runCritiqueScript('x.glb', { python: 'python' });
    expect(r.code).toBe(0);
    expect(r.stdout).toContain('LATE_METRICS');
  });

  it('reports a spawn error as such, with no exit code', async () => {
    h.script = (c) => { c.emit('error', new Error('spawn python ENOENT')); };
    const r = await runCritiqueScript('x.glb', { python: 'python' });
    expect(r.code).toBeNull();
    expect(r.stdout).toContain('could not start');
  });
});

describe('openArenaResults', () => {
  let dir = '';
  let file = '';
  beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'pof-arena-')); file = join(dir, 'arena-results.json'); });
  afterEach(() => rmSync(dir, { recursive: true, force: true }));
  const saved = () => JSON.parse(readFileSync(file, 'utf8'));
  const row = (assetClass: string, variant: string, ok: boolean, faces?: number) => ({ assetClass, variant, ok, faces });

  it('has each paid row on disk as soon as it is recorded', () => {
    const results = openArenaResults(file);
    results.record(row('weapon', 'baseline', true, 1));
    expect(saved()).toHaveLength(1);
    results.record(row('weapon', 'smart_low_poly', true, 2));
    expect(saved()).toHaveLength(2);
  });

  it('a retry of one variant keeps the rows an earlier run paid for', () => {
    openArenaResults(file).record(row('weapon', 'baseline', true, 1));
    openArenaResults(file).record(row('weapon', 'smart_low_poly', true, 2));
    openArenaResults(file).record(row('weapon', 'baseline', true, 3));
    expect(saved()).toEqual([row('weapon', 'baseline', true, 3), row('weapon', 'smart_low_poly', true, 2)]);
  });

  it('a failed retry does not replace a delivered mesh, and a good one replaces a failure', () => {
    const results = openArenaResults(file);
    results.record(row('prop', 'baseline', true, 1));
    results.record(row('prop', 'baseline', false));
    results.record(row('prop', 'smart_low_poly', false));
    results.record(row('prop', 'smart_low_poly', true, 4));
    expect(saved()).toEqual([row('prop', 'baseline', true, 1), row('prop', 'smart_low_poly', true, 4)]);
  });

  it('refuses a results file it cannot read, before anything is bought, and leaves it alone', () => {
    writeFileSync(file, '{broken');
    expect(() => openArenaResults(file)).toThrow(/arena-results\.json/);
    expect(readFileSync(file, 'utf8')).toBe('{broken');
  });
});

describe('downloadToBase64', () => {
  const stub = (status: number, body: string) =>
    (async () => new Response(body, { status, headers: { 'content-type': 'image/png' } })) as unknown as typeof fetch;

  it('refuses a non-OK render instead of encoding the error body', async () => {
    await expect(downloadToBase64('https://cdn.test/r.png', stub(403, 'Forbidden'))).rejects.toThrow('403');
  });

  it('encodes an OK render with its mime', async () => {
    const img = await downloadToBase64('https://cdn.test/r.png', stub(200, 'PNG'));
    expect(img).toEqual({ mime: 'image/png', base64: Buffer.from('PNG').toString('base64') });
  });
});
