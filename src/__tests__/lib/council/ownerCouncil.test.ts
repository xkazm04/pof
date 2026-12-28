/**
 * The council as the owner sees it, with FAKE seats (no model and no real CLI is ever started): what is refused before
 * a start, an error with a file on disk, a restart, a blind run's words and the Hall's list.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { configureCouncilRunner, getRun, startRun, tryStartRun, waitForRun } from '@/lib/council/runner';
import { getCouncilDb } from '@/lib/council/councilDb';
import { claudeSeat } from '@/lib/council/seats/claude';
import { codexSeat } from '@/lib/council/seats/codex';
import { gameFolderOf } from '@/lib/council/runGame';
import { buildCouncil, COUNCIL_ENDED_SHOWN } from '@/lib/floor/read/hall/council';
import { subscribeStatus } from '@/lib/game-status/events';
import type { CouncilRun } from '@/lib/council/types';
import { AREA, BASE, TAG, cleanUp, configure, dirOf, floorOf, game, input, listed, stored, viewOf } from './ownerCouncilFixtures';

beforeEach(() => configure(async (seat) => ({ ok: true, text: `${seat.id} answers` })));
afterAll(cleanUp);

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

/** A fake CLI: a script on disk that writes `file` (none when empty) into its working folder and ends as told. */
function fakeCli(name: string, file: string, out: string, code: number): string {
  const js = path.join(BASE, `${name}.cjs`);
  fs.writeFileSync(js, `${file ? `require('fs').writeFileSync(${JSON.stringify(file)}, 'x'); ` : ''}process.stdout.write(${JSON.stringify(out)}); process.exitCode = ${code};`);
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

describe('a page that took a long session', () => {
  it('is finished, not unfinished: the result a CLI prints last is read after many MB of transcript', async () => {
    const js = path.join(BASE, 'long.cjs');
    fs.writeFileSync(js, `require('fs').writeFileSync('index.html', 'x');
      const line = JSON.stringify({ type: 'user', data: 'x'.repeat(60000) }) + '\\n';
      process.stdout.write(line.repeat(100));
      process.stdout.write(JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'A calm page', usage: { input_tokens: 9, output_tokens: 4 } }) + '\\n');`);
    const bin = path.join(BASE, process.platform === 'win32' ? 'long.cmd' : 'long');
    fs.writeFileSync(bin, process.platform === 'win32' ? `@"${process.execPath}" "${js}" %*\r\n` : `#!/bin/sh\nexec "${process.execPath}" "${js}" "$@"\n`, { mode: 0o755 });
    configureCouncilRunner({ adapters: { claude: claudeSeat(bin) }, areaRoot: AREA, refRoots: () => [], slotDir: path.join(BASE, 'slots') });
    const run = (await waitForRun(startRun(input(game(), { brief: { prompt: 'A page.', kind: 'spike' }, seats: [{ id: 's1', cli: 'claude', model: 'fake-1', label: 'F' }] })).id)) as CouncilRun;
    expect(run.outputs[0]).toMatchObject({ state: 'done', text: 'A calm page', files: ['s1/index.html'], usage: { inputTokens: 9, outputTokens: 4 } });
    expect(run.outputs[0].partial).toBeUndefined();
  });
});

describe('what a failed seat used is told as its program reported it', () => {
  const claude = (over: object) => `${JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: 'not json', usage: { input_tokens: 60, cache_read_input_tokens: 10, output_tokens: 7 }, ...over })}\n`;
  const codex = [{ type: 'item.completed', item: { type: 'agent_message', text: 'not json' } }, { type: 'turn.completed', usage: { input_tokens: 70, output_tokens: 7 } }].map((l) => `${JSON.stringify(l)}\n`).join('');
  const schema = { type: 'object' };
  const text = { prompt: 'p', kind: 'text' as const };
  const page = { prompt: 'p', kind: 'spike' as const };
  it.each([
    ['claude, an error', 'claude', text, '', claude({ is_error: true, result: 'stopped' }), 1],
    ['claude, an answer that is not the JSON asked for', 'claude', { ...text, schema }, '', claude({}), 0],
    ['claude, no page', 'claude', page, '', claude({}), 0],
    ['claude, an error after the page', 'claude', page, 'index.html', claude({ subtype: 'error_max_turns', is_error: true }), 1],
    ['codex, an error', 'codex', text, '', codex, 1],
    ['codex, an answer that is not the JSON asked for', 'codex', { ...text, schema }, '', codex, 0],
    ['codex, no page', 'codex', page, '', codex, 0],
    ['codex, an error after the page', 'codex', page, 'index.html', codex, 1],
  ] as const)('%s', async (name, cli, brief, file, out, code) => {
    const bin = fakeCli(`u-${name.replace(/[^a-z]+/gi, '-')}`, file, out, code);
    configureCouncilRunner({ adapters: { claude: claudeSeat(bin), codex: codexSeat(bin) }, areaRoot: AREA, refRoots: () => [], slotDir: path.join(BASE, 'slots') });
    const run = (await waitForRun(startRun(input(game(), { brief, seats: [{ id: 's1', cli, model: 'fake-1', label: 'F' }] })).id)) as CouncilRun;
    expect(run.outputs[0].state).toBe('failed');
    expect(run.outputs[0].usage).toEqual({ inputTokens: 70, outputTokens: 7 });
  });

  it('a judge whose scores are refused', async () => {
    const g = game();
    const source = startRun(input(g));
    await waitForRun(source.id);
    configure(async () => ({ ok: true, text: '{}', json: {}, usage: { inputTokens: 70, outputTokens: 7 } }));
    const judge = (await waitForRun(startRun(input(g, { mode: 'judge', brief: { ...text, of: { runId: source.id } } })).id)) as CouncilRun;
    expect(judge.outputs.map((o) => [o.state, o.usage])).toEqual(Array(2).fill(['failed', { inputTokens: 70, outputTokens: 7 }]));
  });

  it('a program that says nothing, or 0, leaves it unknown', async () => {
    for (const out of ['', claude({ is_error: true, usage: { input_tokens: 0, output_tokens: 0 } })]) {
      const bin = fakeCli(`u-none-${out.length}`, '', out, 1);
      configureCouncilRunner({ adapters: { claude: claudeSeat(bin) }, areaRoot: AREA, refRoots: () => [], slotDir: path.join(BASE, 'slots') });
      const run = (await waitForRun(startRun(input(game(), { seats: [{ id: 's1', cli: 'claude', model: 'fake-1', label: 'F' }] })).id)) as CouncilRun;
      expect(run.outputs[0].usage).toBeUndefined();
    }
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

