/** Search and download hold one rule for the asset source; the bridge service is mocked. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

const svc = vi.hoisted(() => ({ searchSketchfab: vi.fn(), searchPolyHaven: vi.fn(), downloadPolyHaven: vi.fn(), downloadSketchfab: vi.fn() }));
vi.mock('@/lib/blender-mcp/service', () => ({ getService: () => svc }));

import { GET } from '@/app/api/blender-mcp/assets/route';
import { POST } from '@/app/api/blender-mcp/assets/download/route';

const search = (qs: string) => GET(new NextRequest(`http://localhost:3000/api/blender-mcp/assets${qs}`));

beforeEach(() => {
  for (const f of Object.values(svc)) f.mockReset();
  svc.searchPolyHaven.mockResolvedValue({ ok: true, data: [] });
});

describe('GET /api/blender-mcp/assets', () => {
  it('refuses a source it does not have', async () => {
    const res = await search('?source=blenderkit&query=rock');
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe('source must be polyhaven or sketchfab');
    expect(svc.searchPolyHaven).not.toHaveBeenCalled();
  });

  it('no source still means Poly Haven', async () => {
    expect((await search('?query=rock')).status).toBe(200);
    expect(svc.searchPolyHaven).toHaveBeenCalledWith('rock', undefined);
  });
});

describe('POST /api/blender-mcp/assets/download', () => {
  it('refuses a resolution that is not text', async () => {
    const res = await POST(new NextRequest('http://localhost:3000/api/blender-mcp/assets/download', {
      method: 'POST', body: JSON.stringify({ source: 'polyhaven', id: 'rock', resolution: 4 }),
    }));
    expect(res.status).toBe(400);
    expect(svc.downloadPolyHaven).not.toHaveBeenCalled();
  });
});
