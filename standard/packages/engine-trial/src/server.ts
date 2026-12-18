/**
 * Serves the probe harness (`harness/`) with an in-process vite server on a free port. Everything started
 * here is closed by `close()`; nothing is spawned or killed by name.
 *
 *  - `host.html`  the host page: an ordinary page that frames the probe.
 *  - `frame.html` the game frame, sent with `Content-Security-Policy: sandbox allow-scripts`, so it is an
 *                 opaque origin even when opened top-level. With `isolation=document-isolation-policy` in its
 *                 query it also carries `Document-Isolation-Policy: isolate-and-credentialless`; the query can
 *                 only add that one header: the CSP is set the same way whatever the query says.
 *  - `/kernel/*`  the built wgpu kernel, `standard/kernels/poof-kernel/pkg/`, as static files (404 until
 *                 `npm run trial:kernel` has run; the wgpu executor reports `not-built` then).
 *
 * The frame is an opaque origin, so every module it loads is a CORS request with `Origin: null`; every
 * response carries `Access-Control-Allow-Origin: *`. That is a deliberate test-only widening on a
 * loopback-only server that lives as long as one probe run.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createServer as netServer } from 'node:net';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer, type Plugin, type ViteDevServer } from 'vite';

const HARNESS = fileURLToPath(new URL('../harness/', import.meta.url));
const STANDARD = fileURLToPath(new URL('../../../', import.meta.url));
const PACKAGES = fileURLToPath(new URL('../../', import.meta.url)).replace(/\\/g, '/');
const REPO_MODULES = fileURLToPath(new URL('../../../../node_modules/', import.meta.url));
const KERNEL_PKG = fileURLToPath(new URL('../../../kernels/poof-kernel/pkg/', import.meta.url));
const KERNEL_TYPES: Record<string, string> = {
  '.js': 'text/javascript',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
};

export const FRAME_PAGE_CSP = 'sandbox allow-scripts';
export const DOCUMENT_ISOLATION_POLICY = 'isolate-and-credentialless';
/** The query parameter (as `name=value`) that asks for the isolated variant of `frame.html`. */
export const DIP_QUERY = 'isolation=document-isolation-policy';
const [DIP_PARAM, DIP_VALUE] = DIP_QUERY.split('=') as [string, string];
/**
 * Vite's dev server resolves with the `development` condition, which maps `playcanvas` to its debug build
 * (`build/playcanvas.dbg/`). The harness measures what a game would ship, so it resolves `production` instead.
 */
const CLIENT_CONDITIONS = ['module', 'browser', 'production'];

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
        const url = new URL(req.url ?? '/', 'http://x');
        if (url.pathname === '/frame.html') {
          res.setHeader('content-security-policy', FRAME_PAGE_CSP);
          if (url.searchParams.get(DIP_PARAM) === DIP_VALUE) res.setHeader('document-isolation-policy', DOCUMENT_ISOLATION_POLICY);
        }
        next();
      });
    },
  };
}

/** Serves the built kernel's files at `/kernel/`: only .js, .wasm and .json, never outside `pkg/`, read per request. */
function kernelFiles(): Plugin {
  return {
    name: 'pof-trial-kernel',
    configureServer(server: ViteDevServer) {
      server.middlewares.use((req, res, next) => {
        const raw = new URL(req.url ?? '/', 'http://x').pathname;
        if (!raw.startsWith('/kernel/')) return next();
        let path = '';
        try {
          path = decodeURIComponent(raw);
        } catch {
          // A malformed escape names no file; it falls to the 404 below.
        }
        const file = resolve(KERNEL_PKG, `.${path.slice('/kernel'.length)}`);
        const type = KERNEL_TYPES[extname(file)];
        if (!file.startsWith(resolve(KERNEL_PKG) + sep) || type === undefined || !existsSync(file) || !statSync(file).isFile()) {
          res.statusCode = 404;
          res.end('not found');
          return;
        }
        const body = readFileSync(file);
        res.setHeader('content-type', type);
        res.setHeader('content-length', String(body.length));
        res.end(req.method === 'HEAD' ? undefined : body);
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
    resolve: { conditions: CLIENT_CONDITIONS, alias: [{ find: /^@pof-std\/([a-z0-9-]+)$/, replacement: `${PACKAGES}$1/src/index.ts` }] },
    optimizeDeps: {
      include: ['zod'],
      entries: [`${HARNESS}host.html`, `${HARNESS}frame.html`].map((p) => p.replace(/\\/g, '/')),
    },
    plugins: [trialHeaders(), kernelFiles()],
  });
  try {
    await server.listen();
  } catch (e) {
    await server.close();
    throw e;
  }
  return { url: `http://127.0.0.1:${port}/`, close: () => server.close() };
}
