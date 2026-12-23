import { describe, it, expect, vi } from 'vitest';

// The dispatcher module imports the server-only store (→ better-sqlite3) at the
// top level; mock it so the unit test never touches a real DB.
vi.mock('@/lib/notify/gate-notify-store', () => ({
  getGateNotifyConfig: vi.fn(),
  getGateNotifyState: vi.fn(() => ({ lastSentAt: null, lastStatus: null, lastDetail: null, sentCount: 0 })),
  setGateNotifyState: vi.fn(),
}));
vi.mock('@/lib/logger', () => ({ logger: { error: vi.fn(), info: vi.fn(), warn: vi.fn() } }));

import { dispatchGateNotification, recordGateNotifyOutcome } from '@/lib/notify/gate-notifier';
import { getGateNotifyState, setGateNotifyState } from '@/lib/notify/gate-notify-store';
import type { GateNotifyConfig } from '@/lib/notify/gate-notify-store';
import type { GateVerdictChangedPayload } from '@/lib/notify/webhook-payload';

const REGRESSION: GateVerdictChangedPayload = {
  catalogId: 'items', entityId: 'a', step: 'g', tier: 'L3',
  from: 'pass', to: 'fail', regression: true, detail: 'failed',
};
const RECOVERY: GateVerdictChangedPayload = { ...REGRESSION, from: 'deferred', to: 'pass', regression: false };

const cfg = (over: Partial<GateNotifyConfig> = {}): GateNotifyConfig => ({
  enabled: true, webhookUrl: 'https://hook.example/x', target: 'slack', mode: 'failures', ...over,
});

function okFetch() {
  return vi.fn<typeof fetch>(async () => new Response('ok', { status: 200 }));
}

describe('what the last notification says', () => {
  const state = (lastStatus: 'sent' | 'error') => ({ lastSentAt: '2026-12-23T00:00:00.000Z', lastStatus, lastDetail: 'webhook returned HTTP 500', sentCount: 1 });

  it('a failed webhook stays visible when the next change is only skipped, until one is delivered', () => {
    vi.mocked(setGateNotifyState).mockClear();
    vi.mocked(getGateNotifyState).mockReturnValue(state('error'));
    recordGateNotifyOutcome({ status: 'skipped', detail: 'below threshold' });
    expect(setGateNotifyState).not.toHaveBeenCalled();
    recordGateNotifyOutcome({ status: 'sent', detail: 'notified slack' });
    expect(setGateNotifyState).toHaveBeenCalledWith(expect.objectContaining({ lastStatus: 'sent', sentCount: 2 }));
    vi.mocked(getGateNotifyState).mockReturnValue(state('sent'));
    recordGateNotifyOutcome({ status: 'skipped', detail: 'below threshold' });
    expect(setGateNotifyState).toHaveBeenLastCalledWith(expect.objectContaining({ lastStatus: 'skipped' }));
  });

  it('a webhook that never answers is an error after a while, not a request that hangs', async () => {
    vi.useFakeTimers();
    try {
      const silent = vi.fn<typeof fetch>((_url, init) => new Promise((_, reject) => { init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))); }));
      const out = Promise.race([dispatchGateNotification(REGRESSION, cfg(), silent), new Promise((r) => setTimeout(() => r('still waiting'), 60_000))]);
      await vi.advanceTimersByTimeAsync(61_000);
      expect(await out).toEqual({ status: 'error', detail: 'the webhook did not answer within 10 seconds' });
    } finally { vi.useRealTimers(); }
  });
});

describe('dispatchGateNotification', () => {
  it('skips when disabled (no fetch)', async () => {
    const f = okFetch();
    const out = await dispatchGateNotification(REGRESSION, cfg({ enabled: false }), f);
    expect(out.status).toBe('skipped');
    expect(f).not.toHaveBeenCalled();
  });

  it('skips when no webhook URL', async () => {
    const f = okFetch();
    const out = await dispatchGateNotification(REGRESSION, cfg({ webhookUrl: '' }), f);
    expect(out.status).toBe('skipped');
    expect(f).not.toHaveBeenCalled();
  });

  it('skips a recovery when mode is failures', async () => {
    const f = okFetch();
    const out = await dispatchGateNotification(RECOVERY, cfg({ mode: 'failures' }), f);
    expect(out.status).toBe('skipped');
    expect(out.detail).toContain('failures');
    expect(f).not.toHaveBeenCalled();
  });

  it('POSTs the Slack body and reports sent on 2xx', async () => {
    const f = okFetch();
    const out = await dispatchGateNotification(REGRESSION, cfg(), f);
    expect(out.status).toBe('sent');
    expect(f).toHaveBeenCalledTimes(1);
    const [url, init] = f.mock.calls[0];
    expect(url).toBe('https://hook.example/x');
    expect(init?.method).toBe('POST');
    const body = JSON.parse(init!.body as string);
    expect(body.text).toContain('pass → fail');
  });

  it('reports error on a non-2xx response', async () => {
    const f = vi.fn(async () => new Response('no', { status: 500 }));
    const out = await dispatchGateNotification(REGRESSION, cfg(), f);
    expect(out.status).toBe('error');
    expect(out.detail).toContain('500');
  });

  it('reports error when fetch throws', async () => {
    const f = vi.fn(async () => { throw new Error('network down'); });
    const out = await dispatchGateNotification(REGRESSION, cfg(), f);
    expect(out.status).toBe('error');
    expect(out.detail).toContain('network down');
  });

  it('sends a recovery when mode is all', async () => {
    const f = okFetch();
    const out = await dispatchGateNotification(RECOVERY, cfg({ mode: 'all' }), f);
    expect(out.status).toBe('sent');
  });
});
