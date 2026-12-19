import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseEngineGame } from '@pof-std/contracts';
import { connectHost, createHostCore, createLocalStore, createSaveStore, memoryKv, type ListenTarget } from '@pof-std/engine-host';
import { afterAll, describe, expect, it } from 'vitest';
import { DEFAULT_PORT, PLAY_CSS, createPlayServer, parseArgs, readGameManifest, type PlayServer } from '../src/index.ts';
import { runSample } from '../sample/sample.ts';

const SAMPLE = fileURLToPath(new URL('../sample', import.meta.url));

describe('engine-play args', () => {
  it('parses <gameDir> [--port N] [--lan]', () => {
    expect(parseArgs(['sample'])).toEqual({ ok: true, value: { gameDir: 'sample', port: DEFAULT_PORT, lan: false } });
    expect(parseArgs(['g', '--port', '6001', '--lan'])).toEqual({ ok: true, value: { gameDir: 'g', port: 6001, lan: true } });
    expect(parseArgs(['g', '--port=abc']).ok).toBe(false);
    expect(parseArgs([]).ok).toBe(false);
    expect(parseArgs(['a', 'b']).ok).toBe(false);
  });
});

describe('engine-play manifest', () => {
  it('accepts the sample', () => {
    const r = readGameManifest(SAMPLE, parseEngineGame);
    expect(r.ok).toBe(true);
  });

  it('refuses an invalid game.poof.json with its parse issues', () => {
    const dir = mkdtempSync(join(tmpdir(), 'poof-play-'));
    try {
      writeFileSync(join(dir, 'game.poof.json'), JSON.stringify({ format: 'pof.engine-game/1', id: 'X', title: 't', version: '1', data: [], saves: { stores: [] } }));
      writeFileSync(join(dir, 'index.html'), '<!doctype html>');
      const r = readGameManifest(dir, parseEngineGame);
      expect(r.ok).toBe(false);
      if (r.ok) return;
      expect(r.problems.some((p) => p.startsWith('game.poof.json.id:'))).toBe(true);
      expect(r.problems.some((p) => p.startsWith('game.poof.json.data:'))).toBe(true);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe('sample game logic against the broker', () => {
  it('walks hello -> welcome, host save + load, local unavailable here, AI refusal with the authored fallback', async () => {
    const read = readGameManifest(SAMPLE, parseEngineGame);
    if (!read.ok) throw new Error(read.problems.join('\n'));
    const listeners = new Set<(e: MessageEvent) => void>();
    const self: ListenTarget = { addEventListener: (_t, fn) => listeners.add(fn), removeEventListener: (_t, fn) => listeners.delete(fn) };
    const parent = { postMessage: (m: unknown) => void core.receive(structuredClone(m)) };
    const core = createHostCore({
      game: read.game,
      stores: { host: createSaveStore(memoryKv()) },
      send: (m) => {
        for (const fn of listeners) fn({ data: structuredClone(m), source: parent } as unknown as MessageEvent);
      },
    });
    const lines: string[] = [];
    await runSample({
      client: connectHost(parent, { gameId: 'poof-sample', engineVersion: '0.1.0', self, timeoutMs: 200 }),
      local: createLocalStore({ factory: () => undefined }),
      log: (l) => lines.push(l),
      now: () => '2026-12-18T12:00:00.000Z',
      authoredLine: 'authored',
    });
    expect(lines).toEqual([
      'welcome: stores=host ai=false',
      'host list: empty',
      'host save: ok gold=42',
      'host load: ok gold=42',
      'local: unavailable (IndexedDB is denied in this opaque-origin frame)',
      'ai: refused no-provider (this host has no model provider) -> authored: authored',
    ]);
  });
});

describe('engine-play light copy', () => {
  // A light copy (standard/ only, as START.md fetches it) has no root install, so the studio's Tailwind
  // PostCSS config at the repo root must never be picked up: the server pins an inline, empty config.
  // The behavioural proof is standard/packages/start/scripts/light-smoke.mjs (a real sparse clone).
  it('pins an inline PostCSS config with no plugins', () => {
    expect(PLAY_CSS).toEqual({ postcss: { plugins: [] } });
  });
});

describe('engine-play server', () => {
  let server: PlayServer | undefined;
  afterAll(async () => {
    await server?.close();
  });

  it('serves the host page, the manifest, and the game page with a sandbox CSP', async () => {
    const r = await createPlayServer({ gameDir: SAMPLE, port: 47_950, lan: false, quiet: true });
    if (!r.ok) throw new Error(r.problems.join('\n'));
    server = r.server;
    const base = `http://127.0.0.1:${server.port}`;
    const host = await fetch(`${base}/`);
    expect(await host.text()).toContain('id="frame"');
    expect(await (await fetch(`${base}/__poof/game.json`)).json()).toMatchObject({ id: 'poof-sample' });
    const page = await fetch(`${base}/game/`, { headers: { origin: 'null' } });
    expect(page.headers.get('content-security-policy')).toBe('sandbox allow-scripts');
    const main = await fetch(`${base}/game/main.ts`, { headers: { origin: 'null' } });
    expect(main.status).toBe(200);
    expect(main.headers.get('access-control-allow-origin')).toBe('null');
    expect((await fetch(`${base}/game/../package.json`)).status).not.toBe(200);
  }, 30_000);
});
