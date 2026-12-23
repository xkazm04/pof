/**
 * A JSON column is free text to SQLite. A truncated write or a hand edit is enough to make
 * JSON.parse throw, and inside `rows.map()` that one row took the whole list with it. Each store
 * below must return every row, log the damaged one, and show it in its empty shape.
 */
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'pof-one-damaged-row-'));
process.env.POF_DB_PATH = path.join(DIR, 'pof.db');
const { getDb } = await import('@/lib/db');
const { logger } = await import('@/lib/logger');
const telemetry = await import('@/lib/telemetry-db');
const aiTesting = await import('@/lib/ai-testing-db');
const visual = await import('@/lib/visual-verification-db');
const procgen = await import('@/lib/procgen-db');
const intake = await import('@/lib/game-intake-db');
const rules = await import('@/lib/project-rules-db');
const crash = await import('@/lib/crash-history-db');
const catalog = await import('@/lib/catalog-db');

let logged: string[] = [];
beforeEach(() => {
  logged = [];
  vi.spyOn(logger, 'error').mockImplementation((...args: unknown[]) => { logged.push(args.map(String).join(' ')); });
});
afterAll(() => {
  vi.restoreAllMocks();
  getDb().close();
  fs.rmSync(DIR, { recursive: true, force: true });
});

const saysWhich = (needle: string) => expect(logged.some((l) => l.includes(needle))).toBe(true);

describe('one damaged row costs one row', () => {
  it('telemetry snapshots and suggestions', () => {
    const snap = getDb().prepare('INSERT INTO telemetry_snapshots (id, scanned_at, project_path, signals, detected_patterns) VALUES (?, ?, ?, ?, ?)');
    snap.run('s1', '2026-01-01T00:00:00.000Z', '', '{}', '[]');
    snap.run('s2', '2026-01-02T00:00:00.000Z', '', '{bad', 'null');
    expect(telemetry.getSnapshotHistory(10).map((s) => [s.id, s.detectedPatterns])).toEqual([['s2', []], ['s1', []]]);
    expect(telemetry.getTelemetryStats().detectedPatterns).toEqual([]);

    const sug = getDb().prepare('INSERT INTO genre_suggestions (id, sub_genre, label, patterns, proposed_changes) VALUES (?, ?, ?, ?, ?)');
    sug.run('g1', 'soulslike', 'Soulslike', '[]', '{"prioritize":["a"],"deprioritize":[],"add":[]}');
    sug.run('g2', 'looter', 'Looter', '[', '{');
    const all = telemetry.getAllSuggestions();
    expect(all).toHaveLength(2);
    expect(all.find((s) => s.id === 'g2')).toMatchObject({ patterns: [], proposedChanges: { prioritize: [], deprioritize: [], add: [] } });
    saysWhich('genre_suggestions g2');
  });

  it('AI test scenarios: the damaged one is an error, never an empty test that could pass', () => {
    const suite = aiTesting.createSuite({ name: 'S', description: '', targetClass: 'A' });
    const mk = (name: string) => aiTesting.createScenario({ suiteId: suite.id, name, description: '', stimuli: [], expectedActions: [] })!;
    const good = mk('good');
    const bad = mk('bad');
    getDb().prepare("UPDATE ai_test_scenarios SET stimuli = '[{', status = 'passed' WHERE id = ?").run(bad.id);
    const scenarios = aiTesting.getSuite(suite.id)!.scenarios;
    expect(scenarios.map((s) => s.id)).toEqual([good.id, bad.id]);
    expect(scenarios[1]).toMatchObject({ status: 'error', stimuli: [], lastRunOutput: expect.stringContaining('can not be read') });
    expect(scenarios[0].status).toBe('draft');
  });

  it('visual checks, zone pins and crashes', () => {
    const v = visual.recordVisualVerification({ moduleId: 'm', itemId: 'i', screenshotPath: 'a.png', verdict: 'pass', anyEmpty: false, elements: ['bar'], notes: '' });
    getDb().prepare("UPDATE visual_verifications SET elements = '\"bar\"' WHERE id = ?").run(v.id);
    expect(visual.listVisualVerifications('m')).toEqual([expect.objectContaining({ id: v.id, elements: [] })]);

    procgen.listZonePins();
    getDb().prepare("INSERT INTO zone_graph_pins (seed, params, zone_count, topology) VALUES (1, '{', 3, 'hub')").run();
    expect(procgen.listZonePins()).toHaveLength(1);

    crash.ensureCrashHistoryTable();
    getDb().prepare(`INSERT INTO crash_history (crash_id, fingerprint, crash_type, severity, error_message, callstack_json, first_seen_at, last_seen_at)
      VALUES ('c1', 'f1', 'nullptr_deref', 'high', 'boom', 'null', '2026-01-01', '2026-01-01')`).run();
    expect(crash.listCrashHistory()).toEqual([expect.objectContaining({ report: expect.objectContaining({ callstack: [], culpritFrame: null }) })]);
  });

  it('intake proposals, project rules and catalog entities', () => {
    intake.insertProposals('gtai', 'r1', [{ id: 'p1', kind: 'rule', sourceSection: 'one' }, { id: 'p2', kind: 'rule', sourceSection: 'two' }]);
    getDb().prepare("UPDATE game_intake_proposals SET payload_json = '{' WHERE id = 'r1:p2'").run();
    expect(intake.listProposals('gtai').map((p) => [p.id, p.sourceSection])).toEqual([['r1:p1', 'one'], ['r1:p2', 'two']]);
    expect(intake.decideProposal('gtai', 'r1:p2', 'accept', [])).toMatchObject({ ok: false });

    const before = rules.listRules().length;
    const victim = rules.listRules()[0].id;
    getDb().prepare("UPDATE project_rules SET refs = '[' WHERE id = ?").run(victim);
    expect(rules.listRules()).toHaveLength(before);
    expect(rules.listRules().find((r) => r.id === victim)!.refs).toEqual([]);
    saysWhich(`project_rules ${victim}`);

    catalog.upsertEntity({ catalogId: 'probe', entityId: 'e1', source: 'user', entity: { id: 'e1', catalogId: 'probe', name: 'E', categoryPath: [], tags: [], lifecycle: 'planned' } });
    getDb().prepare("UPDATE catalog_entities SET data = 'null' WHERE catalog_id = 'probe'").run();
    expect(catalog.listEntities('probe')[0].entity).toMatchObject({ id: 'e1', name: 'e1', tags: [] });
  });
});
