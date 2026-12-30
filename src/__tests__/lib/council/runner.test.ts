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
  DEFAULT_RUN_TIMEOUT_MS, SEAT_TIMEOUT_MS, cancelRun, cancelSeat, configureCouncilRunner, getRun, judgedFor, listRuns, revealRun, runPids,
  seatPids, startRun, tryStartRun, waitForRun,
} from '@/lib/council/runner';
import { checkRefs } from '@/lib/council/area';
import { insertRun } from '@/lib/council/councilDb';
import { attemptJob, parseScores } from '@/lib/council/prompts';
import { hideMakers } from '@/lib/council/makerNames';
import { capText } from '@/lib/council/seatLog';
import { listOutputFiles } from '@/lib/council/seats/common';
import { claudeSeat } from '@/lib/council/seats/claude';
import { COUNCIL_PRESETS, seatsFrom } from '@/lib/council/presets';
import type { SeatAdapter, SeatAdapters } from '@/lib/council/seats/types';
import type { CouncilRun, CouncilRunInput, Seat } from '@/lib/council/types';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const BASE = makeTempDir('council-test-');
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
  it('an error names no maker, in full or in part, and loses no other word', () => {
    const seats = [{ model: 'claude-opus-5-5', label: 'F' }, { model: 'x-nova-2', label: 'Nova 2 high' }];
    expect(hideMakers('claude exited 1: Opus 5.5 is full, use claude-opus-5-5 or NOVA; Sol is Fine for that', seats))
      .toBe('<seat> exited 1: <seat> is full, use <seat> or <seat>; <seat> is Fine for that');
  });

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

describe('council runner: errors of a blind run', () => {
  // What the two programs print when a seat of a shipped preset fails; none may say which model it was.
  const SAID: [string, string][] = [
    ['claude: Claude Fable 5.2 usage limit reached, resets 11pm', '<seat> usage limit reached, resets 11pm'],
    ['Opus 5.5 is at capacity', '<seat> is at capacity'],
    ['Astra is not available on your plan', '<seat> is not available on your plan'],
    ['GPT-6.1 Sol is at capacity. Try GPT-6.3 Astra.', '<seat> is at capacity. Try <seat>.'],
    ['claude-opus-5-5-20260901 is not available', '<seat> is not available'],
    ['model gpt-6.3-astra is not supported when using Codex with a ChatGPT account', 'model <seat> is not supported when using <seat> with a <seat> account'],
    ['codex exited 1: solution not found', '<seat> exited 1: solution not found'],
  ];
  it.each(COUNCIL_PRESETS.map((p) => [p.id, p.seats] as const))('%s: a failed seat names no model', async (_id, seats) => {
    for (const [said, shown] of SAID) {
      configure({ run: async () => ({ ok: false, error: said }) });
      const started = startRun(input({ blind: true, seats: seatsFrom(seats) }));
      await waitForRun(started.id);
      expect((getRun(started.id) as CouncilRun).outputs.map((o) => o.error)).toEqual([shown, shown]);
      expect((getRun(started.id, { reveal: true }) as CouncilRun).outputs[0].error).toBe(said);
    }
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
    // A score that was not given is no 0, the worst one.
    for (const score of [null, '', ' ', false, true, [], undefined]) expect(parseScores({ scores: { x: { score, reason: 'r' } } }, ['x']).ok).toBe(false);
    expect(parseScores({ scores: { x: { score: 0, reason: 'r' }, y: { score: '7.5', reason: 'r' } } }, ['x', 'y'])).toMatchObject({ ok: true, data: { x: { score: 0 }, y: { score: 7.5 } } });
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
  });
});

describe('council runner: outDir confinement', () => {
  it('refuses an outDir outside the file area, relative, the root itself, or escaping with ..', () => {
    for (const bad of [path.join(BASE, 'elsewhere'), 'games/g1/explore', AREA, path.join(AREA, '..', 'x'), os.homedir()]) {
      const r = tryStartRun(input({ outDir: bad }));
      expect(r.ok, bad).toBe(false);
    }
    expect(tryStartRun({ ...input(), outDir: undefined }).ok).toBe(false);
  });

  it('refuses a ref whose name says it holds secrets, by itself, in such a folder or behind another name', () => {
    const gameDir = path.join(BASE, 'a-game');
    const put = (rel: string) => { const p = path.join(gameDir, rel); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, 'KEY=1'); return p; };
    const secrets = ['.env', 'config/service-account.json', '.ssh/notes.txt'].map(put);
    // A folder link needs no rights on Windows, a file link does.
    fs.symlinkSync(path.join(gameDir, '.ssh'), path.join(gameDir, 'docs-link'), 'junction');
    for (const f of [...secrets, path.join(gameDir, 'docs-link', 'notes.txt')]) {
      expect(checkRefs([f], [gameDir])).toEqual({ ok: false, error: `brief.refs: ${f} is not sent to a model: its name says it holds secrets` });
    }
    if (process.platform === 'win32') expect(checkRefs([`${secrets[0]}::$DATA`], [gameDir]).ok).toBe(false);
    const notes = put('docs/environment.md');
    expect(checkRefs([notes], [gameDir])).toEqual({ ok: true, data: [notes] });
    // Where the game itself lies says nothing about its files.
    const inside = path.join(gameDir, '.docker', 'game');
    fs.mkdirSync(inside, { recursive: true });
    fs.writeFileSync(path.join(inside, 'brief.md'), 'x');
    expect(checkRefs([path.join(inside, 'brief.md')], [inside]).ok).toBe(true);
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
  });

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

  it('a run another live server works on is left alone, and is not said to be cancelled from here', async () => {
    const add = (name: string, ownerPid: number, createdAt = new Date().toISOString()) => {
      const id = `cr-${name}-${Date.now()}`;
      insertRun({
        id, mode: 'attempts', brief: { prompt: 'p', kind: 'text' }, seats: SEATS, blind: false, origin: 'test', outDir: outDir(),
        state: 'running', createdAt, outputs: [{ id: `${id}-o`, runId: id, seatId: 's1', label: 'A', state: 'running', kind: 'text' }],
      }, ownerPid);
      return id;
    };
    // The test's parent process is alive and is not this one: it stands in for the second server.
    const other = add('other', process.ppid);
    expect(getRun(other)?.state).toBe('running');
    const stop = await cancelRun(other);
    expect(stop.ok).toBe(false);
    if (!stop.ok) expect(stop.error).toMatch(/another Poof server/);
    // Nor is one of its seats: "ok" here would tell the owner that a seat stopped which goes on spending.
    const seat = await cancelSeat(other, 'A');
    expect(seat.ok ? 'said to be stopped' : seat.error).toMatch(/another Poof server/);
    expect(getRun(other)?.outputs[0].state).toBe('running');
    // A process id used again by something else does not keep a run alive for ever.
    expect(getRun(add('old', process.ppid, new Date(Date.now() - 3 * 60 * 60 * 1000).toISOString()))?.state).toBe('failed');
    expect(getRun(add('mine', process.pid))?.state).toBe('failed');
  });
});

/** The idle child leaves this file in its folder once its words are out: a started process has not printed yet. */
const PRINTED = 'printed.txt';

/** A fake seat that spawns a real, idle child (so cancel must kill it by PID) and waits for its abort. */
function idleChildSeat(extra: (seat: Seat, ctx: Parameters<SeatAdapter['run']>[2]) => void = () => undefined): SeatAdapter {
  return {
    run: async (seat, _job, ctx) => {
      extra(seat, ctx);
      const r = await runChild({
        command: 'node', args: ['-e', `process.stdout.write("idle child up", function(){require("fs").writeFileSync("${PRINTED}", "")});setInterval(function(){},1000)`], cwd: ctx.seatDir, env: process.env, signal: ctx.signal, onSpawn: ctx.onSpawn,
      });
      const transcript = { argv: ['node', '-e', '...'], stdout: r.stdout, stderr: r.stderr, code: r.code };
      return r.aborted ? { ok: false, error: 'aborted', transcript } : { ok: true, text: 'finished?', transcript };
    },
  };
}

async function waitFor<T>(fn: () => T | undefined, ms = 5000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const v = fn();
    if (v !== undefined) return v;
    if (Date.now() > end) throw new Error('waitFor timed out');
    await sleep(25);
  }
}

describe('council runner: per-seat cancel', () => {
  it('cancels a running seat: its child PID dies, the sibling finishes, the run is done', async () => {
    let releaseSibling: () => void = () => undefined;
    const siblingGate = new Promise<void>((r) => { releaseSibling = r; });
    configure({
      run: async (seat, job, ctx) => {
        if (seat.id === 's2') {
          await siblingGate;
          return { ok: true, text: 'sibling answers' };
        }
        return idleChildSeat().run(seat, job, ctx);
      },
    });
    const started = startRun(input());
    const pid = await waitFor(() => seatPids(started.id, 's1')[0]);
    expect(pidAlive(pid)).toBe(true);
    const outDir = (getRun(started.id) as CouncilRun).outDir;
    await waitFor(() => fs.existsSync(path.join(outDir, 's1', PRINTED)) || undefined);
    const r = await cancelSeat(started.id, 's1', 'descoped by the owner');
    expect(r.ok).toBe(true);
    expect(pidAlive(pid)).toBe(false);
    const mid = getRun(started.id) as CouncilRun;
    expect(mid.state).toBe('running');
    expect(mid.outputs[0].state).toBe('failed');
    expect(mid.outputs[0].error).toBe('cancelled: descoped by the owner');
    expect(mid.outputs[1].state).toBe('running');
    releaseSibling();
    const run = (await waitForRun(started.id)) as CouncilRun;
    expect(run.state).toBe('done');
    expect(run.outputs.map((o) => [o.state, o.error ?? o.text])).toEqual([
      ['failed', 'cancelled: descoped by the owner'], ['done', 'sibling answers'],
    ]);
    // The cancelled seat's transcript holds what its child printed before the kill.
    const log = fs.readFileSync(path.join(run.outDir, run.outputs[0].log as string), 'utf8');
    expect(log).toContain('idle child up');
    expect(log).toContain('cancelled: descoped by the owner');
  });

  it('cancels a pending seat (waiting for a slot): it never starts, the run ends by the other seat', async () => {
    const startedSeats: string[] = [];
    let releaseFirst: () => void = () => undefined;
    const gate = new Promise<void>((r) => { releaseFirst = r; });
    configure({
      run: async (seat) => {
        startedSeats.push(seat.id);
        await gate;
        return { ok: true, text: `${seat.id} answers` };
      },
    }, { slots: 1 });
    const started = startRun(input());
    await waitFor(() => (startedSeats.length ? true : undefined));
    expect(startedSeats).toEqual(['s1']);
    const r = await cancelSeat(started.id, 'B', 'descoped by the owner'); // by blind label
    expect(r.ok ? r.data.outputs[1].error : '').toBe('cancelled: descoped by the owner');
    releaseFirst();
    const run = (await waitForRun(started.id)) as CouncilRun;
    expect(startedSeats).toEqual(['s1']);
    expect(run.state).toBe('done');
    expect(run.outputs[1].state).toBe('failed');
    expect(run.outputs[1].startedAt).toBeUndefined();
  });

  it('answers a finished seat unchanged and refuses an unknown run or seat', async () => {
    const run = (await waitForRun(startRun(input()).id)) as CouncilRun;
    const r = await cancelSeat(run.id, 's1', 'too late');
    expect(r.ok ? r.data.outputs[0].state : '').toBe('done');
    expect((await cancelSeat(run.id, 's9')).ok).toBe(false);
    expect((await cancelSeat('cr-nope', 's1')).ok).toBe(false);
  });
});

describe('council runner: transcripts', () => {
  it('writes every seat\'s CLI output to _logs/<seatId>.log, outside the seat folder', async () => {
    configure({
      run: async (seat) => ({ ok: true, text: 'ok', transcript: { argv: ['fakecli', '--model', seat.model], stdout: `stdout of ${seat.id}`, stderr: 'warn line', code: 0 } }),
    });
    const run = (await waitForRun(startRun(input()).id)) as CouncilRun;
    expect(run.outputs.map((o) => o.log)).toEqual(['_logs/s1.log', '_logs/s2.log']);
    const log = fs.readFileSync(path.join(run.outDir, '_logs', 's2.log'), 'utf8');
    expect(log).toContain('Fake Codex xhigh');
    expect(log).toContain('# argv: fakecli --model fake-codex-2');
    expect(log).toContain('stdout of s2');
    expect(log).toContain('warn line');
    expect(log).toMatch(/# ended .*: done/);
    expect(fs.readdirSync(path.join(run.outDir, 's2'))).toEqual([]);
  });

  it('a blind run hides the log path until reveal', async () => {
    const started = startRun(input({ blind: true }));
    await waitForRun(started.id);
    expect((getRun(started.id) as CouncilRun).outputs.every((o) => o.log === undefined)).toBe(true);
    expect((getRun(started.id, { reveal: true }) as CouncilRun).outputs[0].log).toBe('_logs/s1.log');
  });

  it('capText keeps head and tail of an over-long stream', () => {
    const t = capText(`HEAD${'x'.repeat(5000)}TAIL`, 1000);
    expect(t.startsWith('HEAD')).toBe(true);
    expect(t.endsWith('TAIL')).toBe(true);
    expect(t).toContain('characters cut');
  });
});

describe('council runner: seat timeouts', () => {
  const hang: SeatAdapter = {
    run: (_seat, _job, ctx) => new Promise((resolve) => {
      ctx.signal.addEventListener('abort', () => resolve({ ok: false, error: 'aborted' }), { once: true });
    }),
  };

  it('honours seatTimeoutMs per run', async () => {
    configure(hang);
    const run = (await waitForRun(startRun(input({ seatTimeoutMs: 1000, timeoutMs: 60_000 })).id)) as CouncilRun;
    expect(run.state).toBe('failed');
    expect(run.outputs.map((o) => o.error)).toEqual(['seat timed out after 1 s', 'seat timed out after 1 s']);
  });

  it('refuses a seatTimeoutMs above the run timeout or below 1 s', () => {
    const above = tryStartRun(input({ timeoutMs: 5000, seatTimeoutMs: 6000 }));
    expect(above.ok ? '' : above.error).toMatch(/may not exceed the run timeout/);
    expect(tryStartRun(input({ seatTimeoutMs: 10 })).ok).toBe(false);
    expect(tryStartRun({ ...input(), seatTimeoutMs: 'soon' }).ok).toBe(false);
    // The default run timeout is 60 min: a 50 min seat fits.
    expect(tryStartRun(input({ seatTimeoutMs: 50 * 60 * 1000 })).ok).toBe(true);
  });

  it('defaults: spike seat 40 min, run 60 min', () => {
    expect(SEAT_TIMEOUT_MS.spike).toBe(40 * 60 * 1000);
    expect(DEFAULT_RUN_TIMEOUT_MS).toBe(60 * 60 * 1000);
  });

  it('a timed-out spike seat with an index.html keeps its files as a partial output; _qa/ is not listed', async () => {
    configure({
      run: (seat, _job, ctx) => new Promise((resolve) => {
        if (seat.id === 's1') {
          fs.writeFileSync(path.join(ctx.seatDir, 'index.html'), '<p>works</p>');
          fs.writeFileSync(path.join(ctx.seatDir, 'stage.js'), '//');
          fs.mkdirSync(path.join(ctx.seatDir, '_qa', 'profile'), { recursive: true });
          fs.writeFileSync(path.join(ctx.seatDir, '_qa', 'profile', 'Cookies'), 'x');
          fs.mkdirSync(path.join(ctx.seatDir, 'node_modules'), { recursive: true });
          fs.writeFileSync(path.join(ctx.seatDir, 'node_modules', 'dep.js'), 'x');
        }
        ctx.signal.addEventListener('abort', () => resolve({ ok: false, error: 'aborted' }), { once: true });
      }),
    });
    const run = (await waitForRun(startRun(input({ brief: { prompt: 'A page.', kind: 'spike' }, seatTimeoutMs: 1000 })).id)) as CouncilRun;
    const [a, b] = run.outputs;
    expect(a.state).toBe('failed');
    expect(a.error).toBe('seat timed out after 1 s');
    expect(a.partial).toBe(true);
    expect(a.files).toEqual(['s1/index.html', 's1/stage.js']);
    expect(b.partial).toBeUndefined();
    expect(b.files).toBeUndefined();
  });
});

describe('spike hygiene', () => {
  it('listOutputFiles skips _qa/ and node_modules at any depth', () => {
    const dir = path.join(BASE, 'hygiene', 's1');
    fs.mkdirSync(path.join(dir, 'sub', '_qa'), { recursive: true });
    fs.mkdirSync(path.join(dir, '_qa'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'index.html'), 'x');
    fs.writeFileSync(path.join(dir, '_qa', 'shot.png'), 'x');
    fs.writeFileSync(path.join(dir, 'sub', 'a.js'), 'x');
    fs.writeFileSync(path.join(dir, 'sub', '_qa', 'b.js'), 'x');
    expect(listOutputFiles(dir, path.dirname(dir), 'index.html')).toEqual(['s1/index.html', 's1/sub/a.js']);
  });

  it('the spike instruction asks for _qa/ and an early finish', () => {
    const p = attemptJob({ prompt: 'A page.', kind: 'spike' }).prompt;
    expect(p).toContain('_qa/');
    expect(p).toMatch(/Finish and reply as soon as the page works/);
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
