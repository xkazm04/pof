// @vitest-environment node
/**
 * A finished Scenario texture job is paid for. One dropped map lookup may not cost the whole set,
 * a map that stays unreadable is named, and a normal map is never handed over as the colour map.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { generateTexture } from '@/lib/scenario';

const IDS = ['a-albedo', 'a-normal', 'a-roughness'];

function install(failures: Record<string, number>, how: 'drop' | 503) {
  const left = { ...failures };
  const seen = { paid: 0 };
  const reply = (body: unknown, status = 200) => ({ ok: status < 400, status, json: async () => body, text: async () => '' });
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: { method?: string }) => {
    if (init?.method === 'POST') { seen.paid++; return reply({ job: { jobId: 'j' } }); }
    if (url.includes('/jobs/')) return reply({ job: { status: 'success', metadata: { assetIds: IDS } } });
    const id = url.split('/').pop()!;
    if ((left[id] ?? 0) > 0) {
      left[id]--;
      if (how === 'drop') throw new TypeError('fetch failed');
      return reply({}, how);
    }
    return reply({ asset: { url: `https://cdn/${id}.png`, metadata: { type: id.slice(2) } } });
  }));
  return seen;
}

const run = () => generateTexture({ prompt: 'stone', pollIntervalMs: 1 });
beforeEach(() => { vi.stubEnv('SCENARIO_API_KEY', 'k'); });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('Scenario map lookups', () => {
  it.each(['drop', 503] as const)('one failed lookup (%s) is tried again and the set is whole', async (how) => {
    const seen = install({ 'a-albedo': 1 }, how);
    const r = await run();
    expect(r.albedoUrl).toBe('https://cdn/a-albedo.png');
    expect(r.maps).toHaveLength(3);
    expect(r.missingAssetIds).toEqual([]);
    expect(seen.paid).toBe(1);
  });

  it('a colour map that stays unreadable is named, not replaced by the normal map', async () => {
    install({ 'a-albedo': 99 }, 'drop');
    const r = await run();
    expect(r.albedoUrl).toBeUndefined();
    expect(r.normalUrl).toBe('https://cdn/a-normal.png');
    expect(r.missingAssetIds).toEqual(['a-albedo']);
  });
});
