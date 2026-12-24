// @vitest-environment jsdom
/** A read that fails after a good one keeps the good data on screen, and must say that it is old. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { useApiRead } from '@/components/workroom/apiRead';

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });
const answer = (body: unknown) => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) });
const isN = (v: unknown): v is { n: number } => !!v && typeof (v as { n?: unknown }).n === 'number';

describe('useApiRead', () => {
  it('carries the reason of a failed re-read beside the data it kept, until a good read', async () => {
    let body: unknown = { success: true, data: { n: 1 } };
    vi.stubGlobal('fetch', vi.fn(() => answer(body)));
    const { result } = renderHook(() => useApiRead('/api/x', isN));
    await waitFor(() => expect(result.current.read).toEqual({ kind: 'ok', data: { n: 1 } }));
    body = { success: false, error: 'disk is busy' };
    act(() => result.current.reread());
    await waitFor(() => expect(result.current.read).toEqual({ kind: 'ok', data: { n: 1 }, stale: 'disk is busy' }));
    body = { success: true, data: { n: 2 } };
    act(() => result.current.reread());
    await waitFor(() => expect(result.current.read).toEqual({ kind: 'ok', data: { n: 2 } }));
  });
});
