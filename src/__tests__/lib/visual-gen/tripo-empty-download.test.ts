// @vitest-environment node
/** A Tripo download with no bytes is a failed download: no file, and the paid task id is kept. */
import { mkdtempSync, existsSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { describe, it, expect, vi, afterEach } from 'vitest';
import { awaitTripoTask } from '@/lib/visual-gen/tripo-runner';

const dir = mkdtempSync(join(tmpdir(), 'pof-tripo-empty-'));
afterEach(() => { vi.unstubAllGlobals(); rmSync(dir, { recursive: true, force: true }); });

describe('the default Tripo download', () => {
  it('refuses an empty body and leaves the task recoverable', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => (String(url).includes('/task/')
      ? new Response(JSON.stringify({ code: 0, data: { task_id: 't-1', status: 'success', output: { pbr_model: 'https://cdn.example/m.glb' } } }))
      : new Response(new Uint8Array(0)))));
    const out = join(dir, 'm.glb');
    const r = await awaitTripoTask('t-1', out, { apiKey: 'k', sleep: async () => {} });
    expect(r).toMatchObject({ ok: false, taskId: 't-1', recoverable: true });
    expect(r.error).toMatch(/empty/);
    expect(existsSync(out)).toBe(false);
  });
});
