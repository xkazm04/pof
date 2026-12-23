/**
 * One project, two spellings of its path. The job map folds them (`normalizeProjectId`); the pass
 * ledger did not, so a resume under the other spelling found nothing and paid for every pass again.
 */
import { describe, it, expect, vi } from 'vitest';

vi.hoisted(() => {
  const dir = process.env.TEMP || process.env.TMPDIR || '/tmp';
  process.env.POF_DB_PATH = `${dir}/pof-test-ledger-spelling-${process.pid}.db`;
});

import { readPassLedger, recordPassOutcome } from '@/lib/evaluator/deep-eval-pass-ledger';
import { getDb } from '@/lib/db';

const cell = { moduleId: 'audio' as const, pass: 'structure' as const, status: 'done' as const, findings: [], error: null };

describe('deep-eval pass ledger, one project under two spellings', () => {
  it('reads back what the other spelling recorded', () => {
    recordPassOutcome('S1', 'C:\\Games\\Mine\\', cell);
    expect(readPassLedger('S1', 'c:/games/mine')).toHaveLength(1);
    expect(readPassLedger('S1', 'C:/Games/Mine')).toHaveLength(1);
    expect(readPassLedger('S1', 'C:/Games/Other')).toEqual([]);
  });

  it('re-running a pass under the other spelling replaces the row, never doubles it', () => {
    recordPassOutcome('S2', 'C:\\Games\\Mine', { ...cell, status: 'error', error: 'x' } as never);
    recordPassOutcome('S2', 'c:/games/mine/', cell);
    expect(readPassLedger('S2', 'C:/Games/Mine').map((r) => r.status)).toEqual(['done']);
  });

  it('a row written before this rule, under the raw path, is still found', () => {
    getDb().prepare("INSERT INTO deep_eval_passes (scan_id, project_id, module_id, pass, status, error, findings_json) VALUES ('S3', 'C:\\Games\\Mine', 'audio', 'structure', 'done', NULL, '[]')").run();
    expect(readPassLedger('S3', 'C:\\Games\\Mine')).toHaveLength(1);
  });
});
