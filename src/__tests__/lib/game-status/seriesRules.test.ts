import Database from 'better-sqlite3';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { canonBrief } from '@/lib/game-net/brief';
import { setRecords } from '@/lib/game-status/records';
import { checkGameRules, removeRules, rulesRead, seriesRuleBreaks, setRules } from '@/lib/game-status/rules';
import { departRule, setSeriesRules } from '@/lib/series/seriesRules';
import { carry, setCanon, setSeries } from '@/lib/series/seriesWrites';

let db: Database.Database;
const opts = () => ({ db, now: new Date('2026-12-30T12:00:00Z') });
const rule = { id: 'named', title: 'The lantern has a description', collection: 'fixtures',
  must: { kind: 'has', path: 'summary' } };
const seriesRule = { ...rule, since: 'pof', canon: ['light'] };

beforeEach(() => {
  db = new Database(':memory:');
  expect(setSeries('coast', { series: { title: 'The coast', parts: [
    { game: 'first', label: 'Part one', place: 'main' },
    { game: 'pof', label: 'Part two', place: 'main' },
    { game: 'side', label: 'Side story', place: 'side' },
    { game: 'retold', label: 'Retelling', place: 'other' },
  ] } }, opts()).ok).toBe(true);
});
afterEach(() => db.close());

it('checks only eligible parts, keeps local rules with the same id, and refuses an invalid batch', () => {
  expect(setSeriesRules('coast', { rules: [seriesRule, { ...seriesRule, id: 'bad', since: 'elsewhere' }] }, opts()))
    .toMatchObject({ ok: false, status: 400 });
  expect(checkGameRules(db, 'pof').rules).toEqual([]);
  expect(setSeriesRules('coast', { rules: [seriesRule], by: 'Writer' }, opts()))
    .toMatchObject({ ok: true, data: { added: 1, total: 1 } });
  expect(setSeriesRules('coast', { rules: [seriesRule] }, opts())).toMatchObject({ ok: true, data: { unchanged: 1 } });
  expect(checkGameRules(db, 'first').rules).toEqual([]);
  expect(checkGameRules(db, 'retold').rules).toEqual([]);
  expect(checkGameRules(db, 'side').results).toMatchObject([{ rule: 'series~named', state: 'unknown' }]);
  expect(setRules('pof', { rules: [rule] }, opts()).ok).toBe(true);
  expect(setRecords('pof', { collection: 'fixtures', label: 'Fixtures', records: [{ id: 'light', name: 'Lantern' }] }, opts()).ok).toBe(true);
  expect(checkGameRules(db, 'pof').results).toMatchObject([
    { rule: 'named', state: 'broken' }, { rule: 'series~named', state: 'broken' },
  ]);
  expect(removeRules('pof', { ids: ['named'], reason: 'Using the series rule' }, opts()).ok).toBe(true);
  expect(rulesRead(db, 'pof', { rule: 'series~named' })?.rules)
    .toMatchObject([{ series: 'coast', seriesRule: 'named', by: 'Writer' }]);
});

it('keeps the departure reason and clears that rule’s canon conflict', () => {
  expect(setSeriesRules('coast', { rules: [seriesRule] }, opts()).ok).toBe(true);
  expect(setRecords('pof', { collection: 'fixtures', label: 'Fixtures', records: [{ id: 'light', name: 'Lantern' }] }, opts()).ok).toBe(true);
  expect(seriesRuleBreaks(db, 'pof').get('light')).toContain(rule.title);
  expect(departRule('first', { rule: 'named', reason: 'Changes in this part' }, opts())).toMatchObject({ ok: false, status: 404 });
  const body = { rule: 'named', reason: 'The lantern is deliberately unlabelled', by: 'Writer' };
  expect(departRule('pof', body, opts())).toMatchObject({ ok: true, data: { departure: { by: 'Writer', reason: body.reason } } });
  expect(departRule('pof', { ...body, rule: 'series~named' }, opts()).ok).toBe(true);
  expect(db.prepare("SELECT kind FROM gs_history WHERE kind = 'rule-departed'").all()).toHaveLength(1);
  expect(checkGameRules(db, 'pof')).toMatchObject({
    rules: [{ departure: { reason: body.reason } }], results: [
      { state: 'departed', departure: { reason: body.reason }, checked: 0, broken: [], unknown: [] },
    ],
  });
  expect(rulesRead(db, 'pof', { state: 'departed' })?.rules).toHaveLength(1);
  expect(seriesRuleBreaks(db, 'pof').has('light')).toBe(false);
});

it('puts relevant fixed canon before open canon and uses the words that hold in the part', () => {
  const entry = { kind: 'fact', about: ['Lantern'], since: 'first', from: { game: 'first', node: 'lore:lantern' }, quote: 'Quoted lore.' };
  expect(setCanon('coast', { entries: [
    { ...entry, id: 'colour', weight: 'open', says: 'The lantern is blue.' },
    { ...entry, id: 'place', weight: 'fixed', says: 'The lantern stays at the shore.' },
    { ...entry, id: 'ship', about: ['Ship'], weight: 'fixed', says: 'The ship never docks.' },
  ] }, opts()).ok).toBe(true);
  expect(carry('coast', { stands: [{ entry: 'colour', game: 'pof', state: 'changed', why: 'New glass', says: 'The lantern is green.' }] }, opts()).ok).toBe(true);
  const selected = [{ id: 'record:fixtures/light', kind: 'record' as const, name: 'Lantern', text: '' }];
  expect(canonBrief(db, 'side', selected)).toEqual({
    part: 'Series canon',
    items: ['[fixed] The lantern stays at the shore.', '[open] The lantern is green.'],
    ask: '/api/series/coast/canon?part=side',
  });
  expect(canonBrief(db, 'retold', selected)).toBeUndefined();
  expect(canonBrief(db, 'first', [{ id: 'lore:lantern', kind: 'lore', name: 'The Shore', text: '' }])?.items).toEqual([
    '[fixed] The lantern stays at the shore.', '[fixed] The ship never docks.', '[open] The lantern is blue.',
  ]);
});
