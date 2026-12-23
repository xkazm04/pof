/**
 * The recipe (`pof_get_step`) refuses an entity id the catalog does not hold; the submit that
 * follows it accepted the same id and filed the work under it, where no entity list, tree or
 * judge run reads it. The MCP door now gives the recipe's answer. In-process producers
 * (scripts/diablo) keep their own ids and are not affected.
 */
import { describe, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.hoisted(() => {
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_DB_PATH = `${dir}/pof-test-step-submit-entity-${process.pid}.db`;
});

import { POST } from '@/app/api/catalog/step-submit/route';
import { upsertEntity } from '@/lib/catalog-db';
import { getArtifact } from '@/lib/pipeline-artifacts-db';

const STEP = 'Lore / Codex';
const post = (entityId: string) => POST(new NextRequest('http://localhost/api/catalog/step-submit', {
  method: 'POST', headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ catalogId: 'bestiary', entityId, step: STEP, data: { lore: 'x' } }),
}));

describe('POST /api/catalog/step-submit: the entity must exist', () => {
  it('answers 404 for an unknown entity and stores nothing', async () => {
    const res = await post('bestiary-sith-lrod');
    expect(res.status).toBe(404);
    expect((await res.json()).error).toMatch(/Unknown entity "bestiary-sith-lrod"/);
    expect(getArtifact('bestiary', 'bestiary-sith-lrod', STEP)).toBeNull();
  });

  it('accepts a user-created entity', async () => {
    upsertEntity({ catalogId: 'bestiary', entityId: 'user-wight', source: 'user', entity: { id: 'user-wight', catalogId: 'bestiary', name: 'Wight', categoryPath: [], tags: [], lifecycle: 'planned' } });
    expect((await post('user-wight')).status).toBe(200);
  });
});
