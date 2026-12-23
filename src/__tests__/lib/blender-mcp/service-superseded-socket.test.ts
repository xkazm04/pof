/** Late events of a socket that was replaced or cancelled leave the live connection alone. Mock sockets only. */
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest';
const { FakeSocket } = await vi.hoisted(async () => {
  const { EventEmitter } = await import('events');
  class FakeSocket extends EventEmitter {
    static all: FakeSocket[] = [];
    destroyed = false;
    private onConnect: () => void = () => {};
    constructor() { super(); FakeSocket.all.push(this); }
    connect(_port: number, _host: string, cb: () => void) { this.onConnect = cb; return this; }
    destroy() { this.destroyed = true; return this; }
    write() { queueMicrotask(() => this.emit('data', Buffer.from('{"status":"success","result":{"objects":[]}}'))); return true; }
    open() { this.onConnect(); }
  }
  return { FakeSocket };
});
vi.mock('net', () => ({ default: { Socket: FakeSocket }, Socket: FakeSocket }));

import { getService, resetService } from '@/lib/blender-mcp/service';

beforeEach(() => { FakeSocket.all = []; resetService(); });
afterEach(() => { getService().disconnect(); resetService(); });

describe('BlenderMCPService: superseded sockets', () => {
  it('keeps the live connection when a replaced dial ends', async () => {
    const svc = getService();
    const first = svc.connect('127.0.0.1', 1001);
    const second = svc.connect('127.0.0.1', 1002);
    const [a, b] = FakeSocket.all;
    b.open();
    expect((await second).ok).toBe(true);
    a.emit('error', new Error('ECONNRESET'));
    a.emit('close');
    expect((await first).ok).toBe(false);
    expect(svc.getStatus()).toMatchObject({ connected: true, port: 1002 });
    expect((await svc.getSceneInfo()).ok).toBe(true);
  });

  it('a dial that completes after disconnect() does not come back to life', async () => {
    const svc = getService();
    const dial = svc.connect('127.0.0.1', 1001);
    svc.disconnect();
    FakeSocket.all[0].open();
    expect((await dial).ok).toBe(false);
    expect(svc.getStatus().connected).toBe(false);
    expect(FakeSocket.all[0].destroyed).toBe(true);
  });
});
