/** Both HTTP bridge managers: what editor A said about itself is gone while B is dialled and when B fails. */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pofBridgeConnection } from '@/lib/pof-bridge/connection-manager';
import { ue5Connection } from '@/lib/ue5-bridge/connection-manager';

vi.mock('@/lib/logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() } }));
afterEach(() => { pofBridgeConnection.disconnect(); ue5Connection.disconnect(); vi.unstubAllGlobals(); });

const reply = (status: number, body: unknown) => vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify(body), { status })));

describe('connecting to another editor', () => {
  it('PoF bridge drops the old plugin info', async () => {
    reply(200, { pluginVersion: '1', engineVersion: '5.8', projectName: 'A' });
    await pofBridgeConnection.connect('127.0.0.1', 30998);
    expect(pofBridgeConnection.getState().pluginInfo?.projectName).toBe('A');
    reply(500, {});
    await pofBridgeConnection.connect('127.0.0.1', 30999);
    expect(pofBridgeConnection.getState()).toMatchObject({ status: 'reconnecting', pluginInfo: null });
  });

  it('Remote Control drops the old server info', async () => {
    reply(200, { version: '5.8', serverName: 'A' });
    await ue5Connection.connect('127.0.0.1', 30998);
    expect(ue5Connection.getState().info?.serverName).toBe('A');
    reply(500, {});
    await ue5Connection.connect('127.0.0.1', 30999);
    expect(ue5Connection.getState()).toMatchObject({ status: 'reconnecting', info: null });
  });
});
