/** A complete reply that is not JSON ends the command at once and leaves the bridge usable. Mock socket only. */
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

describe('BlenderMCPService: an unreadable reply', () => {
  it('fails now, says the outcome is unknown, and answers the next command', async () => {
    mock = await createMockBlenderServer((data) =>
      JSON.parse(data).type === 'get_scene_info' ? SCENE_OK : '{"status": "success", "result": {"size": NaN}}');
    const { getService } = await import('@/lib/blender-mcp/service');
    const svc = getService();
    expect((await svc.connect('127.0.0.1', mock.port)).ok).toBe(true);
    const outcome = await Promise.race([
      svc.downloadPolyHaven('rock'),
      new Promise<'still waiting'>((r) => setTimeout(() => r('still waiting'), 1500)),
    ]);
    expect(outcome).toMatchObject({ ok: false, error: expect.stringMatching(/not valid JSON.*may have taken effect/) });
    expect(svc.getStatus().connected).toBe(true);
    expect((await svc.getSceneInfo()).ok).toBe(true);
  });
});
