// @vitest-environment node
/** A game's stored records (`lib/records`): what is there, what nobody has written, and what is damaged. */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '@/lib/db';
import { logger } from '@/lib/logger';
import { getRecord, getStepContent, listCatalogs, listRecords, listReviews, listStepResults } from '@/lib/records/store';
import { catalogLabel, DECLARED_CATALOGS, stepLabels } from '@/lib/records/vocabulary';
import { emptyRecords, putRecord, putReview, putStep } from '../floor/read/recordRows';

beforeEach(emptyRecords);
afterAll(emptyRecords);

describe('the declared catalogs', () => {
  it('have a name, a section, a place on the plan and ordered steps, each once', () => {
    expect(DECLARED_CATALOGS).toHaveLength(35);
    expect(new Set(DECLARED_CATALOGS.map((c) => c.id)).size).toBe(35);
    for (const c of DECLARED_CATALOGS) {
      expect(c.label && c.section && c.description, c.id).toBeTruthy();
      expect(Boolean(c.area) !== Boolean(c.partOf), c.id).toBe(true);
      expect(c.steps.length, c.id).toBeGreaterThan(0);
      expect(new Set(stepLabels(c.id)).size, c.id).toBe(c.steps.length);
    }
  });
  it('are named by their room, and an unknown one by its id in words', () => {
    expect(catalogLabel('zone-map')).toBe('Zones');
    expect(catalogLabel('story-beats')).toBe('Story beats');
  });
});

describe('the stored records', () => {
  it('a catalog without rows counts none, one that nobody declared shows with its rows and the steps they went through', () => {
    putRecord('items', { id: 'item-1', name: 'Lantern' });
    putRecord('boats', { id: 'boat-1', name: 'Skiff' });
    putRecord('no room/..', { id: 'x', name: 'X' });
    for (const s of ['Hull', 'Sail']) putStep('boats', 'boat-1', s);
    const all = listCatalogs(), at = (id: string) => all.find((c) => c.catalogId === id);
    expect(all).toHaveLength(36);
    expect(at('items')?.entityCount).toBe(1);
    expect(at('quests')?.entityCount).toBe(0);
    expect(at('boats')).toEqual({ catalogId: 'boats', label: 'Boats', steps: ['Hull', 'Sail'], entityCount: 1 });
  });
  it('come in the order they were written, whole', () => {
    putRecord('items', { id: 'b', name: 'Second', data: { price: 3 } }, '2026-01-02 00:00:00');
    putRecord('items', { id: 'a', name: 'First' }, '2026-01-01 00:00:00');
    expect(listRecords('items').map((r) => r.name)).toEqual(['First', 'Second']);
    expect(getRecord('items', 'b')).toMatchObject({ id: 'b', catalogId: 'items', name: 'Second', data: { price: 3 } });
    expect(getRecord('items', 'c')).toBeNull();
  });
  it('a damaged row stays in the list by its id, and a part of the wrong shape is left out', () => {
    const error = vi.spyOn(logger, 'error').mockImplementation(() => undefined);
    const put = getDb().prepare("INSERT INTO catalog_entities (catalog_id, entity_id, data) VALUES ('items', ?, ?)");
    put.run('cut', '{"name":');
    put.run('odd', JSON.stringify({ name: 7, tags: 'one', links: [{ catalogId: 'items' }], categoryPath: ['Tools'] }));
    expect(listRecords('items')).toEqual([{ id: 'cut', catalogId: 'items', name: 'cut' }, expect.objectContaining({ id: 'odd', name: 'odd', categoryPath: ['Tools'], tags: undefined, links: undefined })]);
    expect(error).toHaveBeenCalledTimes(1);
    error.mockRestore();
  });
});

describe('the steps of a record', () => {
  it('give their result and content, of one record or of all', () => {
    putStep('items', 'a', 'Economy', { economy: { value: 10 } }, { reason: 'priced', contentHash: 'v3-1-x' });
    putStep('items', 'b', 'Economy', {}, { status: 'pending' });
    expect(listStepResults('items').map((r) => [r.entityId, r.status])).toEqual([['a', 'pass'], ['b', 'pending']]);
    expect(listStepResults('items', 'a')).toEqual([{ catalogId: 'items', entityId: 'a', step: 'Economy', status: 'pass', reason: 'priced', contentHash: 'v3-1-x', updatedAt: expect.any(String) }]);
    expect(getStepContent('items', 'a', 'Economy')?.data).toEqual({ economy: { value: 10 } });
    expect(getStepContent('items', 'a', 'Affixes')).toBeNull();
  });
  it('a pass whose content is damaged is no pass', () => {
    putStep('items', 'a', 'Economy');
    getDb().prepare("UPDATE pipeline_artifacts SET data = '{\"economy\":'").run();
    const damaged = { status: 'fail', reason: 'CORRUPT: data unparseable (stored status pass)' };
    expect(listStepResults('items')[0]).toMatchObject(damaged);
    expect(getStepContent('items', 'a', 'Economy')).toMatchObject({ ...damaged, data: {} });
  });
  it('carry their reviews', () => {
    putReview('items', 'a', 'Economy', { verdict: 'fail', score: 40, findings: 'Too cheap.' });
    expect(listReviews('items', 'a')).toEqual([{ catalogId: 'items', entityId: 'a', step: 'Economy', judge: 'llm-panel', verdict: 'fail', score: 40, findings: 'Too cheap.', judgedAt: expect.any(String) }]);
    expect(listReviews('items', 'b')).toEqual([]);
  });
});

describe('a table', () => {
  it('that nobody has made reads as empty, one that fails says so', () => {
    const drop = (t: string) => getDb().exec(`DROP TABLE ${t}`);
    for (const t of ['catalog_entities', 'pipeline_artifacts', 'judge_verdicts']) drop(t);
    expect(listCatalogs().every((c) => c.entityCount === 0)).toBe(true);
    expect([listRecords('items'), listStepResults('items'), listReviews('items'), getRecord('items', 'a'), getStepContent('items', 'a', 'x')]).toEqual([[], [], [], null, null]);
    getDb().exec('CREATE TABLE pipeline_artifacts (step TEXT)');
    expect(() => listStepResults('items')).toThrow(/no such column/);
    drop('pipeline_artifacts');
  });
});
