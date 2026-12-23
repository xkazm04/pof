// node --test games/gtai/night/night.test.mjs - the pure parts of the night runner, plus an init/status smoke.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { holdForReserve, laneHealth, lastActivity, readControl, runnerStart, scheduleWith, stopNow, stopRequested, writeControl } from './control.mjs';
import { CODEX_DEFAULT_MODEL, claudeErrors, codexArgs, parseCodexEvents, apiKeyFromText, backupKeyFromText, backupKey2FromText, buildPrompt, checkPaths, classifyFailure, createBilling, nextAt, parseConfig, phaseAt, planTimes, queueEmpty, requestsFor, resetAt, ts } from './lib.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve('C:/night-root');
const at = (h, m, day = 2) => new Date(2026, 10, day, h, m, 0, 0);
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'night-test-'));

// ---------------------------------------------------------------- config
test('config: the documented example parses, paths resolve against root, defaults fill in', () => {
  const c = parseConfig(JSON.stringify({ lanes: [{ id: 'visual-engine', cwd: 'C:/wt/n-visual', brief: 'briefs/visual-engine.md', model: 'claude-opus-5-5', effort: 'high', addDirs: ['C:/masters'] }], common: 'briefs/common.md' }), ROOT);
  assert.deepEqual(c.errors, []);
  const l = c.lanes[0];
  assert.equal(l.brief, path.join(ROOT, 'briefs', 'visual-engine.md'));
  assert.equal(l.cwd, path.resolve('C:/wt/n-visual'));
  assert.deepEqual(l.addDirs, [path.resolve('C:/masters')]);
  assert.equal(l.writeClaudeMd, false);
  assert.equal(l.evidence, 'evidence');
  assert.equal(c.common, path.join(ROOT, 'briefs', 'common.md'));
});

test('config: the init template (no lanes) is valid', () => {
  assert.deepEqual(parseConfig('{"common":"briefs/common.md","lanes":[]}', ROOT).errors, []);
});

test('config: bad JSON, missing fields, typos, duplicates and bad types are all reported', () => {
  assert.match(parseConfig('{lanes', ROOT).errors[0], /not valid JSON/);
  assert.match(parseConfig('{"lanes":{}}', ROOT).errors.join(), /"lanes" must be an array/);
  const errs = parseConfig(JSON.stringify({ lanez: [], lanes: [
    { id: 'a', cwd: 'x', brief: 'b', writeClaudeMD: true },
    { id: 'a', cwd: 'x', brief: 'b' },
    { id: 'Bad Id', brief: 'b', effort: 'extreme', addDirs: 'C:/x', writeClaudeMd: 'yes', iterMin: 1 },
  ] }), ROOT).errors.join('\n');
  for (const re of [/unknown top-level key "lanez"/, /unknown key "writeClaudeMD"/, /duplicate id/, /"id" must match/, /"cwd" is required/,
    /"effort" must be one of/, /"addDirs" must be an array/, /"writeClaudeMd" must be true or false/, /"iterMin" must be a number/]) assert.match(errs, re);
});

test('config: checkPaths names a missing cwd, brief and common file', () => {
  const c = parseConfig(JSON.stringify({ common: 'c.md', lanes: [{ id: 'a', cwd: 'C:/nope', brief: 'b.md' }] }), ROOT);
  const errs = checkPaths(c, () => false).join('\n');
  assert.match(errs, /lane "a": cwd does not exist/);
  assert.match(errs, /lane "a": brief not found/);
  assert.match(errs, /common brief not found/);
  assert.deepEqual(checkPaths(c, () => true), []);
});

// ---------------------------------------------------------------- phase clock
test('clock: nextAt is strictly after, rolls to tomorrow, rejects bad times', () => {
  assert.equal(nextAt('09:00', at(22, 0)).getTime(), at(9, 0, 3).getTime());
  assert.equal(nextAt('23:30', at(22, 0)).getTime(), at(23, 30).getTime());
  assert.equal(nextAt('22:00', at(22, 0)).getTime(), at(22, 0, 3).getTime());
  assert.throws(() => nextAt('25:00'), /bad time/);
  assert.throws(() => nextAt('9am'), /bad time/);
});

test('clock: an evening start plans tomorrow morning; a restart after freeze keeps today\'s freeze', () => {
  const t = planTimes({ until: '09:00', freeze: '07:30', reportAt: '08:15' }, at(22, 0));
  assert.deepEqual([t.freeze, t.report, t.until].map((d) => d.getTime()), [at(7, 30, 3), at(8, 15, 3), at(9, 0, 3)].map((d) => d.getTime()));
  const r = planTimes({}, at(7, 45, 3)); // supervisor restart past freeze
  assert.equal(r.freeze.getTime(), at(7, 30, 3).getTime());
  assert.equal(phaseAt(at(7, 45, 3).getTime(), r).phase, 'STABILIZE');
  assert.throws(() => planTimes({ until: '09:00', freeze: '08:30', reportAt: '08:00' }, at(22, 0)), /freeze <= report-at < until/);
});

test('clock: BUILD until freeze, STABILIZE until report-at, REPORT until 2 min before the deadline', () => {
  const t = planTimes({}, at(22, 0));
  assert.deepEqual(phaseAt(at(23, 0).getTime(), t), { phase: 'BUILD', boundary: t.freeze.getTime() });
  assert.deepEqual(phaseAt(at(7, 30, 3).getTime(), t), { phase: 'STABILIZE', boundary: t.report.getTime() });
  assert.deepEqual(phaseAt(at(8, 20, 3).getTime(), t), { phase: 'REPORT', boundary: t.until.getTime() - 120_000 });
});

// ---------------------------------------------------------------- prompt
test('prompt: common, brief, phase instruction and memory line, in that order', () => {
  const t = planTimes({}, at(22, 0));
  const p = buildPrompt({ laneId: 'visual-engine', n: 3, phase: 'BUILD', t, capAt: at(23, 30), now: at(22, 0), common: 'COMMON-RULES', brief: 'LANE-BRIEF' });
  assert.match(p, /lane "visual-engine", iteration 3, phase BUILD/);
  assert.match(p, new RegExp(`Freeze ${ts(t.freeze)}.*Deadline ${ts(t.until)}.*stopped at ${ts(at(23, 30))}`));
  const idx = ['COMMON-RULES', 'LANE-BRIEF', 'no "done" tonight', 'your memory is your JOURNAL.md (in the lane cwd) and git log; read them first'].map((s) => p.toLowerCase().indexOf(s.toLowerCase()));
  assert.ok(idx.every((i) => i >= 0), `all sections present: ${idx}`);
  assert.deepEqual([...idx].sort((a, b) => a - b), idx);
  assert.match(p, /Commit as you go/);
});

test('prompt: STABILIZE and REPORT instructions; empty common is omitted', () => {
  const t = planTimes({}, at(22, 0));
  const base = { laneId: 'a', n: 1, t, capAt: at(8, 0, 3), now: at(7, 40, 3), brief: 'B' };
  assert.match(buildPrompt({ ...base, phase: 'STABILIZE' }), /no new features.*keep the build green.*refresh the evidence/s);
  const rep = buildPrompt({ ...base, phase: 'REPORT' });
  assert.match(rep, /Write REPORT\.md in the lane cwd/);
  assert.doesNotMatch(rep, /Common rules/);
});

// ---------------------------------------------------------------- billing
const mkBilling = (o = {}) => { let now = o.now ?? at(22, 0).getTime(); const dir = tmp(); const b = createBilling({ file: path.join(dir, 'billing.json'), key: 'sk-test', now: () => now, ...o.opts }); return { b, dir, tick: (ms) => { now += ms; }, now: () => now }; };

test('billing: api-first picks api, then the subscription when api is blocked, then nothing', () => {
  const { b, tick } = mkBilling();
  assert.equal(b.pick(), 'api');
  b.block('api', at(22, 45).getTime(), 'credit balance is too low');
  assert.equal(b.pick(), 'subscription');
  b.block('subscription', at(23, 0).getTime(), 'usage limit');
  assert.equal(b.pick(), null);
  assert.equal(b.nextFree(), at(22, 45).getTime());
  tick(46 * 60_000); // past the api re-probe
  assert.equal(b.pick(), 'api');
});

test('billing: blocks persist in billing.json and are re-read (a --reset in another process unblocks)', () => {
  const { b, dir, now } = mkBilling();
  b.block('api', now() + 3_600_000, 'invalid x-api-key');
  const saved = JSON.parse(fs.readFileSync(path.join(dir, 'billing.json'), 'utf8'));
  assert.equal(saved.blocked.api, now() + 3_600_000);
  assert.match(saved.reasons.api, /invalid x-api-key/);
  const other = createBilling({ file: path.join(dir, 'billing.json'), key: 'sk-test', now });
  other.sync(); other.blocked.api = 0; other.save();
  assert.equal(b.pick(), 'api');
  assert.doesNotMatch(fs.readFileSync(path.join(dir, 'billing.json'), 'utf8'), /sk-test/, 'the key is never written');
});

test('billing: no key or --billing subscription means subscription only; env never leaks a shell key', () => {
  const { b } = mkBilling({ opts: { key: null } });
  assert.equal(b.pick(), 'subscription');
  const { b: s } = mkBilling({ opts: { want: 'subscription' } });
  assert.deepEqual(s.order(), ['subscription']);
  const e = s.env({ ANTHROPIC_API_KEY: 'shell', ANTHROPIC_AUTH_TOKEN: 't', PATH: 'p' }, 'subscription');
  assert.deepEqual(e, { PATH: 'p' });
  assert.equal(s.env({}, 'api').ANTHROPIC_API_KEY, 'sk-test');
});

test('billing: the legacy {exhausted, at} file blocks api for the re-probe window', () => {
  const { b, dir, now } = mkBilling();
  fs.writeFileSync(path.join(dir, 'billing.json'), JSON.stringify({ exhausted: true, at: new Date(now()).toISOString() }));
  assert.equal(b.pick(), 'subscription');
});

test('billing: failure classification uses the error surface; drained only on api; resets are honoured', () => {
  const now = at(22, 0).getTime();
  assert.equal(classifyFailure({ mode: 'api', timedOut: false, errSurface: 'API Error: credit balance is too low', nowMs: now }).drained, true);
  assert.equal(classifyFailure({ mode: 'subscription', timedOut: false, errSurface: 'credit balance is too low' }).drained, false);
  const lim = classifyFailure({ mode: 'subscription', timedOut: false, errSurface: 'You hit your limit, resets 3am', nowMs: now });
  assert.equal(lim.limited, true);
  assert.equal(lim.resetAt, at(3, 0, 3).getTime() + 60_000);
  assert.equal(classifyFailure({ mode: 'api', timedOut: true, errSurface: '429 rate limit' }).limited, false, 'a timeout is not a limit');
  assert.equal(resetAt('Claude AI usage limit reached|1793000000', now), 1793000000 * 1000 + 60_000);
  assert.equal(resetAt('overloaded', now), now + 15 * 60_000);
});

test('claudeErrors reads the errors of a session, never the words of the agent or a file it read', () => {
  const line = (o) => JSON.stringify(o);
  const said = line({ type: 'assistant', message: { model: 'claude-opus-5-5', content: [{ type: 'text', text: 'The log says "API Error: 402"; next I build the boss Triage & Billing.' }] } });
  const read = line({ type: 'user', message: { content: [{ type: 'tool_result', content: 'if (/authentication_error/) // API Error: credit balance is too low' }] } });
  const retry = line({ type: 'system', subtype: 'api_retry', attempt: 1, error: 'rate_limit' });
  const done = line({ type: 'result', is_error: false, result: 'Handled the API Error: billing path.' });
  assert.equal(claudeErrors([said, read, retry, done].join('\n')), '');
  const synthetic = line({ type: 'assistant', message: { model: '<synthetic>', content: [{ type: 'text', text: 'API Error: 400 credit balance is too low' }] } });
  const failed = line({ type: 'result', is_error: true, result: 'Credit balance is too low' });
  assert.equal(claudeErrors([said, synthetic, failed].join('\n')), [synthetic, failed].join('\n'));
  assert.equal(claudeErrors('API Error: 529 overloaded'), 'API Error: 529 overloaded');
  assert.equal(classifyFailure({ mode: 'api', timedOut: false, errSurface: claudeErrors([said, synthetic].join('\n')) }).drained, true);
});

test('billing: .env key spellings', () => {
  assert.equal(apiKeyFromText('X=1\nANTHROPIC_API_KEY="sk-a"\n'), 'sk-a');
  assert.equal(apiKeyFromText('ANTRHOPIC_API_KEY=sk-b\r\n'), 'sk-b');
  assert.equal(apiKeyFromText('OTHER=1'), null);
});

// ---------------------------------------------------------------- smoke (no claude session is launched)
test('smoke: init into a temp root, status with no lanes, run refuses with exit 2, init is re-runnable', () => {
  const root = tmp();
  const node = (...a) => spawnSync(process.execPath, [path.join(HERE, 'night.mjs'), ...a, '--root', root, '--dotenv', path.join(root, 'no.env')], { encoding: 'utf8' });
  const i = node('init');
  assert.equal(i.status, 0, i.stderr);
  for (const f of ['night.json', 'billing.json', 'briefs', 'briefs/common.md', 'logs']) assert.ok(fs.existsSync(path.join(root, f)), f);
  const marker = JSON.parse(fs.readFileSync(path.join(root, '.poof-scratch.json'), 'utf8'));
  assert.deepEqual([marker.owner, marker.ttlDays], ['gtai', 14], 'init claims the runner root for scripts/storage/sweep.mjs');
  const s = node('status');
  assert.equal(s.status, 0, s.stderr);
  assert.match(s.stdout, /0 lane\(s\)/);
  assert.match(s.stdout, /subscription free/);
  const typo = node('billing', '--reset', 'ap1');
  assert.equal(typo.status, 2);
  assert.match(typo.stderr, /--reset ap1: no such billing path \(api\|api2\|api3\|subscription\|all\)/);
  assert.equal(node('billing', '--reset', 'api').status, 0);
  const r = node('run');
  assert.equal(r.status, 2);
  assert.match(r.stderr, /no lanes to run/);
  fs.writeFileSync(path.join(root, 'night.json'), JSON.stringify({ common: 'briefs/common.md', lanes: [{ id: 'ghost', cwd: path.join(root, 'nope'), brief: 'briefs/common.md' }] }));
  const g = node('run');
  assert.equal(g.status, 2);
  assert.match(g.stderr, /lane "ghost": cwd does not exist/);
  assert.match(node('init').stdout, /nothing overwritten/);
  assert.equal(node('report').status, 0);
  assert.match(fs.readFileSync(path.join(root, 'SCOREBOARD.md'), 'utf8'), /\| ghost \| 0 \|/);
});

test('the 5-hour subscription limit is a LIMIT that waits for its reset (2026-11-03: 2.5 h of 2-minute retries)', () => {
  const now = new Date(2026, 10, 3, 13, 12).getTime();
  const r = classifyFailure({ mode: 'subscription', timedOut: false, errSurface: "You've hit your 5-hour limit · resets 3:40pm (Europe/Prague)", nowMs: now });
  assert.equal(r.limited, true);
  assert.equal(new Date(r.resetAt).getHours(), 15);
  assert.equal(new Date(r.resetAt).getMinutes(), 41);
  assert.equal(classifyFailure({ mode: 'subscription', timedOut: false, errSurface: '"api_error":"usage_limit_reached"', nowMs: now }).limited, true);
});

test('billing: the backup key (ANTHROPIC_API_KEY_BACKUP) is a second paid path between the primary key and the subscription', () => {
  const { b, tick } = mkBilling({ opts: { key2: 'sk-backup' } });
  assert.deepEqual(b.order(), ['api', 'api2', 'api3', 'subscription']);
  assert.equal(b.usable('api3'), false, 'no third key: its path is skipped');
  assert.equal(b.pick(), 'api');
  b.block('api', at(22, 45).getTime(), 'credit balance is too low');
  assert.equal(b.pick(), 'api2', 'the backup key takes over when the primary drains');
  assert.equal(b.env({ ANTHROPIC_API_KEY: 'sk-shell' }, 'api2').ANTHROPIC_API_KEY, 'sk-backup');
  assert.equal(b.env({}, 'api').ANTHROPIC_API_KEY, 'sk-test');
  assert.equal(b.env({ ANTHROPIC_API_KEY: 'sk-shell' }, 'subscription').ANTHROPIC_API_KEY, undefined);
  b.block('api2', at(22, 50).getTime(), 'credit balance is too low');
  assert.equal(b.pick(), 'subscription');
  assert.equal(classifyFailure({ mode: 'api2', timedOut: false, errSurface: 'credit balance is too low' }).drained, true);
  tick(46 * 60_000);
  assert.equal(b.pick(), 'api', 'the primary is re-probed first');
  const { b: none } = mkBilling();
  assert.equal(none.usable('api2'), false, 'no backup key: the path is skipped');
});

test('billing: backup key spellings and that the primary never matches the backup line', () => {
  assert.equal(backupKeyFromText('ANTHROPIC_API_KEY_BACKUP=sk-c\n'), 'sk-c');
  assert.equal(backupKeyFromText('ANTRHOPIC_API_KEY_BACKUP="sk-d"'), 'sk-d');
  assert.equal(apiKeyFromText('ANTHROPIC_API_KEY_BACKUP=sk-c\n'), null);
  assert.equal(backupKeyFromText('ANTHROPIC_API_KEY=sk-a'), null);
});

test('billing: the third key (ANTHROPIC_API_KEY_BACKUP_2) is spent after the backup key and before the subscription', () => {
  const { b } = mkBilling({ opts: { key2: 'sk-backup', key3: 'sk-backup2' } });
  b.block('api', at(22, 45).getTime(), 'credit balance is too low');
  b.block('api2', at(22, 45).getTime(), 'credit balance is too low');
  assert.equal(b.pick(), 'api3');
  assert.equal(b.env({ ANTHROPIC_API_KEY: 'sk-shell' }, 'api3').ANTHROPIC_API_KEY, 'sk-backup2');
  assert.equal(classifyFailure({ mode: 'api3', timedOut: false, errSurface: 'credit balance is too low' }).drained, true);
  b.block('api3', at(22, 50).getTime(), 'credit balance is too low');
  assert.equal(b.pick(), 'subscription');
  assert.match(b.line(), /backup key 2 blocked until/);
  const env = ['ANTHROPIC_API_KEY=sk-a', 'ANTHROPIC_API_KEY_BACKUP=sk-b', 'ANTHROPIC_API_KEY_BACKUP_2=sk-c', ''].join(String.fromCharCode(10));
  assert.equal(apiKeyFromText(env), 'sk-a');
  assert.equal(backupKeyFromText(env), 'sk-b', 'the backup line never takes the _2 line');
  assert.equal(backupKey2FromText(env), 'sk-c');
  assert.equal(backupKey2FromText('ANTHROPIC_API_KEY_BACKUP=sk-b'), null);
});

// ---------------------------------------------------------------- queue-empty pause
test('queueEmpty reads only the newest entry', () => {
  assert.equal(queueEmpty('old\nQUEUE EMPTY stands\nNEXT: nothing'), true);
  const buried = ['QUEUE EMPTY', ...Array.from({ length: 20 }, (_, i) => `line ${i}`)].join('\n');
  assert.equal(queueEmpty(buried), false, 'an old entry does not pause the lane');
  assert.equal(queueEmpty(''), false);
});

test('requestsFor counts only requests naming this lane', () => {
  const j = 'REQUEST 3 -> assets: the dead\nREQUEST 1 to world: walls\nno request here for assets';
  assert.equal(requestsFor('assets', j), 1);
  assert.equal(requestsFor('world', j), 1);
  assert.equal(requestsFor('perf', j), 0);
  const near = 'REQUEST 4 -> art-ui: the menu frame\nREQUEST 5 -> `art`: a hat';
  assert.equal(requestsFor('art', near), 1);
  assert.equal(requestsFor('art-ui', near), 1);
});

test('control: stop is the whole night or named lanes; a damaged file stops nothing', () => {
  assert.equal(stopRequested({ stop: true }, 'x'), true);
  assert.equal(stopRequested({ stopLanes: ['a'] }, 'a'), true);
  assert.equal(stopRequested({ stopLanes: ['a'] }, 'b'), false);
  assert.equal(stopRequested({}, 'b'), false);
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'c.json'), '{broken');
  assert.deepEqual(readControl(path.join(dir, 'c.json')), {});
  assert.deepEqual(readControl(path.join(dir, 'absent.json')), {});
});

test('control: stop --now is only for a real stop', () => {
  assert.equal(stopNow({ stop: true, now: true }), true);
  assert.equal(stopNow({ stopLanes: ['a'], now: true }), true);
  assert.equal(stopNow({ now: true }), false);
  assert.equal(stopNow({ stop: true }), false);
});

test('control: writeControl merges and stamps', () => {
  const f = path.join(tmp(), 'c.json');
  writeControl(f, { until: '09:00' });
  const r = writeControl(f, { freeze: '07:00' });
  assert.equal(r.until, '09:00');
  assert.equal(r.freeze, '07:00');
  assert.ok(r.at);
});

test('schedule: a change moves only what it names; a bad value leaves the night alone', () => {
  const now = at(20, 0);
  const t = { until: at(9, 0, 3), freeze: at(7, 30, 3), report: at(8, 15, 3) };
  assert.deepEqual(scheduleWith(t, {}, now), { t, changed: false });
  const moved = scheduleWith(t, { freeze: '06:00', reportAt: '06:30' }, now);
  assert.equal(moved.changed, true);
  assert.equal(moved.t.freeze.getHours(), 6);
  assert.equal(moved.t.until.getTime(), t.until.getTime());
  assert.match(scheduleWith(t, { freeze: '08:30', reportAt: '08:00' }, now).error, /freeze <= report-at/);
  assert.match(scheduleWith(t, { freeze: '10:00' }, now).error, /already passed/, 'a freeze behind the clock would skip BUILD');
  assert.match(scheduleWith(t, { until: 'soon' }, now).error, /bad time/);
});

test('reserve: only a BUILD session near the freeze on the last open path is held', () => {
  const base = { phase: 'BUILD', nowMs: at(6, 0, 3).getTime(), freezeMs: at(7, 0, 3).getTime(), reserveMin: 90, open: ['subscription'] };
  assert.equal(holdForReserve(base), true);
  assert.equal(holdForReserve({ ...base, open: ['api', 'subscription'] }), false, 'more than one path is open');
  assert.equal(holdForReserve({ ...base, phase: 'STABILIZE' }), false, 'the freeze session may use it');
  assert.equal(holdForReserve({ ...base, phase: 'REPORT' }), false, 'the report session may use it');
  assert.equal(holdForReserve({ ...base, nowMs: at(5, 0, 3).getTime() }), false, 'too early to hold');
  assert.equal(holdForReserve({ ...base, reserveMin: 0 }), false, 'reserve off');
});

const healthy = { nowMs: 100 * 60_000, runnerStartMs: 10 * 60_000, finished: false, reported: false, iterations: 3, lastActivityMs: 95 * 60_000, quietMin: 75 };

test('health: a quiet loop and a launch that never started are the loud ones', () => {
  assert.equal(laneHealth(healthy).state, 'ok');
  assert.equal(laneHealth({ ...healthy, lastActivityMs: 0 }).state, 'silent');
  assert.match(laneHealth({ ...healthy, lastActivityMs: 0 }).why, /nothing written for 100 min/);
  assert.equal(laneHealth({ ...healthy, runnerStartMs: null }).state, 'never-started');
  assert.equal(laneHealth({ ...healthy, iterations: 0 }).state, 'never-started', 'no iteration 90 min after the launch');
  assert.equal(laneHealth({ ...healthy, iterations: 0, runnerStartMs: 95 * 60_000 }).state, 'starting');
});

test('health: a finished or reported lane is not silent, however quiet', () => {
  assert.equal(laneHealth({ ...healthy, lastActivityMs: 0, finished: true }).state, 'finished');
  assert.equal(laneHealth({ ...healthy, lastActivityMs: 0, reported: true }).state, 'reported');
});

test('runnerStart reads the newest run and whether it ended; lastActivity survives a missing dir', () => {
  const log = '[2026-11-09T19:00:00.000Z] run: billing api\n[2026-11-09T20:00:00.000Z] run: all lanes finished - next\n[2026-11-09T21:00:00.000Z] run: billing sub\n[2026-11-09T21:01:00.000Z] tools: iteration 1\n';
  const r = runnerStart(log);
  assert.equal(r.runnerStartMs, Date.parse('2026-11-09T21:00:00.000Z'));
  assert.equal(r.finished, false);
  assert.equal(runnerStart('nothing here').runnerStartMs, null);
  assert.equal(runnerStart('[2026-11-09T19:00:00.000Z] run: billing x\n[2026-11-09T19:00:01.000Z] run: all lanes finished').finished, true);
  assert.equal(lastActivity(path.join(tmp(), 'none')), 0);
});

test('retireControl moves an earlier night\'s control file aside and reports what it held', async () => {
  const { retireControl, readControl } = await import('./control.mjs');
  const fsm = await import('node:fs');
  const osm = await import('node:os');
  const pathm = await import('node:path');
  const dir = fsm.mkdtempSync(pathm.join(osm.tmpdir(), 'night-ctl-'));
  const file = pathm.join(dir, 'control.json');
  assert.equal(retireControl(file), null);
  fsm.writeFileSync(file, JSON.stringify({ stop: true }));
  assert.deepEqual(retireControl(file), { stop: true });
  assert.equal(fsm.existsSync(file), false);
  assert.deepEqual(readControl(pathm.join(dir, 'control.prev.json')), { stop: true });
  fsm.rmSync(dir, { recursive: true, force: true });
});

// ---------------------------------------------------------------- codex engine
test('config: "engine" is claude by default, codex when asked, and anything else is an error', () => {
  const lane = (extra) => parseConfig(JSON.stringify({ lanes: [{ id: 'a', cwd: 'C:/wt/a', brief: 'briefs/a.md', ...extra }] }), ROOT);
  assert.deepEqual(lane({}).errors, []);
  assert.equal(lane({}).lanes[0].engine, 'claude');
  assert.equal(lane({ engine: 'claude' }).lanes[0].engine, 'claude');
  const c = lane({ engine: 'codex', model: 'gpt-6.2-astra', effort: 'xhigh' });
  assert.deepEqual(c.errors, []);
  assert.equal(c.lanes[0].engine, 'codex');
  for (const bad of ['gemini', 'Codex', 7, true]) assert.match(lane({ engine: bad }).errors.join('\n'), /"engine" must be claude\|codex/);
});

test('codex: the exec argv carries model, effort, sandbox, cwd and one --add-dir per folder; the prompt is stdin', () => {
  assert.equal(CODEX_DEFAULT_MODEL, 'gpt-6.2-astra');
  assert.deepEqual(codexArgs({ model: 'gpt-6.2-sol', effort: 'low', cwd: 'C:/wt/a', addDirs: ['C:/m 1', 'C:/m2'] }),
    ['exec', '--json', '--skip-git-repo-check', '-m', 'gpt-6.2-sol', '-c', 'model_reasoning_effort="low"', '-s', 'danger-full-access', '-C', 'C:/wt/a', '--add-dir', 'C:/m 1', '--add-dir', 'C:/m2', '-']);
  assert.equal(codexArgs({ model: 'm', effort: 'high', cwd: 'C:/wt/a' }).at(-1), '-');
});

// Event lines captured from codex-cli 0.170.0 (`codex exec --json`, 2026-11-18).
const CODEX_OK = [
  '{"type":"thread.started","thread_id":"01a1ef7b-a632-7ce0-b762-2c151fd8faca"}',
  '{"type":"turn.started"}',
  '{"type":"item.completed","item":{"id":"item_0","type":"agent_message","text":"ok"}}',
  '{"type":"turn.completed","usage":{"input_tokens":18947,"cached_input_tokens":14976,"cache_write_input_tokens":0,"output_tokens":5,"reasoning_output_tokens":0}}',
].join('\n');
const CODEX_BAD_MODEL = [
  '{"type":"thread.started","thread_id":"01a1ef7c-36f6-75f0-b9db-47fc19c6e345"}',
  '{"type":"item.completed","item":{"id":"item_0","type":"error","message":"Model metadata for `no-such-model-xyz` not found. Defaulting to fallback metadata; this can degrade performance and cause issues."}}',
  '{"type":"turn.started"}',
  '{"type":"error","message":"The \'no-such-model-xyz\' model is not supported when using Codex with a ChatGPT account."}',
  '{"type":"turn.failed","error":{"message":"The \'no-such-model-xyz\' model is not supported when using Codex with a ChatGPT account."}}',
].join('\n');

test('codex: usage is read from turn.completed; total = input + output; CRLF and partial lines are tolerated', () => {
  const r = parseCodexEvents(CODEX_OK);
  assert.deepEqual(r.tokens, { input: 18947, cachedInput: 14976, output: 5, total: 18952 });
  assert.deepEqual(r.errors, []);
  assert.equal(r.failed, false);
  assert.deepEqual(parseCodexEvents(`${CODEX_OK.replace(/\n/g, '\r\n')}\r\n{"type":"turn.comp`).tokens, r.tokens);
  assert.deepEqual(parseCodexEvents(`${CODEX_OK}\n${CODEX_OK}`).tokens, { input: 37894, cachedInput: 29952, output: 10, total: 37904 });
});

test('codex: no usage is null tokens; turn.failed is a failure with its message once; an item of type error is a warning', () => {
  const r = parseCodexEvents(CODEX_BAD_MODEL);
  assert.equal(r.tokens, null);
  assert.equal(r.failed, true);
  assert.deepEqual(r.errors, ['The \'no-such-model-xyz\' model is not supported when using Codex with a ChatGPT account.']);
  assert.deepEqual(parseCodexEvents(''), { tokens: null, errors: [], failed: false });
  assert.deepEqual(parseCodexEvents(undefined), { tokens: null, errors: [], failed: false });
  // A retry notice before a turn that still completes does not fail the run; an agent message quoting an event is not one.
  const retried = parseCodexEvents(`{"type":"error","message":"Reconnecting... 1/5"}\n${CODEX_OK}`);
  assert.equal(retried.failed, false);
  assert.equal(retried.tokens.total, 18952);
  assert.equal(parseCodexEvents('{"type":"item.completed","item":{"type":"agent_message","text":"{\\"type\\":\\"turn.failed\\"}"}}').failed, false);
});

test('codex: a usage limit on a codex run is LIMITED, never DRAINED, so no Anthropic path is blocked', () => {
  const now = at(1, 0).getTime();
  const c = classifyFailure({ mode: 'codex', timedOut: false, errSurface: 'You\'ve hit your usage limit. Upgrade to Pro or try again later. 402 billing', nowMs: now });
  assert.equal(c.drained, false);
  assert.equal(c.limited, true);
  assert.equal(classifyFailure({ mode: 'codex', timedOut: false, errSurface: '', nowMs: now }).limited, false);
});
