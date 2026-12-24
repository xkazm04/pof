/**
 * The council as the owner sees it, with FAKE seats and a fake CLI probe (no model and no real CLI is ever started):
 * what is refused before a start, an error with a file on disk, a restart, a blind run's words, the Hall's list, the
 * facts read before a start, and that stopping one run leaves another's process alone.
 */
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runChild } from '@pof-std/bridge';
import { cancelRun, configureCouncilRunner, getRun, runPids, startRun, tryStartRun, waitForRun } from '@/lib/council/runner';
import { getCouncilDb, insertRun } from '@/lib/council/councilDb';
import { configureCliProbe, readStatus } from '@/lib/council/cliStatus';
import { councilFacts } from '@/lib/council/facts';
import { claudeSeat } from '@/lib/council/seats/claude';
import { codexSeat } from '@/lib/council/seats/codex';
import { COUNCIL_PRESETS, seatsFrom } from '@/lib/council/presets';
import { gameFolderOf } from '@/lib/council/runGame';
import { buildCouncil, COUNCIL_ENDED_SHOWN } from '@/lib/floor/read/hall/council';
import type { FloorGame } from '@/lib/floor/read/game';
import { subscribeStatus } from '@/lib/game-status/events';
import { fileAreaRoot } from '@/lib/council/area';
import type { SeatAdapter, SeatContext } from '@/lib/council/seats/types';
import type { CouncilRun, CouncilRunInput, Seat } from '@/lib/council/types';

const AREA = fileAreaRoot();
const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'council-owner-'));
const TAG = `own${process.pid}${Date.now().toString(36)}`;
const SEATS: Seat[] = seatsFrom([
  { cli: 'claude', model: 'fake-claude-1', effort: 'high', label: 'Fake Claude high' },
  { cli: 'codex', model: 'fake-codex-2', effort: 'xhigh', label: 'Fake Codex xhigh' },
]);
const made: string[] = [];
let n = 0;
const game = () => { const g = `${TAG}-${++n}`; made.push(path.join(AREA, g)); return g; };
const dirOf = (g: string) => path.join(AREA, g, 'explore', `x${++n}`);
const input = (g: string, over: Partial<CouncilRunInput> = {}): CouncilRunInput =>
  ({ mode: 'attempts', brief: { prompt: 'Name the hero.', kind: 'text' }, seats: SEATS, origin: 'mcp', outDir: dirOf(g), ...over });
const configure = (run: SeatAdapter['run']) => configureCouncilRunner({ adapters: { claude: { run }, codex: { run } }, areaRoot: AREA, refRoots: () => [], slotDir: path.join(BASE, 'slots') });

/** A run row as a finished or orphaned run leaves it, without starting anything. */
function stored(g: string, over: Partial<CouncilRun> & { usage?: ({ inputTokens?: number; outputTokens?: number } | undefined)[] } = {}): CouncilRun {
  const id = `cr-${TAG}-${++n}`;
  const { usage, ...rest } = over;
  const run: CouncilRun = {
    id, mode: 'attempts', brief: { prompt: 'Draw it.', kind: 'text' }, seats: SEATS, blind: false, origin: 'mcp', outDir: dirOf(g), state: 'done',
    createdAt: new Date(Date.now() - 60_000 + n).toISOString(),
    outputs: SEATS.map((s, i) => ({ id: `${id}-${s.id}`, runId: id, seatId: s.id, label: 'AB'[i], state: 'done' as const, kind: 'text' as const })),
    ...rest,
  };
  insertRun(run);
  usage?.forEach((u, i) => { if (u) getCouncilDb().prepare('UPDATE council_outputs SET usage = ?, started_at = ? WHERE id = ?').run(JSON.stringify(u), run.createdAt, run.outputs[i].id); });
  return run;
}

const floorOf = (g: string): FloorGame => ({ id: g, dataIds: [g], db: getCouncilDb(), now: new Date(), root: null, snapshot: null } as unknown as FloorGame);
const listed = (g: string) => buildCouncil(floorOf(g)).operations.filter((o) => (o as unknown as { council: { noGame?: boolean } }).council.noGame !== true);
const viewOf = (o: unknown) => (o as { council: Record<string, unknown> & { seats: Record<string, unknown>[] } }).council;

beforeEach(() => configure(async (seat) => ({ ok: true, text: `${seat.id} answers` })));
afterEach(() => configureCliProbe());
afterAll(() => {
  configureCouncilRunner({});
  for (const d of [...made, BASE]) fs.rmSync(d, { recursive: true, force: true });
});

describe('what is refused before anything starts', () => {
  it('an image brief with a claude seat, which can not make images', () => {
    const r = tryStartRun(input(game(), { brief: { prompt: 'A door.', kind: 'image' } }));
    expect(r.ok ? '' : r.error).toMatch(/claude seat cannot make images/);
  });

  it('a folder a run already had, or one where a seat folder holds files', async () => {
    const g = game();
    const first = input(g);
    await waitForRun(startRun(first).id);
    const again = tryStartRun(first);
    expect(again.ok ? '' : again.error).toMatch(/already used/);
    const left = dirOf(g);
    fs.mkdirSync(path.join(left, 's1'), { recursive: true });
    fs.writeFileSync(path.join(left, 's1', 'index.html'), 'old');
    const old = tryStartRun(input(g, { outDir: left }));
    expect(old.ok ? '' : old.error).toMatch(/already used/);
  });
});

/** A fake CLI: a script on disk that writes `file` into its working folder and ends as told. */
function fakeCli(name: string, file: string, out: string, code: number): string {
  const js = path.join(BASE, `${name}.cjs`);
  fs.writeFileSync(js, `require('fs').writeFileSync(${JSON.stringify(file)}, 'x'); process.stdout.write(${JSON.stringify(out)}); process.exitCode = ${code};`);
  const bin = path.join(BASE, process.platform === 'win32' ? `${name}.cmd` : name);
  fs.writeFileSync(bin, process.platform === 'win32' ? `@"${process.execPath}" "${js}" %*\r\n` : `#!/bin/sh\nexec "${process.execPath}" "${js}" "$@"\n`, { mode: 0o755 });
  return bin;
}

describe('a CLI that ends in an error after writing its file', () => {
  it.each([
    ['claude', () => claudeSeat(fakeCli('fc', 'index.html', '{"type":"result","subtype":"error_max_turns","is_error":true}\n', 1)), /claude ended in an error after writing index\.html.*error_max_turns/],
    ['codex', () => codexSeat(fakeCli('fx', 'index.html', '', 2)), /codex ended in an error after writing index\.html \(exit 2\)/],
  ] as const)('%s: the seat is told as failed, and the page is kept as unfinished', async (cli, adapter, error) => {
    const a = adapter();
    configureCouncilRunner({ adapters: { [cli]: a }, areaRoot: AREA, refRoots: () => [], slotDir: path.join(BASE, 'slots') });
    const run = (await waitForRun(startRun(input(game(), { brief: { prompt: 'A page.', kind: 'spike' }, seats: [{ id: 's1', cli, model: 'fake-1', label: 'F' }] })).id)) as CouncilRun;
    expect(run.outputs[0]).toMatchObject({ state: 'failed', partial: true, files: ['s1/index.html'] });
    expect(run.outputs[0].error).toMatch(error);
    expect(run.state).toBe('failed');
  });
});

describe('a restart', () => {
  it('keeps what an open seat had written, as unfinished', () => {
    const g = game();
    const run = stored(g, {
      state: 'running', brief: { prompt: 'p', kind: 'spike' },
      outputs: ['s1', 's2'].map((s, i) => ({ id: `${TAG}-o${s}`, runId: '', seatId: s, label: 'AB'[i], state: 'running' as const, kind: 'spike' as const })),
    });
    getCouncilDb().prepare('UPDATE council_outputs SET run_id = ? WHERE id IN (?, ?)').run(run.id, `${TAG}-os1`, `${TAG}-os2`);
    fs.mkdirSync(path.join(run.outDir, 's1'), { recursive: true });
    fs.writeFileSync(path.join(run.outDir, 's1', 'index.html'), 'half');
    const after = getRun(run.id) as CouncilRun;
    expect(after.outputs.map((o) => [o.state, o.partial ?? false, o.error])).toEqual([['failed', true, 'server restarted'], ['failed', false, 'server restarted']]);
  });
});

describe('a blind run tells no seat from another', () => {
  it('not by its errors, its names or its transcript, and it names its models as a set', async () => {
    configure(async (seat) => ({ ok: false, error: `${seat.cli} exited 1: ${seat.model} is not available to this Claude account` }));
    const g = game();
    const started = startRun(input(g, { blind: true }));
    await waitForRun(started.id);
    const view = viewOf(listed(g)[0]);
    expect(view.blind).toBe(true);
    expect(view.models).toEqual(['Fake Claude high', 'Fake Codex xhigh']);
    expect(JSON.stringify(view.seats)).not.toMatch(/claude|codex|fake-|Fake/i);
  });

  it('says to the game\'s page that it moved', async () => {
    const g = game();
    let heard = 0;
    const off = subscribeStatus(g, 0, () => { heard += 1; });
    await waitForRun(startRun(input(g)).id);
    off();
    expect(heard).toBeGreaterThanOrEqual(5);
  });
});

describe('the Hall\'s list of runs', () => {
  it('takes a run to the game its folder is in, and never guesses one', () => {
    expect(gameFolderOf(path.join(AREA, 'rtai', 'explore', 'a'))).toBe('rtai');
    expect(gameFolderOf(AREA)).toBeUndefined();
    expect(gameFolderOf(path.join(AREA, '..', 'x'))).toBeUndefined();
  });

  it('shows the working runs and the last few, counts the rest, and reports use only where a seat did', () => {
    const g = 'gtai';
    const spent = stored(g, { usage: [{ inputTokens: 1200, outputTokens: 80 }, {}] });
    for (let i = 0; i < 200; i++) stored(g, { createdAt: new Date(Date.now() - 3_600_000 - i).toISOString() });
    const t0 = performance.now();
    const ops = listed(g);
    const ms = performance.now() - t0;
    expect(ops).toHaveLength(COUNCIL_ENDED_SHOWN);
    const view = viewOf(ops.find((o) => o.id.endsWith(spent.id)));
    expect(view).toMatchObject({ startedBy: 'agent', origin: 'mcp', calls: 2, reported: 1, inputTokens: 1200, outputTokens: 80 });
    expect(view.seats[1]).not.toHaveProperty('inputTokens');
    expect(view.notListed).toBeGreaterThanOrEqual(196);
    // What the list costs with 201 stored runs (the number goes to the log; the bound is only a runaway guard).
    process.stdout.write(`council list: ${Buffer.byteLength(JSON.stringify(ops))} bytes, ${ms.toFixed(1)} ms\n`);
    expect(Buffer.byteLength(JSON.stringify(ops))).toBeLessThan(20_000);
    getCouncilDb().prepare('DELETE FROM council_runs WHERE id LIKE ?').run(`cr-${TAG}-%`);
  });

  it('a working run that names no known game is shown, said to name none; an ended one is only counted', () => {
    const working = stored(game(), { state: 'running', outDir: path.join(AREA, `nogame-${TAG}`, 'a') });
    getCouncilDb().prepare('UPDATE council_runs SET owner_pid = ? WHERE id = ?').run(process.ppid, working.id);
    const here = stored('gtai');
    const ops = buildCouncil(floorOf('gtai')).operations;
    expect(viewOf(ops.find((o) => o.id.endsWith(working.id))).noGame).toBe(true);
    expect(viewOf(ops.find((o) => o.id.endsWith(here.id))).noGame).toBeUndefined();
    getCouncilDb().prepare('DELETE FROM council_runs WHERE id LIKE ?').run(`cr-${TAG}-%`);
  });
});

describe('what the owner reads before a start', () => {
  it('each preset: what it can make here, why not, and what earlier runs used', async () => {
    const preset = COUNCIL_PRESETS[0];
    stored(game(), { seats: seatsFrom(preset.seats), usage: [{ inputTokens: 10, outputTokens: 2 }, { inputTokens: 5, outputTokens: 1 }] });
    configureCliProbe(async (cli) => ({ state: cli === 'codex' ? 'not-signed-in' : 'ready' }));
    const facts = await councilFacts();
    const first = facts.presets[0];
    expect(first.kinds.text).toEqual({ ok: false, why: expect.stringContaining('codex login') });
    expect(first.kinds.image).toEqual({ ok: false, why: expect.stringContaining('Claude can not make images') });
    expect(first.past[0]).toMatchObject({ inputTokens: 15, outputTokens: 3, reported: 2 });
    expect(facts.limits).toEqual({ runMinutes: 60, atOnce: 3, seatMinutes: { text: 10, image: 10, spike: 40 } });
    configureCliProbe(async () => ({ state: 'not-installed' }));
    expect((await councilFacts()).presets[0].kinds.text.why).toMatch(/not installed/);
    configureCliProbe(async () => { throw new Error('no'); });
    expect((await councilFacts()).presets[0].kinds.text).toEqual({ ok: true });
  });

  it('reads a status command without guessing', () => {
    const said = (stdout: string, code = 0, stderr = '') => ({ stdout, stderr, code });
    expect(readStatus('claude', said('{"loggedIn": true, "authMethod": "claude.ai"}'))).toEqual({ state: 'ready' });
    expect(readStatus('claude', said('{"loggedIn": false}', 1))).toEqual({ state: 'not-signed-in' });
    expect(readStatus('claude', said('unknown command', 1))).toEqual({ state: 'unknown' });
    expect(readStatus('codex', said('', 0, 'Logged in using ChatGPT'))).toEqual({ state: 'ready' });
    expect(readStatus('codex', said('Logged in using an API key'))).toEqual({ state: 'ready', apiKey: true });
    expect(readStatus('codex', said('', 1, 'Not logged in'))).toEqual({ state: 'not-signed-in' });
    expect(readStatus('codex', said('', 1, 'boom'))).toEqual({ state: 'unknown' });
  });
});

describe('stop', () => {
  it('ends only that run\'s processes', async () => {
    configure(async (_seat, _job, ctx: SeatContext) => {
      const r = await runChild({ command: 'node', args: ['-e', 'setInterval(function(){},1000)'], cwd: ctx.seatDir, env: process.env, signal: ctx.signal, onSpawn: ctx.onSpawn });
      return r.aborted ? { ok: false, error: 'aborted' } : { ok: true, text: 'x' };
    });
    const g = game();
    const one = startRun(input(g, { seats: [SEATS[0]] }));
    const two = startRun(input(g, { seats: [SEATS[1]] }));
    for (let i = 0; i < 100 && !(runPids(one.id).length && runPids(two.id).length); i++) await new Promise((r) => setTimeout(r, 50));
    const [a, b] = [runPids(one.id)[0], runPids(two.id)[0]];
    const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch { return false; } };
    await cancelRun(one.id);
    expect([alive(a), alive(b)]).toEqual([false, true]);
    await cancelRun(two.id);
    expect(alive(b)).toBe(false);
  });
});
