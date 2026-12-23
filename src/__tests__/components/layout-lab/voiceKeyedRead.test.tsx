// @vitest-environment jsdom
/**
 * The Voice room re-reads every few seconds. One failed read used to replace the queue and the open line with
 * an error, which unmounted the Generate form and dropped the direction being typed.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, renderHook, waitFor } from '@testing-library/react';
import { useKeyedRead } from '@/components/layout-lab/game/voice/voiceRoomData';

const answers: Array<() => unknown> = [];
const ok = (data: unknown) => () => ({ ok: true, status: 200, json: async () => ({ success: true, data }) });
const bad = (error: string) => () => ({ ok: false, status: 500, json: async () => ({ success: false, error }) });
vi.stubGlobal('fetch', vi.fn(async () => (answers.length > 1 ? answers.shift()! : answers[0])()));

afterEach(() => { cleanup(); answers.length = 0; });

describe('useKeyedRead', () => {
  it('a failed re-read keeps the data on screen and says why it is old; the next good read clears that', async () => {
    answers.push(ok({ n: 1 }));
    const { result } = renderHook(() => useKeyedRead<{ n: number }>('/api/x'));
    await waitFor(() => expect(result.current.read).toEqual({ kind: 'ready', data: { n: 1 } }));

    answers.splice(0, 1, bad('server restarting'));
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.read).toEqual({ kind: 'ready', data: { n: 1 }, stale: 'server restarting' }));

    answers.splice(0, 1, ok({ n: 2 }));
    act(() => result.current.reload());
    await waitFor(() => expect(result.current.read).toEqual({ kind: 'ready', data: { n: 2 } }));
  });

  it('a first read that fails is an error, and another address never keeps the old one\'s data', async () => {
    answers.push(ok({ n: 1 }));
    const { result, rerender } = renderHook(({ url }) => useKeyedRead<{ n: number }>(url), { initialProps: { url: '/api/x' } });
    await waitFor(() => expect(result.current.read.kind).toBe('ready'));
    answers.splice(0, 1, bad('gone'));
    rerender({ url: '/api/y' });
    await waitFor(() => expect(result.current.read).toEqual({ kind: 'error', reason: 'gone' }));
  });
});
