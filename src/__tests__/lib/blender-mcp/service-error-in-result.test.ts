/**
 * The addon wraps every handler's return value in `status: 'success'`, so a handler that failed
 * answers `{ status: 'success', result: { error: '...' } }`. Read as a result, a failed download
 * was reported as an imported object named after the asset id. Mock socket only.
 */
import { describe, it, expect, afterEach } from 'vitest';
import { createMockBlenderServer, SCENE_OK, type MockBlenderServer } from './mockBlenderServer';

let mock: MockBlenderServer | null = null;
afterEach(async () => {
  const { getService, resetService } = await import('@/lib/blender-mcp/service');
  getService().disconnect();
  resetService();
  if (mock) await mock.close();
  mock = null;
});

async function connectWith(result: unknown) {
  mock = await createMockBlenderServer((data) =>
    JSON.parse(data).type === 'get_scene_info' ? SCENE_OK : JSON.stringify({ status: 'success', result }));
  const { getService } = await import('@/lib/blender-mcp/service');
  expect((await getService().connect('127.0.0.1', mock.port)).ok).toBe(true);
  return getService();
}

describe('BlenderMCPService: an error inside a success reply', () => {
  it('fails a download, a search and a paid import with the addon reason', async () => {
    const svc = await connectWith({ error: 'Failed to download asset: 404' });
    const failed = { ok: false, error: 'Failed to download asset: 404' };
    expect(await svc.downloadPolyHaven('rock_01')).toEqual(failed);
    expect(await svc.searchSketchfab('rock')).toEqual(failed);
    expect(await svc.importGeneratedAsset('job-1', 'hyper3d')).toEqual(failed);
  });

  it('a result without an error text is untouched', async () => {
    const svc = await connectWith({ name: 'Rock', error: null });
    expect(await svc.downloadPolyHaven('rock_01')).toEqual({ ok: true, data: { objectName: 'Rock' } });
  });
});
