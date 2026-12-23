/** Both HTTP bridge managers: the answer to a first connect that comes after a disconnect changes nothing. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pofBridgeConnection } from '@/lib/pof-bridge/connection-manager';
import { ue5Connection } from '@/lib/ue5-bridge/connection-manager';

vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
afterEach(() => { vi.unstubAllGlobals(); });

describe.each([
  ['PoF bridge', pofBridgeConnection],
  ['UE5 Remote Control', ue5Connection],
] as const)('%s', (_name, connection) => {
  it('a refusal that arrives after the user disconnected is not shown as an error', async () => {
    let answer: (r: Response) => void = () => {};
    vi.stubGlobal('fetch', () => new Promise<Response>((done) => { answer = done; }));
    const connecting = connection.connect('127.0.0.1', 30999);
    connection.disconnect('test');
    answer(new Response('no', { status: 500 }));
    await connecting;
    expect(connection.getState().status).toBe('disconnected');
    expect(connection.getState().error).toBeNull();
  });
});
