/** `register()`: thoughts a dead process left running become interrupted, once per process; a failure is tried again. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mark = vi.fn(() => 0);
const warn = vi.fn();
const clean = vi.fn(async () => {});
vi.mock('@/lib/dispatch/cleanup', () => ({ cleanEndedThoughts: () => clean() }));
vi.mock('@/lib/dispatch/runner', () => ({ markInterruptedThoughts: () => mark() }));
vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: (...a: unknown[]) => warn(...a), error: vi.fn() } }));

type G = typeof globalThis & { __pofStarted?: boolean };
beforeEach(() => { vi.stubEnv('NEXT_RUNTIME', 'nodejs'); delete (globalThis as G).__pofStarted; mark.mockReset().mockReturnValue(0); warn.mockClear(); });
afterEach(() => { vi.unstubAllEnvs(); delete (globalThis as G).__pofStarted; });

describe('server start', () => {
  it('marks interrupted thoughts once, however often the dev server registers', async () => {
    const { register } = await import('@/instrumentation');
    await register(); await register();
    expect(mark).toHaveBeenCalledTimes(1);
  });

  it('clears old thoughts after the scan, once, and a failure there does not fail the start', async () => {
    clean.mockClear().mockRejectedValueOnce(new Error('no git'));
    const { register } = await import('@/instrumentation');
    await expect(register()).resolves.toBeUndefined();
    await register();
    await vi.waitFor(() => expect(String(warn.mock.calls[0]?.[0])).toContain('no git'));
    expect(clean).toHaveBeenCalledTimes(1);
  });

  it('a database that cannot be read does not stop the server, and the next registration tries again', async () => {
    mark.mockImplementationOnce(() => { throw new Error('database is locked'); });
    const { register } = await import('@/instrumentation');
    await expect(register()).resolves.toBeUndefined();
    expect(String(warn.mock.calls[0]?.[0])).toContain('database is locked');
    await register();
    expect(mark).toHaveBeenCalledTimes(2);
  });

  it('does nothing outside the Node runtime', async () => {
    vi.stubEnv('NEXT_RUNTIME', 'edge');
    const { register } = await import('@/instrumentation');
    await register();
    expect(mark).not.toHaveBeenCalled();
  });
});
