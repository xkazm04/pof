import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { BRIDGE_PROTOCOL, type BridgeAiRequest, type BridgeAiResponse, type BridgeProvider } from '@pof-std/contracts';
import {
  DeviceStore,
  PairingCodes,
  memoryBackend,
  providerError,
  runChild,
  startBridgeServer,
  type BridgeProviderPlugin,
  type BridgeServerOptions,
  type DevicesFile,
  type RunningBridge,
} from '@pof-std/bridge';

/** Answers with the last message, or a fixed JSON value when the request carries a schema. */
export function echoProvider(id: BridgeProvider = 'claude-code', available = true): BridgeProviderPlugin {
  return {
    id,
    available: async () => ({ ok: available, detail: available ? 'fake 1.0' : 'not installed' }),
    run: async (req: BridgeAiRequest): Promise<BridgeAiResponse> => {
      const text = req.input.messages[req.input.messages.length - 1].content;
      const output = req.input.schema === undefined ? { text } : { text: '{"ok":true}', json: { ok: true } };
      return { pof: BRIDGE_PROTOCOL, ok: true, output, provider: id, model: 'fake-model', usage: { inputTokens: 3, outputTokens: 1 } };
    },
  };
}

/** Spawns a real child that never exits (it writes its own PID to a file first) through the spawn door. */
export function hangingProvider(pidFile: string): BridgeProviderPlugin {
  const script = "require('fs').writeFileSync(process.argv[1], String(process.pid)); setInterval(function () {}, 1000)";
  return {
    id: 'claude-code',
    available: async () => ({ ok: true, detail: 'fake hanging 1.0' }),
    run: async (_req, signal) => {
      const r = await runChild({ command: process.execPath, args: ['-e', script, pidFile], cwd: tmpdir(), env: process.env, signal });
      return r.aborted ? providerError('aborted') : providerError(`exited ${String(r.code)}`);
    },
  };
}

export function readPid(pidFile: string): number | undefined {
  return existsSync(pidFile) ? Number(readFileSync(pidFile, 'utf8')) : undefined;
}

export function isAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export async function waitFor(cond: () => boolean, ms = 5000): Promise<boolean> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (cond()) return true;
    await new Promise((r) => setTimeout(r, 50));
  }
  return cond();
}

export function tempDir(): string {
  return mkdtempSync(join(tmpdir(), 'poof-bridge-test-'));
}

export interface Harness {
  bridge: RunningBridge;
  url: string;
  devices: DeviceStore;
  codes: string[];
  clock: { t: number };
  close(): Promise<void>;
}

/** A bridge on a free loopback port, in-memory devices, codes 111111, 222222, ... */
export async function startHarness(over: Partial<BridgeServerOptions> = {}): Promise<Harness> {
  const clock = { t: Date.now() };
  let n = 0;
  const codes: string[] = [];
  const pairing = new PairingCodes({
    now: () => clock.t,
    generate: () => String(((n++ % 9) + 1) * 111111),
    onCode: (c) => codes.push(c),
  });
  const devices = new DeviceStore(memoryBackend<DevicesFile>());
  const bridge = await startBridgeServer({
    port: 0,
    hosts: ['127.0.0.1'],
    providers: [echoProvider()],
    devices,
    pairing,
    failDelayMs: 0,
    revocationSweepMs: 60_000,
    ...over,
  });
  return { bridge, url: bridge.urls[0], devices, codes, clock, close: () => bridge.close() };
}

export function post(url: string, body: unknown, token?: string, raw?: string): Promise<Response> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (token !== undefined) headers.Authorization = `Bearer ${token}`;
  return fetch(url, { method: 'POST', headers, body: raw ?? JSON.stringify(body) });
}

export function aiRequest(over: Partial<BridgeAiRequest> = {}): BridgeAiRequest {
  return {
    pof: BRIDGE_PROTOCOL,
    gameId: 'castra-clausa',
    capability: 'npc-line',
    input: { messages: [{ role: 'user', content: 'Reply with the single word: ok' }] },
    ...over,
  };
}

export async function pairDevice(h: Harness, name = 'test-phone'): Promise<string> {
  const code = h.codes[h.codes.length - 1];
  const r = await post(`${h.url}/pof-bridge/pair`, { pof: BRIDGE_PROTOCOL, code, deviceName: name });
  const body = (await r.json()) as { ok: boolean; token?: string };
  if (!body.ok || body.token === undefined) throw new Error(`pairing failed: ${JSON.stringify(body)}`);
  return body.token;
}
