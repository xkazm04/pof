/**
 * The checks a game runs on itself, on its plan and in its room Tech, read from the game's own folder: a real git repo with
 * result files beside the other output of its tools. Until 2026-12-28 no page showed them, so a failing one was silent.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';
import { summarize } from '@/components/floor/plan/summary';
import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import { buildL0 } from '@/lib/floor/read/l0';
import { techArea } from '@/lib/floor/read/l0/techArea';
import { buildL1 } from '@/lib/floor/read/l1';
import { FloorL0Schema, FloorL1Schema, type FloorL1 } from '@/lib/floor/types';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { readGameChecks } from '@/lib/games/evidence/gameChecks';

let root: string, db: Database.Database;
const git = (...args: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', '-c', 'commit.gpgsign=false', ...args], { cwd: root, encoding: 'utf8' }).trim();
const commit = (message = 'more') => { git('commit', '-q', '--allow-empty', '-m', message); return git('rev-parse', 'HEAD'); };
const write = (name: string, body: unknown, dir = 'build/evidence') => {
  fs.mkdirSync(path.join(root, dir), { recursive: true });
  fs.writeFileSync(path.join(root, dir, `${name}.json`), typeof body === 'string' ? body : JSON.stringify(body));
};
const result = (kind: string, at: string, over: object = {}) => ({
  schema: 'pof.evidence/1', kind, gameId: 'gtai', commit: at, builtAt: '2026-12-18T09:00:00.000Z', engine: { kind: 'web' }, status: 'pass', summary: `${kind} is fine`,
  // Until 2027-01-01 a pass without counts passed here; it is unverifiable now.
  counts: { passed: 4, failed: 0, skipped: 0 }, ...over,
});
const game = (): FloorGame => {
  const g = floorGame('gtai', { db, now: new Date('2026-12-28T10:00:00.000Z'), root, snapshot: null });
  if (!g.ok) throw new Error('no game');
  return g.data;
};
const room = (): FloorL1 | null => { const l1 = buildL1(game(), 'tech'); return l1 ? FloorL1Schema.parse(l1) : null; };
const lines = () => (room()?.checks?.items ?? []).map((c) => [c.label, c.result, c.on, c.behind]);
const tile = () => FloorL0Schema.parse(buildL0(game())).areas.find((a) => a.id === 'tech');

beforeEach(() => {
  root = makeTempDir('pof-own-checks-');
  git('init', '-q');
  db = new Database(':memory:');
  ensureStatusTables(db);
});
afterEach(() => { db.close(); });

describe('the checks a game runs on itself', () => {
  it('stand in the room Tech, worst first, each with the version of the game it ran on', () => {
    const old = commit(); commit(); const now = commit();
    write('lint', result('lint', now));
    write('unit-tests', result('unit-tests', old, { counts: { passed: 8068, failed: 0, skipped: 3 } }));
    write('bench', result('bench', old, { status: 'fail', summary: 'drive48 timed out' }));
    write('export-audit', { ...result('export-audit', now.slice(0, 9)), schema: 'pof.godot-evidence/1', engine: undefined, godotVersion: '4.7.2' });
    expect(lines()).toEqual([['Bench', 'failed', 'older', 2], ['Unit tests', 'passed', 'older', 2], ['Export audit', 'passed', 'now', undefined], ['Lint', 'passed', 'now', undefined]]);
    expect(room()?.checks?.items[0]).toMatchObject({ said: 'drive48 timed out', file: 'build/evidence/bench.json', commit: old.slice(0, 7), at: '2026-12-18T09:00:00.000Z' });
  });

  it('are counted on the tile: a failure fails, and an older pass is not a pass', () => {
    const old = commit(), now = commit();
    write('lint', result('lint', now));
    write('bench', result('bench', old, { status: 'fail' }));
    write('unit-tests', result('unit-tests', old));
    expect(tile()?.metrics.map((m) => [m.label, m.value])).toEqual([['Bench', 'fail'], ['Unit tests', 'passed before'], ['Lint', 'pass'], ['did not run on the game as it is now, 1 of them failed', 2]]);
    const s = summarize(tile()!, undefined);
    expect([s.valueText, s.unit, s.sub]).toEqual(['3', 'checks', '1 check fails \u00b7 1 of 3 passed \u00b7 1 passed before, may not now']);
    expect(s.progress).toMatchObject({ done: 1, todo: 1, unknown: 1 });
  });

  it('that say pass but count a failure have failed', () => {
    write('selftest', result('selftest', commit(), { counts: { passed: 15, failed: 3, skipped: 0 } }));
    expect(lines()).toEqual([['Selftest', 'failed', 'now', undefined]]);
    commit();
    expect(tile()?.metrics.map((m) => m.label)).toEqual(['Selftest', 'did not run on the game as it is now and failed']);
  });

  it('that say pass and counted nothing, or do not say what, are unverifiable and no pass', () => {
    const now = commit();
    write('lint', result('lint', now));
    write('bench', result('bench', now, { counts: undefined }));
    write('unit-tests', result('unit-tests', now, { counts: { passed: 0, failed: 0, skipped: 12 } }));
    expect(lines()).toEqual([['Bench', 'unverifiable', 'now', undefined], ['Unit tests', 'unverifiable', 'now', undefined], ['Lint', 'passed', 'now', undefined]]);
    expect(room()!.checks!.items.map((c) => c.why)).toEqual(['The result does not say what it counted, so it shows no pass.', 'The result counted nothing, so it shows no pass.', undefined]);
    expect(tile()?.metrics.map((m) => [m.label, m.value])).toEqual([['Bench', 'unverifiable'], ['Unit tests', 'unverifiable'], ['Lint', 'pass']]);
    const s = summarize(tile()!, undefined);
    expect(s.sub).toBe('1 of 3 passed \u00b7 2 unverifiable');
    expect(s.progress).toMatchObject({ done: 1, todo: 0, unknown: 2 });
  });

  it('leave the other output of the game\u2019s tools alone, and name a result that can not be read', () => {
    const now = commit();
    write('telemetry', { rows: [1, 2] });
    write('notes', '{ broken');
    write('lint', result('lint', now, { gameId: 'someone-else' }));
    write('parity', `${JSON.stringify(result('parity', now)).slice(0, -9)}`);
    write('unit-tests', result('unit-tests', now));
    expect(lines()).toEqual([['Lint', undefined, undefined, undefined], ['Parity', undefined, undefined, undefined], ['Unit tests', 'passed', 'now', undefined]]);
    const [lint, parity] = room()!.checks!.items;
    expect(lint.why).toMatch(/^gameId someone-else, expected /);
    expect(parity.why).toMatch(/JSON/);
    // A reason is for a person: it does not repeat where the folder lies on this disk.
    expect(`${lint.why}${parity.why}`).not.toContain(path.basename(root));
    expect(tile()).toMatchObject({ state: 'measured', damage: 'The results of 2 checks can not be read: Lint, Parity.' });
  });

  it('say when nobody can tell which version they ran on, and when it is not in the history', () => {
    const now = commit(), main = git('rev-parse', '--abbrev-ref', 'HEAD');
    git('checkout', '-q', '--orphan', 'side'); const side = commit('on its own'); git('checkout', '-q', main);
    expect(git('rev-parse', 'HEAD')).toBe(now);
    write('bench', result('bench', side));
    write('lint', result('lint', 'c'.repeat(40)));
    expect(lines()).toEqual([['Bench', 'passed', 'elsewhere', undefined], ['Lint', 'passed', 'unknown', undefined]]);
    expect(tile()?.metrics.map((m) => m.label)).toEqual(['Bench', 'Lint', 'did not run on the game as it is now', 'ran on a version Poof can not tell']);
    expect(summarize(tile()!, undefined).sub).toBe('2 passed before, may not now');
  });

  it('ask git again when it gave no answer, and do not wait for it twice in one read', () => {
    const old = commit(), head = commit();
    for (const kind of ['bench', 'lint']) write(kind, result(kind, old));
    let asked = 0, told = 0;
    const slow = { headOf: () => head, count: () => { asked++; throw new Error('ended'); }, unanswered: () => { told++; } };
    expect(readGameChecks(root, ['gtai'], slow).map((c) => c.on)).toEqual(['unknown', 'unknown']);
    expect([asked, told]).toEqual([1, 1]);
    expect(readGameChecks(root, ['gtai'], { headOf: () => head }).map((c) => [c.on, c.behind])).toEqual([['older', 1], ['older', 1]]);
  });

  it('are not read through a link that leads out of the game', () => {
    const now = commit(), outside = makeTempDir('pof-own-checks-out-');
    fs.writeFileSync(path.join(outside, 'lint.json'), JSON.stringify(result('lint', now)));
    fs.mkdirSync(path.join(root, 'build'));
    fs.symlinkSync(outside, path.join(root, 'build', 'evidence'), 'junction');
    expect(room()).toBeNull();
  });

  it('are read from the folder the game names, with the id the game has there', () => {
    const now = commit();
    fs.writeFileSync(path.join(root, 'pof.game.json'), JSON.stringify({ format: 'pof.game/1', id: 'fog-game', title: 'Fog', engine: { kind: 'other', name: 'Bevy' }, evidenceDir: 'out/checks' }));
    write('lint', result('lint', now, { gameId: 'fog-game' }), 'out/checks');
    write('bench', result('bench', now));
    expect(lines()).toEqual([['Lint', 'passed', 'now', undefined]]);
  });

  it('show nothing where there are none: no page, no figure, and never a zero', () => {
    commit();
    const none = [null, 'no-source', []];
    expect([room(), tile()?.state, tile()?.metrics]).toEqual(none);
    write('telemetry', { rows: [] });
    expect([room(), tile()?.state, tile()?.metrics]).toEqual(none);
  });

  it('stand for a reported pass or fail of the same name, which is counted once', () => {
    write('selftest', result('selftest', commit(), { status: 'fail' }));
    const reported = [{ label: 'Selftest', kind: 'quality', value: 'pass' }, { label: 'Frames', kind: 'perf', value: 60, unit: 'fps' }] as Parameters<typeof techArea>[1];
    expect(techArea(game(), reported, (v) => v as number)?.metrics.map((m) => [m.label, m.value])).toEqual([['Frames', 60], ['Selftest', 'fail']]);
  });
});
