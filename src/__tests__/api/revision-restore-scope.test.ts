/**
 * The compare before a restore promises what the restore would do. For a step outside the entity's
 * canon profile the restore is refused, and the dry run still said which verdict it would store.
 */
import { describe, it, expect, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.hoisted(() => {
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_DB_PATH = `${dir}/pof-test-restore-scope-${process.pid}.db`;
});

import { POST } from '@/app/api/pipeline-artifacts/revisions/route';
import { seededEntities } from '@/lib/catalog/seed';
import { listRevisions, upsertArtifact } from '@/lib/pipeline-artifacts-db';

const post = (body: unknown) => POST(new NextRequest('http://localhost/api/pipeline-artifacts/revisions', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
}));

describe('POST revisions: a step the entity does not have', () => {
  it('the dry run gives the restore\'s refusal, not a verdict it would never store', async () => {
    const entityId = seededEntities('bestiary').find((e) => !e.provenance)!.id;
    const key = ['bestiary', entityId, 'Sprite Render'] as const;
    for (const v of [1, 2]) upsertArtifact({ catalogId: key[0], entityId: key[1], step: key[2], data: { v }, ueAssets: [], status: 'pass', tier: 'L0' });
    const revisionId = listRevisions(...key)[0].id;
    const restore = await post({ revisionId });
    const dry = await post({ revisionId, dryRun: true });
    expect(restore.status).toBe(404);
    expect(dry.status).toBe(404);
    expect((await dry.json()).error).toBe((await restore.json()).error);
  });
});
