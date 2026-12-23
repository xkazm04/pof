/**
 * `rowToArtifact` survives a damaged row; `listArtifactVerdicts`, the read behind the summary, the
 * floor and /status, still parsed the asset list bare, so one damaged row cost the whole catalog.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '@/lib/db';
import { logger } from '@/lib/logger';
import { CORRUPT_ARTIFACT_PREFIX, getArtifact, listArtifacts, listArtifactVerdicts, upsertArtifact } from '@/lib/pipeline-artifacts-db';

const CAT = 'damaged-verdict-probe';
const put = (step: string) => upsertArtifact({ catalogId: CAT, entityId: 'e1', step, data: { step }, ueAssets: ['/Game/A'], status: 'pass', tier: 'L0' });
const damage = (step: string, column: 'data' | 'ue_assets', text: string) =>
  getDb().prepare(`UPDATE pipeline_artifacts SET ${column} = ? WHERE catalog_id = ? AND step = ?`).run(text, CAT, step);

afterEach(() => {
  vi.restoreAllMocks();
  getDb().prepare('DELETE FROM pipeline_artifacts WHERE catalog_id = ?').run(CAT);
});

describe('listArtifactVerdicts over a damaged row', () => {
  it('returns every row and marks the one whose asset list can not be read', () => {
    vi.spyOn(logger, 'error').mockImplementation(() => {});
    put('Good'); put('Bad');
    damage('Bad', 'ue_assets', '["/Game/A"');
    const rows = listArtifactVerdicts(CAT);
    expect(rows).toHaveLength(2);
    expect(rows.find((r) => r.step === 'Good')).toMatchObject({ status: 'pass', ueAssets: ['/Game/A'] });
    const bad = rows.find((r) => r.step === 'Bad')!;
    expect(bad).toMatchObject({ status: 'fail', ueAssets: [] });
    expect(bad.reason?.startsWith(CORRUPT_ARTIFACT_PREFIX)).toBe(true);
  });

  it('says the same as the full read when the produced data can not be read', () => {
    vi.spyOn(logger, 'error').mockImplementation(() => {});
    put('Bad');
    damage('Bad', 'data', '{oops');
    const { status, reason } = listArtifacts(CAT)[0];
    expect(listArtifactVerdicts(CAT)[0]).toMatchObject({ status, reason });
    expect(status).toBe('fail');
  });

  it('treats JSON of the wrong shape as damaged, not as data', () => {
    vi.spyOn(logger, 'error').mockImplementation(() => {});
    put('Null'); put('Text');
    damage('Null', 'data', 'null');
    damage('Text', 'ue_assets', '"/Game/A"');
    expect(getArtifact(CAT, 'e1', 'Null')).toMatchObject({ status: 'fail' });
    expect(getArtifact(CAT, 'e1', 'Text')).toMatchObject({ status: 'fail', ueAssets: [] });
    expect(listArtifactVerdicts(CAT).map((r) => r.status)).toEqual(['fail', 'fail']);
  });
});
