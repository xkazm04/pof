/** The trial server's port: found and taken in one step, so no other process can take it in between. */
import { createServer, type AddressInfo, type Server } from 'node:net';
import { afterEach, expect, it, vi } from 'vitest';
import { startTrialServer, type TrialServer } from '../src/server.ts';

/** A port another process holds, which a look-up of a free one answers as if it had been taken just after. */
let taken: number | undefined;
vi.mock('node:net', async (load) => {
  const real = await load<typeof import('node:net')>();
  return {
    ...real,
    createServer: () => {
      const s = real.createServer();
      const address = s.address.bind(s);
      s.address = () => (taken === undefined ? address() : { ...(address() as AddressInfo), port: taken });
      return s;
    },
  };
});

let holder: Server | undefined;
let server: TrialServer | undefined;
afterEach(async () => {
  taken = undefined;
  await server?.close();
  await new Promise<void>((r) => (holder ? holder.close(() => r()) : r()));
});

it('starts even when the port that looked free is taken before the server listens', async () => {
  holder = createServer();
  await new Promise<void>((r) => holder!.listen(0, '127.0.0.1', () => r()));
  const held = (holder.address() as AddressInfo).port;
  taken = held;
  server = await startTrialServer();
  expect(new URL(server.url).port).not.toBe(String(held));
  expect((await fetch(`${server.url}host.html`)).status).toBe(200);
}, 60_000);
