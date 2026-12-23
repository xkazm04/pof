/**
 * GET /api/judge-verdicts answers each verdict's standing from the stored content hash. It read and
 * parsed every produced body in the project for that, on every /status load, verdicts or none.
 */
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { NextRequest } from 'next/server';

vi.hoisted(() => {
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_DB_PATH = `${dir}/pof-test-judge-verdicts-blob-free-${process.pid}.db`;
});
const full = vi.hoisted(() => vi.fn());
vi.mock('@/lib/pipeline-artifacts-db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/pipeline-artifacts-db')>();
  return { ...actual, listAllArtifacts: (...a: Parameters<typeof actual.listAllArtifacts>) => { full(); return actual.listAllArtifacts(...a); } };
});

import { GET } from '@/app/api/judge-verdicts/route';
import { upsertArtifact } from '@/lib/pipeline-artifacts-db';
import { upsertVerdict } from '@/lib/status/judge-verdicts-db';
import { stepContentHash } from '@/lib/judge/contentHash';
import { RUBRIC_VERSION } from '@/lib/judge/rubrics';

const judged = (catalogId: string, entityId: string, contentHash?: string) => upsertVerdict({
  catalogId, entityId, step: 'Brief', judge: 'llm-panel', verdict: 'fail', score: 40, findings: 'too thin to ship', model: 'm', rubricVersion: RUBRIC_VERSION, ...(contentHash ? { contentHash } : {}),
});
const put = (catalogId: string, entityId: string) => upsertArtifact({ catalogId, entityId, step: 'Brief', data: { brief: entityId }, ueAssets: [], status: 'pass', tier: 'L0' });
const read = async (qs = '') => {
  const body = await (await GET(new NextRequest(`http://localhost/api/judge-verdicts${qs}`))).json();
  return Object.fromEntries((body.data as { entityId: string; provenance: string }[]).map((v) => [v.entityId, v.provenance]));
};

beforeAll(() => {
  put('items', 'same'); put('items', 'moved'); put('bestiary', 'beast'); put('spellbook', 'unjudged');
  judged('items', 'same', stepContentHash({ brief: 'same' }));
  judged('items', 'moved', stepContentHash({ brief: 'as it was' }));
  judged('items', 'gone', stepContentHash({ brief: 'gone' }));
  judged('bestiary', 'beast', stepContentHash({ brief: 'beast' }));
});

describe('GET /api/judge-verdicts', () => {
  it('gives every verdict the same standing as before, across catalogs', async () => {
    expect(await read()).toEqual({ same: 'current', moved: 'stale', gone: 'unknown', beast: 'current' });
    expect(await read('?catalogId=bestiary')).toEqual({ beast: 'current' });
  });

  it('loads no produced body for it', async () => {
    full.mockClear();
    await read();
    await read('?catalogId=items');
    expect(full).not.toHaveBeenCalled();
  });
});
