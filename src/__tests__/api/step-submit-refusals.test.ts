/**
 * POST /api/catalog/step-submit is how an agent hands in finished work. A `ueAssets` that is not a
 * list of paths used to be filtered to `[]` under a 200, so the agent believed its assets were
 * recorded and the row held none.
 */
import { describe, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.hoisted(() => {
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_DB_PATH = `${dir}/pof-test-step-submit-refusals-${process.pid}.db`;
});

import { POST } from '@/app/api/catalog/step-submit/route';
import { seededEntities } from '@/lib/catalog/seed';
import { getArtifact } from '@/lib/pipeline-artifacts-db';

const STEP = 'Lore / Codex';
const entityId = seededEntities('bestiary').find((e) => !e.provenance)!.id;
const post = (body: Record<string, unknown>) => POST(new NextRequest('http://localhost/api/catalog/step-submit', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ catalogId: 'bestiary', entityId, step: STEP, data: { lore: 'x' }, ...body }),
}));

describe('POST /api/catalog/step-submit: ueAssets', () => {
  it.each(['/Game/Lore/DA_X', { path: '/Game/X' }, ['/Game/X', 7]])('refuses ueAssets %o naming the field, and stores nothing', async (ueAssets) => {
    const res = await post({ ueAssets });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('ueAssets');
    expect(getArtifact('bestiary', entityId, STEP)).toBeNull();
  });

  it('accepts a list, null and an absent field', async () => {
    expect((await post({})).status).toBe(200);
    expect((await post({ ueAssets: null })).status).toBe(200);
    expect((await post({ ueAssets: ['/Game/X'] })).status).toBe(200);
    expect(getArtifact('bestiary', entityId, STEP)?.ueAssets).toEqual(['/Game/X']);
  });
});
