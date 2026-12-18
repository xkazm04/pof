/**
 * Serves the probe harness (`harness/`) with an in-process vite server on a free port. Everything started
 * here is closed by `close()`; nothing is spawned or killed by name.
 *
 *  - `host.html`  the host page: an ordinary page that frames the probe.
 *  - `frame.html` the game frame, sent with `Content-Security-Policy: sandbox allow-scripts`, so it is an
 *                 opaque origin even when opened top-level.
 *
 * The frame is an opaque origin, so every module it loads is a CORS request with `Origin: null`; every
 * response carries `Access-Control-Allow-Origin: *`. That is a deliberate test-only widening on a
 * loopback-only server that lives as long as one probe run.
 */
import { createServer as netServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { createServer, type Plugin, type ViteDevServer } from 'vite';

const HARNESS = fileURLToPath(new URL('../harness/', import.meta.url));
const STANDARD = fileURLToPath(new URL('../../../', import.meta.url));
const PACKAGES = fileURLToPath(new URL('../../', import.meta.url)).replace(/\\/g, '/');
const REPO_MODULES = fileURLToPath(new URL('../../../../node_modules/', import.meta.url));

export const FRAME_PAGE_CSP = 'sandbox allow-scripts';

export interface TrialServer {
  /** Ends with `/`. */
  url: string;
  close(): Promise<void>;
}

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = netServer();
    s.unref();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const addr = s.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      s.close(() => resolve(port));
    });
  });
}

function trialHeaders(): Plugin {
  return {
    name: 'pof-trial-headers',
    configureServer(server: ViteDevServer) {
      server.middlewares.use((req, res, next) => {
        res.setHeader('access-control-allow-origin', '*');
        res.setHeader('cache-control', 'no-store');
        const path = new URL(req.url ?? '/', 'http://x').pathname;
        if (path === '/frame.html') res.setHeader('content-security-policy', FRAME_PAGE_CSP);
        next();
      });
    },
  };
}

export async function startTrialServer(): Promise<TrialServer> {
  const port = await freePort();
  const server = await createServer({
    configFile: false,
    root: HARNESS,
    appType: 'mpa',
    cacheDir: `${REPO_MODULES}.vite/pof-engine-trial-harness`,
    logLevel: 'error',
    clearScreen: false,
    server: {
      host: '127.0.0.1',
      port,
      strictPort: true,
      cors: false,
      hmr: false,
      ws: false,
      fs: { strict: true, allow: [STANDARD, REPO_MODULES] },
    },
    resolve: { alias: [{ find: /^@pof-std\/([a-z0-9-]+)$/, replacement: `${PACKAGES}$1/src/index.ts` }] },
    optimizeDeps: {
      include: ['zod'],
      entries: [`${HARNESS}host.html`, `${HARNESS}frame.html`].map((p) => p.replace(/\\/g, '/')),
    },
    plugins: [trialHeaders()],
  });
  try {
    await server.listen();
  } catch (e) {
    await server.close();
    throw e;
  }
  return { url: `http://127.0.0.1:${port}/`, close: () => server.close() };
}
