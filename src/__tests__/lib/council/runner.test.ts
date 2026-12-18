/**
 * The council runner with FAKE seat adapters (no model is ever called): parallel attempts and labels, blind until
 * reveal, judges never see their own model's output, cancel kills the child by PID, outDir confinement, the run
 * timeout, and a restart-orphaned run.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { runChild } from '@pof-std/bridge';
import {
  cancelRun, configureCouncilRunner, getRun, judgedFor, listRuns, revealRun, runPids, startRun, tryStartRun, waitForRun,
} from '@/lib/council/runner';
import { insertRun } from '@/lib/council/councilDb';
import { parseScores } from '@/lib/council/prompts';
import { claudeSeat } from '@/lib/council/seats/claude';
import { seatsFrom } from '@/lib/council/presets';
import type { SeatAdapter, SeatAdapters } from '@/lib/council/seats/types';
import type { CouncilRun, CouncilRunInput, Seat } from '@/lib/council/types';

const BASE = fs.mkdtempSync(path.join(os.tmpdir(), 'council-test-'));
const AREA = path.join(BASE, 'games');
const SLOTS = path.join(BASE, 'slots');
fs.mkdirSync(AREA, { recursive: true });

const SEATS: Seat[] = seatsFrom([
  { cli: 'claude', model: 'fake-claude-1', effort: 'high', label: 'Fake Claude high' },
  { cli: 'codex', model: 'fake-codex-2', effort: 'xhigh', label: 'Fake Codex xhigh' },
]);

let outN = 0;
function outDir(): string {
  outN += 1;
  return path.join(AREA, 'g1', 'explore', `x${outN}`);
}

function input(over: Partial<CouncilRunInput> = {}): CouncilRunInput {
  return { mode: 'attempts', brief: { prompt: 'Name the hero.', kind: 'text' }, seats: SEATS, origin: 'test', outDir: outDir(), ...over };
}

function configure(adapter: SeatAdapter, extra: Partial<Parameters<typeof configureCouncilRunner>[0]> = {}): void {
  const adapters: SeatAdapters = { claude: adapter, codex: adapter };
  configureCouncilRunner({ adapters, areaRoot: AREA, refRoots: () => [], slotDir: SLOTS, slots: 3, ...extra });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function pidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

afterAll(() => {
  fs.rmSync(BASE, { recursive: true, force: true });
});

beforeEach(() => {
  configure({ run: async (seat) => ({ ok: true, text: `${seat.model} answers` }) });
});

describe('council runner: attempts', () => {
  it('runs the seats in parallel and stores one labelled output per seat', async () => {
    let live = 0;
    let peak = 0;
    configure({
      run: async (seat) => {
        live += 1;
        peak = Math.max(peak, live);
        await sleep(80);
        live -= 1;
        return { ok: true, text: `${seat.model} answers`, usage: { inputTokens: 3, outputTokens: 4 } };
      },
    });
    const started = startRun(input());
    expect(started.state).toBe('running');
    expect(started.outputs.map((o) => o.state)).toEqual(['pending', 'pending']);
    const run = (await waitForRun(started.id)) as CouncilRun;
    expect(run.state).toBe('done');
    expect(peak).toBe(2);
    expect(run.outputs.map((o) => [o.label, o.seatId, o.state, o.text])).toEqual([
      ['A', 's1', 'done', 'fake-claude-1 answers'],
      ['B', 's2', 'done', 'fake-codex-2 answers'],
    ]);
    expect(run.outputs[0].usage).toEqual({ inputTokens: 3, outputTokens: 4 });
    expect(fs.existsSync(path.join(run.outDir, 's1'))).toBe(true);
  });

  it('a seat adapter failure fails that output only; the run is done', async () => {
    configure({ run: async (seat) => (seat.id === 's1' ? { ok: false, error: 'boom' } : { ok: true, text: 'fine' }) });
    const run = (await waitForRun(startRun(input()).id)) as CouncilRun;
    expect(run.state).toBe('done');
    expect(run.outputs.map((o) => [o.state, o.error ?? o.text])).toEqual([['failed', 'boom'], ['done', 'fine']]);
  });

  it('refuses a cli with no adapter yet and a model id with shell characters', () => {
    const grok = tryStartRun(input({ seats: [{ id: 's1', cli: 'grok', model: 'grok-5', label: 'Grok' }] }));
    expect(grok.ok).toBe(false);
    const bad = tryStartRun(input({ seats: [{ id: 's1', cli: 'claude', model: 'x & calc', label: 'X' }] }));
    expect(bad.ok ? '' : bad.error).toMatch(/not a model id/);
  });
});

describe('council runner: blind until reveal', () => {
  it('hides seat identity on every read until reveal', async () => {
    configure({ run: async () => ({ ok: false, error: 'fake-claude-1 refused' }) });
    const started = startRun(input({ blind: true }));
    expect(started.seats).toEqual([]);
    await waitForRun(started.id);
    const hidden = getRun(started.id) as CouncilRun;
    expect(hidden.seats).toEqual([]);
    expect(hidden.outputs.map((o) => [o.label, o.seatId])).toEqual([['A', ''], ['B', '']]);
    expect(hidden.outputs[0].error).not.toContain('fake-claude-1');
    const listed = listRuns({ origin: 'test' }).find((r) => r.id === started.id) as CouncilRun;
    expect(listed.seats).toEqual([]);
    expect(listed.outputs.every((o) => o.seatId === '')).toBe(true);
    // A server-side caller that stores identity itself may read it.
    expect((getRun(started.id, { reveal: true }) as CouncilRun).outputs.map((o) => o.seatId)).toEqual(['s1', 's2']);

    const revealed = revealRun(started.id);
    expect(revealed.ok).toBe(true);
    const after = getRun(started.id) as CouncilRun;
    expect(after.revealedAt).toBeTruthy();
    expect(after.seats.map((s) => s.model)).toEqual(['fake-claude-1', 'fake-codex-2']);
    expect(after.outputs.map((o) => o.seatId)).toEqual(['s1', 's2']);
  });
});

describe('council runner: judge', () => {
  it('never sends a seat its own output, and stores validated scores', async () => {
    const source = (await waitForRun(startRun(input()).id)) as CouncilRun;
    const [a, b] = source.outputs;
    const prompts: Record<string, string> = {};
    configure({
      run: async (seat, job) => {
        prompts[seat.id] = job.prompt;
        const ids = [...job.prompt.matchAll(/### Output (co-[0-9a-f-]+)/g)].map((m) => m[1]);
        return { ok: true, text: 'scored', json: { scores: Object.fromEntries(ids.map((id) => [id, { score: 7, reason: 'ok' }])) } };
      },
    });
    const judge = (await waitForRun(startRun(input({ mode: 'judge', brief: { prompt: 'Which name is best?', kind: 'text', of: { runId: source.id } } })).id)) as CouncilRun;
    expect(judge.state).toBe('done');
    expect(prompts.s1).toContain(b.id);
    expect(prompts.s1).not.toContain(a.id);
    expect(prompts.s2).toContain(a.id);
    expect(prompts.s2).not.toContain(b.id);
    const byS = Object.fromEntries(judge.outputs.map((o) => [o.seatId, o.scores]));
    expect(byS.s1).toEqual({ [b.id]: { score: 7, reason: 'ok' } });
    expect(byS.s2).toEqual({ [a.id]: { score: 7, reason: 'ok' } });
  });

  it('judgedFor matches on cli + model, whatever the seat id or effort', () => {
    const run = { seats: SEATS, outputs: [] } as unknown as CouncilRun;
    const outputs = [
      { id: 'o1', seatId: 's1' }, { id: 'o2', seatId: 's2' },
    ] as CouncilRun['outputs'];
    const judge: Seat = { id: 's9', cli: 'claude', model: 'fake-claude-1', effort: 'low', label: 'J' };
    expect(judgedFor(judge, { run, outputs }).map((o) => o.id)).toEqual(['o2']);
  });

  it('a judge whose answer scores an output it was not given fails', () => {
    expect(parseScores({ scores: { x: { score: 5, reason: '' }, y: { score: 5, reason: '' } } }, ['x']).ok).toBe(false);
    expect(parseScores({ scores: { x: { score: 11, reason: '' } } }, ['x']).ok).toBe(false);
    expect(parseScores({ scores: { x: { score: 4, reason: 'r' } } }, ['x'])).toEqual({ ok: true, data: { x: { score: 4, reason: 'r' } } });
  });
});

describe('council runner: synthesis', () => {
  it('runs only the first seat over the picked outputs', async () => {
    const source = (await waitForRun(startRun(input()).id)) as CouncilRun;
    let seen = '';
    configure({ run: async (_seat, job) => { seen = job.prompt; return { ok: true, text: 'fused' }; } });
    const syn = (await waitForRun(startRun(input({
      mode: 'synthesis', brief: { prompt: 'Owner: shorter.', kind: 'text', of: { runId: source.id, outputIds: [source.outputs[1].id] } },
    })).id)) as CouncilRun;
    expect(syn.outputs.map((o) => [o.seatId, o.label, o.text])).toEqual([['s1', 'A', 'fused']]);
    expect(seen).toContain(source.outputs[1].id);
    expect(seen).not.toContain(source.outputs[0].id);
    expect(seen).toContain('Owner: shorter.');
  });
});

describe('council runner: cancel', () => {
  it('kills the seat child by PID before answering', async () => {
    configure({
      run: async (_seat, _job, ctx) => {
        const r = await runChild({
          command: 'node', args: ['-e', 'setInterval(function(){},1000)'], cwd: ctx.seatDir, env: process.env, signal: ctx.signal, onSpawn: ctx.onSpawn,
        });
        return r.aborted ? { ok: false, error: 'aborted' } : { ok: true, text: 'finished?' };
      },
    });
    const started = startRun(input({ seats: [SEATS[0]] }));
    let pids: number[] = [];
    for (let i = 0; i < 100 && pids.length === 0; i++) {
      await sleep(50);
      pids = runPids(started.id);
    }
    expect(pids.length).toBe(1);
    expect(pidAlive(pids[0])).toBe(true);
    const r = await cancelRun(started.id);
    expect(r.ok).toBe(true);
    const run = r.ok ? r.data : (undefined as never);
    expect(run.state).toBe('cancelled');
    expect(run.outputs[0].state).toBe('failed');
    expect(run.outputs[0].error).toBe('cancelled');
    expect(pidAlive(pids[0])).toBe(false);
  }, 20_000);
});

describe('council runner: outDir confinement', () => {
  it('refuses an outDir outside the file area, relative, the root itself, or escaping with ..', () => {
    for (const bad of [path.join(BASE, 'elsewhere'), 'games/g1/explore', AREA, path.join(AREA, '..', 'x'), os.homedir()]) {
      const r = tryStartRun(input({ outDir: bad }));
      expect(r.ok, bad).toBe(false);
    }
    expect(tryStartRun({ ...input(), outDir: undefined }).ok).toBe(false);
  });

  it('refuses refs outside the area and the known game folders', () => {
    const outside = path.join(BASE, 'ref.png');
    fs.writeFileSync(outside, 'x');
    const r = tryStartRun(input({ brief: { prompt: 'p', kind: 'text', refs: [outside] } }));
    expect(r.ok ? '' : r.error).toMatch(/outside the Poof file area/);
  });
});

describe('council runner: timeouts and restarts', () => {
  it('a run timeout fails the open outputs with the reason and the run', async () => {
    configure({
      run: (_seat, _job, ctx) => new Promise((resolve) => {
        ctx.signal.addEventListener('abort', () => resolve({ ok: false, error: 'aborted' }), { once: true });
      }),
    });
    const run = (await waitForRun(startRun(input({ timeoutMs: 1000 })).id)) as CouncilRun;
    expect(run.state).toBe('failed');
    expect(run.outputs.map((o) => o.state)).toEqual(['failed', 'failed']);
    expect(run.outputs[0].error).toMatch(/run timed out after 1 s/);
  }, 10_000);

  it('a running run with no live job here is marked failed: server restarted', () => {
    const id = `cr-orphan-${Date.now()}`;
    insertRun({
      id, mode: 'attempts', brief: { prompt: 'p', kind: 'text' }, seats: SEATS, blind: false, origin: 'test', outDir: outDir(),
      state: 'running', createdAt: new Date().toISOString(),
      outputs: [{ id: `${id}-o`, runId: id, seatId: 's1', label: 'A', state: 'running', kind: 'text' }],
    });
    const run = getRun(id) as CouncilRun;
    expect(run.state).toBe('failed');
    expect(run.outputs[0].error).toBe('server restarted');
  });
});

describe('claude seat', () => {
  it('refuses image briefs without spawning anything', async () => {
    const r = await claudeSeat('definitely-not-a-cli').run(SEATS[0], { kind: 'image', prompt: 'draw' }, {
      seatDir: BASE, runOutDir: BASE, signal: new AbortController().signal,
    });
    expect(r.ok ? '' : r.error).toMatch(/cannot make images/);
  });
});
