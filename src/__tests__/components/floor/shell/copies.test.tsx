/** The damaged start screen and the copies section, with the server answered from a fixture. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { FloorError, plainReason } from '@/components/floor/shell/Boot';
import { CopiesSection } from '@/components/floor/shell/copies/CopiesSection';
import type { CopiesStatus } from '@/lib/copies/types';

const copy = { name: 'pof-20261224T100000000Z-daily.db', at: '2026-12-24T10:00:00.000Z', reason: 'daily' as const, bytes: 4_100_000 };
const status = (over: Partial<CopiesStatus>): CopiesStatus => ({
  database: { state: 'ok' }, folder: '/x/copies', copies: [copy], lastGood: copy, pending: null, lastResult: null, here: true, ...over,
});

function server(state: CopiesStatus) {
  const calls: string[] = [];
  globalThis.fetch = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push(`${init?.method ?? 'GET'} ${url}`);
    const data = url === '/api/copies/restore' ? { token: 't' } : state;
    return { ok: true, status: 200, json: async () => ({ success: true, data }) };
  }) as unknown as typeof fetch;
  return calls;
}
afterEach(cleanup);

const error = (props = {}) => <FloorError title="Neon" error="database disk image is malformed" onRetry={() => {}} {...props} />;

describe('the start screen', () => {
  it('says the database is damaged and restores only after a second press', async () => {
    const calls = server(status({ database: { state: 'damaged' } }));
    render(error());
    await waitFor(() => screen.getByTestId('damaged-database'));
    expect(screen.getByRole('alert').textContent).not.toContain('Nothing is lost');
    fireEvent.click(screen.getByText('Restore that copy'));
    expect(calls.some((c) => c.startsWith('POST'))).toBe(false);
    fireEvent.click(screen.getByText(/^Restore the copy from/));
    await waitFor(() => expect(calls).toContain('POST /api/copies/restore'));
  });

  it('does not repeat an earlier restore that went well, but says why the last one did not', async () => {
    server(status({ database: { state: 'damaged' }, lastResult: { ok: true, at: copy.at, message: 'Restored the copy from noon.' } }));
    render(error());
    await waitFor(() => screen.getByTestId('damaged-database'));
    expect(screen.queryByText(/Restored the copy/)).toBeNull();
    cleanup();
    server(status({ database: { state: 'damaged' }, lastResult: { ok: false, at: copy.at, message: 'Nothing was restored: a second Poof.' } }));
    render(error());
    await screen.findByText(/Nothing was restored/);
  });

  it('says there is no copy when there is none', async () => {
    server(status({ database: { state: 'damaged' }, copies: [], lastGood: null }));
    render(error());
    await waitFor(() => screen.getByText(/no good copy to restore/));
    expect(screen.queryByText('Restore that copy')).toBeNull();
  });

  it('says nothing is lost only for a database that was found whole', async () => {
    expect(plainReason('boom')).not.toContain('Nothing is lost');
    server(status({}));
    render(error());
    await waitFor(() => screen.getByText(/Nothing is lost/));
  });
});

describe('CopiesSection', () => {
  it('shows a waiting restore with what to do, and no second restore', async () => {
    server(status({ pending: { name: copy.name, askedAt: copy.at } }));
    render(<CopiesSection />);
    await waitFor(() => screen.getByText('Close Poof and start it again.'));
    expect(screen.queryByText('Restore')).toBeNull();
  });

  it('offers no restore to another device', async () => {
    server(status({ here: false }));
    render(<CopiesSection />);
    await waitFor(() => screen.getByText(/only on the computer Poof runs on/));
    expect(screen.queryByText('Restore')).toBeNull();
  });
});
