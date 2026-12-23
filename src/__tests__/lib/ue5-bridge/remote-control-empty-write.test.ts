/**
 * Unreal answers an accepted property write with 200 and no body (WebRemoteControl.cpp,
 * HandleObjectPropertyRoute sets only the code). That was read as a broken reply, so a write
 * that had landed was reported as failed and invited a second one.
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { RemoteControlClient } from '@/lib/ue5-bridge/remote-control-client';

afterEach(() => { vi.restoreAllMocks(); });

const client = () => new RemoteControlClient('127.0.0.1', 30010);

describe('RemoteControlClient empty replies', () => {
  it('reads an accepted write (200, no body) as done', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 200 }));
    expect(await client().setProperty('/Game/A.A', 'Health', 5)).toEqual({ ok: true, data: null });
  });

  it('still reports a refused write', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 400 }));
    const r = await client().setProperty('/Game/A.A', 'Health', 5);
    expect(r).toMatchObject({ ok: false, kind: 'http-error', status: 400 });
  });

  it('a read with no body is still a broken reply', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('', { status: 200 }));
    expect(await client().getProperty('/Game/A.A', 'Health')).toMatchObject({ ok: false, kind: 'malformed-body' });
  });
});
