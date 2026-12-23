/**
 * A probe belongs to the connection it was sent for. One that answers after a disconnect, or after the bridge was
 * pointed somewhere else, changes nothing: no status, no timer.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createConnectionLifecycle, type ProbeResult } from '@/lib/connection-lifecycle';

vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

function rig() {
  const s = { client: true, status: 'connected', attempts: 0, probes: [] as ((r: ProbeResult<string>) => void)[], connected: [] as string[], infos: [] as string[], lost: 0 };
  const lifecycle = createConnectionLifecycle<string>({
    label: '[T]', healthCheckMs: 1000, backoffBase: 100, backoffMax: 1000, resetAttemptsOnHealthFailure: true,
    probe: () => new Promise((done) => { s.probes.push(done); }),
    hasClient: () => s.client,
    getStatus: () => s.status,
    getReconnectAttempts: () => s.attempts,
    onHealthInfo: (d) => { s.infos.push(d); },
    onConnected: (d) => { s.status = 'connected'; s.connected.push(d); },
    onDisconnectedForReconnect: () => { s.status = 'disconnected'; s.lost++; },
    onReconnecting: (n) => { s.status = 'reconnecting'; s.attempts = n; },
  });
  return { s, lifecycle };
}

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

describe('connection lifecycle: late probes', () => {
  it('a reconnect answered after the user disconnected does not connect', async () => {
    const { s, lifecycle } = rig();
    lifecycle.scheduleReconnect();
    await vi.advanceTimersByTimeAsync(100);
    expect(s.probes).toHaveLength(1);
    lifecycle.clearTimers(); s.client = false; s.status = 'disconnected';
    s.probes[0]({ ok: true, data: 'old editor' });
    await vi.advanceTimersByTimeAsync(5000);
    expect(s.connected).toEqual([]);
    expect(vi.getTimerCount(), 'no health check left running').toBe(0);
  });

  it('a reconnect answered after a move to another port leaves the new connection alone', async () => {
    const { s, lifecycle } = rig();
    lifecycle.scheduleReconnect();
    await vi.advanceTimersByTimeAsync(100);
    lifecycle.clearTimers(); lifecycle.startHealthCheck(); s.status = 'connected'; // the new target answered first
    s.probes[0]({ ok: true, data: 'old editor' });
    await vi.advanceTimersByTimeAsync(0);
    expect(s.connected).toEqual([]);
    expect(vi.getTimerCount(), 'one health check, not two').toBe(1);
  });

  it('a slow health probe that fails after the reconnect began does not start a second one', async () => {
    const { s, lifecycle } = rig();
    lifecycle.startHealthCheck();
    await vi.advanceTimersByTimeAsync(4000);
    expect(s.probes).toHaveLength(4);
    for (const answer of s.probes.slice(0, 4)) { answer({ ok: false, error: 'no' }); await vi.advanceTimersByTimeAsync(0); }
    expect(s.lost).toBe(1);
    expect(s.attempts).toBe(1);
  });
});
