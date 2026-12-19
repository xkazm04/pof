/**
 * The dev player's vite server.
 *
 *  - `/`               the host page (`src/web/`): engine-host's host side + a status strip.
 *  - `/game/...`       the game folder. The page is served with `Content-Security-Policy: sandbox
 *                      allow-scripts`, so it is an opaque origin even when opened top-level.
 *  - `/__poof/game.json` the validated manifest.
 *
 * The game frame is an opaque origin, so every module it loads is a CORS request with
 * `Origin: null`; the server allows that origin (plus vite's localhost default). That is a
 * deliberate dev-only widening: any sandboxed page can read this dev server's files, as any
 * localhost page already could. Do not expose `--lan` on an untrusted network.
 */
import { readFileSync } from 'node:fs';
import { dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, defaultAllowedOrigins, type Plugin, type ViteDevServer } from 'vite';
import type { EngineGame, ParseResult } from '@pof-std/contracts';
import { readGameManifest } from './manifest.ts';

const HERE = dirname(fileURLToPath(import.meta.url));
const WEB_ROOT = join(HERE, 'web');
const STANDARD = resolve(HERE, '..', '..', '..');
const PACKAGES = join(STANDARD, 'packages');
const REPO = resolve(STANDARD, '..');

export const GAME_PAGE_CSP = 'sandbox allow-scripts';

export interface PlayServerOptions {
  gameDir: string;
  port: number;
  lan: boolean;
  /** Silence vite's logger (tests). */
  quiet?: boolean;
}

export type PlayServer = {
  game: EngineGame;
  local: string[];
  network: string[];
  port: number;
  close(): Promise<void>;
};

const toPosix = (p: string): string => p.split(sep).join('/');

function poofPlay(gameDir: string, getGame: () => EngineGame | undefined): Plugin {
  const fsBase = `/@fs/${toPosix(gameDir).replace(/^\/+/, '')}`;
  return {
    name: 'poof-play',
    configureServer(server: ViteDevServer) {
      server.middlewares.use((req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://x');
        if (url.pathname === '/__poof/game.json') {
          res.setHeader('content-type', 'application/json');
          res.setHeader('cache-control', 'no-store');
          res.end(JSON.stringify(getGame() ?? null));
          return;
        }
        if (url.pathname === '/game') {
          res.statusCode = 302;
          res.setHeader('location', '/game/');
          res.end();
          return;
        }
        if (url.pathname === '/game/' || url.pathname === '/game/index.html') {
          const html = readFileSync(join(gameDir, 'index.html'), 'utf8');
          server
            .transformIndexHtml('/game/index.html', html)
            .then((out) => {
              res.setHeader('content-type', 'text/html; charset=utf-8');
              res.setHeader('content-security-policy', GAME_PAGE_CSP);
              res.setHeader('cache-control', 'no-store');
              res.end(out);
            })
            .catch(next);
          return;
        }
        if (url.pathname.startsWith('/game/')) {
          const rest = decodeURIComponent(url.pathname.slice('/game/'.length));
          if (rest.split('/').some((s) => s === '..' || s === '')) {
            res.statusCode = 400;
            res.end('bad path');
            return;
          }
          req.url = `${fsBase}/${rest}${url.search}`;
        }
        next();
      });
    },
  };
}

/**
 * Inline (empty) PostCSS config. `configFile: false` does not stop vite searching upward for a
 * postcss.config, and in the Poof repo it finds the studio's Tailwind config at the root; in a light
 * copy (standard/ only, no root install) that plugin is absent and every page answered 500
 * (measured 2026-12-19). An inline object ends the search.
 */
export const PLAY_CSS = { postcss: { plugins: [] } } as const;

export async function createPlayServer(options: PlayServerOptions): Promise<{ ok: true; server: PlayServer } | { ok: false; problems: string[] }> {
  const gameDir = resolve(options.gameDir);
  let game: EngineGame | undefined;
  const vite = await createServer({
    configFile: false,
    css: { postcss: { plugins: [...PLAY_CSS.postcss.plugins] } },
    root: WEB_ROOT,
    appType: 'mpa',
    cacheDir: join(REPO, 'node_modules', '.vite', 'pof-engine-play'),
    logLevel: options.quiet === true ? 'silent' : 'info',
    clearScreen: false,
    resolve: {
      alias: [{ find: /^@pof-std\/([a-z0-9-]+)$/, replacement: `${toPosix(PACKAGES)}/$1/src/index.ts` }],
    },
    optimizeDeps: {
      include: ['zod'],
      entries: [join(WEB_ROOT, 'index.html'), join(gameDir, 'index.html')].map(toPosix),
    },
    server: {
      port: options.port,
      strictPort: false,
      host: options.lan ? '0.0.0.0' : '127.0.0.1',
      cors: { origin: ['null', defaultAllowedOrigins] },
      fs: { strict: true, allow: [STANDARD, gameDir, join(REPO, 'node_modules')] },
    },
    plugins: [poofPlay(gameDir, () => game)],
  });
  try {
    const contracts = (await vite.ssrLoadModule('@pof-std/contracts')) as { parseEngineGame: (x: unknown) => ParseResult<EngineGame> };
    const read = readGameManifest(gameDir, contracts.parseEngineGame);
    if (!read.ok) {
      await vite.close();
      return read;
    }
    game = read.game;
    await vite.listen();
  } catch (e) {
    await vite.close();
    return { ok: false, problems: [e instanceof Error ? e.message : String(e)] };
  }
  const addr = vite.httpServer?.address();
  const port = typeof addr === 'object' && addr !== null ? addr.port : options.port;
  return {
    ok: true,
    server: {
      game,
      local: vite.resolvedUrls?.local ?? [],
      network: vite.resolvedUrls?.network ?? [],
      port,
      close: () => vite.close(),
    },
  };
}
