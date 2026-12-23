/**
 * A review writes the feature rows and one point on the module's history line. The point was written
 * after the rows had been committed, so when it failed the caller saw an error, the rows were changed
 * anyway, and no retry could add the point: the status no longer moves the second time.
 */
import { afterEach, beforeEach, expect, it } from 'vitest';
import { getDb } from '@/lib/db';
import { getFeaturesByModule, updateFeatureStatus, upsertFeatures } from '@/lib/feature-matrix-db';

const MODULE = 'arpg-combat' as const;
const feature = (status: 'partial' | 'implemented') => ({
  featureName: 'Core Probe', category: 'c', status, description: '', filePaths: [], reviewNotes: '', qualityScore: 3,
});
const status = () => getFeaturesByModule(MODULE).find((f) => f.featureName === 'Core Probe')?.status;
const clear = () => getDb().exec(`
  DROP TRIGGER IF EXISTS core_db_no_history;
  DELETE FROM feature_matrix WHERE feature_name = 'Core Probe';
  DELETE FROM review_snapshots WHERE module_id = '${MODULE}';
`);

beforeEach(() => {
  clear();
  upsertFeatures(MODULE, [{ ...feature('partial'), lastReviewedAt: '2026-01-01T00:00:00.000Z' }]);
  getDb().exec(`CREATE TRIGGER core_db_no_history BEFORE INSERT ON review_snapshots
    BEGIN SELECT RAISE(ABORT, 'disk full'); END`);
});
afterEach(clear);

it('a review whose history point can not be stored changes no row', () => {
  expect(() => upsertFeatures(MODULE, [{ ...feature('implemented'), lastReviewedAt: '2026-01-02T00:00:00.000Z' }])).toThrow('disk full');
  expect(status()).toBe('partial');
});

it('nor does a status change, so a retry still records the move', () => {
  expect(() => updateFeatureStatus(MODULE, 'Core Probe', 'implemented')).toThrow('disk full');
  expect(status()).toBe('partial');
  getDb().exec('DROP TRIGGER core_db_no_history');
  expect(updateFeatureStatus(MODULE, 'Core Probe', 'implemented')).toMatchObject({ updated: true, statusChanged: true });
});
