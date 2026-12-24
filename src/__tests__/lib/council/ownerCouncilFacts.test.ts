/** What the owner reads before a start (a FAKE CLI probe) and that Stop ends only its own run (a plain node child). */
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { runChild } from '@pof-std/bridge';
import { cancelRun, runPids, startRun } from '@/lib/council/runner';
import { configureCliProbe, readStatus } from '@/lib/council/cliStatus';
import { councilFacts } from '@/lib/council/facts';
import { COUNCIL_PRESETS, seatsFrom } from '@/lib/council/presets';
import type { SeatContext } from '@/lib/council/seats/types';
import { SEATS, cleanUp, configure, game, input, stored } from './ownerCouncilFixtures';

afterEach(() => configureCliProbe());
afterAll(cleanUp);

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
