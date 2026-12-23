/**
 * POST /api/pipeline-artifacts/revisions: the flags that decide between "tell me" and "do it" are
 * typed. `dryRun: "true"` used to fall through `=== true` into the LIVE restore, and
 * `revisionId: true` became 1 through `Number()`. Parity with drain-python's boolean flags.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { NextRequest } from 'next/server';

vi.hoisted(() => {
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_DB_PATH = `${dir}/pof-test-revision-flags-${process.pid}.db`;
});

import { POST } from '@/app/api/pipeline-artifacts/revisions/route';
import { upsertArtifact, listRevisions, getArtifact } from '@/lib/pipeline-artifacts-db';

const KEY = ['rev-flags-test', 'e1', 'Concept Brief'] as const;
const write = (brief: string) => upsertArtifact({
  catalogId: KEY[0], entityId: KEY[1], step: KEY[2], data: { brief }, ueAssets: [], status: 'pass', tier: 'L0',
});
const post = (body: unknown) => POST(new NextRequest('http://localhost/api/pipeline-artifacts/revisions', {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
}));

beforeEach(() => { write('old'); write('live'); });

describe('POST /api/pipeline-artifacts/revisions: typed flags', () => {
  it.each(['true', 1, 'yes'])('refuses dryRun %o with 400 and leaves the live row alone', async (dryRun) => {
    const revisionId = listRevisions(...KEY)[0].id;
    const res = await post({ revisionId, dryRun });
    expect(res.status).toBe(400);
    expect((await res.json()).error).toContain('dryRun');
    expect(getArtifact(...KEY)?.data).toMatchObject({ brief: 'live' });
  });

  it.each([true, [1], '1'])('refuses revisionId %o: only a number names a revision', async (revisionId) => {
    const res = await post({ revisionId, dryRun: true });
    expect(res.status).toBe(400);
  });

  it('still restores on dryRun false or absent', async () => {
    const revisionId = listRevisions(...KEY)[0].id;
    expect((await post({ revisionId, dryRun: false })).status).toBe(200);
    expect(getArtifact(...KEY)?.data).toMatchObject({ brief: 'old' });
  });
});
