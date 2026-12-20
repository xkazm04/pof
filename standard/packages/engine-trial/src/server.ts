/**
 * Serves the probe harness (`harness/`) with an in-process vite server on a free port. Everything started
 * here is closed by `close()`; nothing is spawned or killed by name.
 *
 *  - `host.html`  the host page: an ordinary page that frames the probe.
 *  - `frame.html` the game frame, sent with `Content-Security-Policy: sandbox allow-scripts`, so it is an
 *                 opaque origin even when opened top-level. With `isolation=document-isolation-policy` in its
 *                 query it also carries `Document-Isolation-Policy: isolate-and-credentialless`; the query can
 *                 only add that one header: the CSP is set the same way whatever the query says.
 *  - `world.html` the world frame (`world.ts`), sent with the same CSP as `frame.html`.
 *  - `/kernel/*`  the built wgpu kernel, `standard/kernels/poof-kernel/pkg/`, as static files (404 until
 *                 `npm run trial:kernel` has run; the wgpu executor reports `not-built` then).
 *  - `/world/*`   the cooked world of `startTrialServer({ worldDir })`: `world.json`, `catalog.json`, `shards/*.json`,
 *                 `blobs/**` and `.refs/**`, nothing else, never outside the directory. `blobs/**` answers a single
 *                 `Range: bytes=a-b` with 206 and exactly those bytes, and 416 when the range does not lie inside the
 *                 file. These responses carry NO `Access-Control-Allow-Origin`, so the opaque-origin frame cannot read
 *                 them and only the same-origin host page can: the host fetches and verifies, the frame asks it. They
 *                 carry `Cross-Origin-Resource-Policy: same-origin` and `X-Content-Type-Options: nosniff`, 404s included.
 *  - `/__*`       vite's own endpoints (`/__open-in-editor`): answered 404, whatever the method.
 *  - `/codec/*`   three's `basis_transcoder.js` and `basis_transcoder.wasm` (code the frame and its worker need).
 *  - `/fixtures/textures/*` the six KTX2 texture fixtures and `fixtures.json` of `engine-stream/test/fixtures/`.
 *  - `/worker/decode.ts` the decode worker's entry (`engine-stream/src/decodeWorker.ts`), compiled by vite like every
 *                 harness module; the frame starts it from a classic Blob worker that loads this URL with `import()`.
 *
 * No route but `/world/` reaches the world: a request by any other route (a root path, `/@fs/`, `/@id/`) whose
 * file resolves under the served world directory or under the committed mini world fixture is answered 403 with no
 * CORS header, decided by resolved path, so the frame cannot read the world around the host through vite.
 *
 * The frame is an opaque origin, so every module it loads is a CORS request with `Origin: null`; every
 * response but `/world/*` carries `Access-Control-Allow-Origin: *`. That is a deliberate test-only widening on a
 * loopback-only server that lives as long as one probe run.
 */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { createServer as netServer } from 'node:net';
import { dirname, extname, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { IncomingMessage, ServerResponse } from 'node:http';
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
const BASIS_DIR = dirname(createRequire(import.meta.url).resolve('three/examples/jsm/libs/basis/basis_transcoder.js'));
const CODEC_FILES: Record<string, string> = { 'basis_transcoder.js': 'text/javascript', 'basis_transcoder.wasm': 'application/wasm' };
const TEXTURE_FIXTURES = fileURLToPath(new URL('../../engine-stream/test/fixtures/textures/', import.meta.url));
const FIXTURE_FILES: ReadonlySet<string> = new Set(['base', 'normal', 'orm', 'emissive', 'light', 'quad16'].map((n) => `${n}.ktx2`).concat('fixtures.json'));
const DECODE_WORKER = fileURLToPath(new URL('../../engine-stream/src/decodeWorker.ts', import.meta.url)).replace(/\\/g, '/');
/** The URL path the frame imports the decode worker's entry from. */
export const DECODE_WORKER_PATH = '/worker/decode.ts';
/** The world's files the server serves: the documents, the blobs and the references. */
const WORLD_PATH = /^(world\.json|catalog\.json|shards\/[^/]+\.json|blobs\/.+|\.refs\/.+)$/;
/** The committed mini world: never readable around the host, even when a copy of it is the world being served. */
const MINI_WORLD = fileURLToPath(new URL('../../engine-world/test/fixtures/mini-world/', import.meta.url));
/** The two harness pages that are the game frame: both are sent with exactly the sandbox CSP. */
const FRAME_PAGES: ReadonlySet<string> = new Set(['/frame.html', '/world.html']);

export interface TrialServerOptions {
  /** The cooked world served at `/world/`; without one every `/world/` path answers 404. */
  worldDir?: string;
}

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

/** Windows paths compare without case; elsewhere they compare as written. */
const fold = (p: string): string => (process.platform === 'win32' ? p.toLowerCase() : p);
/** True when `file` is `dir` or lies under it, after both are resolved. */
function within(dir: string, file: string): boolean {
  const d = fold(resolve(dir));
  const f = fold(resolve(file));
  return f === d || f.startsWith(d.endsWith(sep) ? d : d + sep);
}

/**
 * The file a request outside `/world/` would make vite read: `/@fs/<abs>` and `/@id/<abs>` name an absolute path, any
 * other path is relative to the harness root. Undefined for a malformed escape (vite refuses those itself).
 */
function viteFileOf(pathname: string): string | undefined {
  let path = '';
  try {
    path = decodeURIComponent(pathname);
  } catch {
    return undefined;
  }
  for (const prefix of ['/@fs/', '/@id/']) {
    if (path.startsWith(prefix)) {
      const rest = path.slice(prefix.length);
      return resolve(/^[A-Za-z]:/.test(rest) ? rest : `/${rest}`);
    }
  }
  return resolve(HARNESS, `.${path}`);
}

function trialHeaders(worldDir: string | undefined): Plugin {
  const guarded = [MINI_WORLD, ...(worldDir === undefined ? [] : [worldDir])];
  return {
    name: 'pof-trial-headers',
    configureServer(server: ViteDevServer) {
      server.middlewares.use((req, res, next) => {
        const url = new URL(req.url ?? '/', 'http://x');
        // Vite's own endpoints under `/__` (`/__open-in-editor` opens a file in the developer's editor) are no part of
        // the harness, and the sandboxed frame could reach them with a no-cors GET: none of them is served.
        if (url.pathname.startsWith('/__')) {
          res.statusCode = 404;
          res.end('not found');
          return;
        }
        if (url.pathname.startsWith('/world/')) {
          // The world is the host page's: another origin may not embed or read it, and its bytes are never sniffed into a type.
          res.setHeader('cross-origin-resource-policy', 'same-origin');
          res.setHeader('x-content-type-options', 'nosniff');
        } else {
          const file = viteFileOf(url.pathname);
          if (file !== undefined && guarded.some((d) => within(d, file))) {
            // The world by another route: refused, with no CORS header, whatever the file's name.
            res.statusCode = 403;
            res.end('forbidden: the world is served at /world/ only');
            return;
          }
        }
        // The world is the host page's to read: no CORS header, so the opaque frame's fetch of it fails.
        if (!url.pathname.startsWith('/world/')) res.setHeader('access-control-allow-origin', '*');
        res.setHeader('cache-control', 'no-store');
        if (FRAME_PAGES.has(url.pathname)) {
          res.setHeader('content-security-policy', FRAME_PAGE_CSP);
          if (url.searchParams.get(DIP_PARAM) === DIP_VALUE) res.setHeader('document-isolation-policy', DOCUMENT_ISOLATION_POLICY);
        }
        // The decode worker's entry lives in engine-stream; vite compiles it from its /@fs/ path like any module.
        if (url.pathname === DECODE_WORKER_PATH) req.url = `/@fs/${DECODE_WORKER.replace(/^\//, '')}${url.search}`;
        next();
      });
    },
  };
}

/** The file `rel` names under `dir`, or undefined when it is malformed, outside `dir`, or not a file. */
function fileUnder(dir: string, rel: string): string | undefined {
  let path = '';
  try {
    path = decodeURIComponent(rel);
  } catch {
    return undefined; // a malformed escape names no file
  }
  const root = resolve(dir);
  const file = resolve(root, `./${path}`);
  if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) return undefined;
  return file;
}

/** The world file `rel` names: under `dir`, and its path relative to `dir` (with `/`) one of WORLD_PATH's patterns. */
function worldFile(dir: string, rel: string): string | undefined {
  const file = fileUnder(dir, rel);
  if (file === undefined) return undefined;
  return WORLD_PATH.test(relative(resolve(dir), file).split(sep).join('/')) ? file : undefined;
}

function notFound(res: ServerResponse): void {
  res.statusCode = 404;
  res.end('not found');
}

/** Sends a whole file, or for a single satisfiable `Range: bytes=a-b` exactly those bytes (206); 416 for a range outside it. */
function sendFile(req: IncomingMessage, res: ServerResponse, file: string, type: string, ranges: boolean): void {
  const body = readFileSync(file);
  res.setHeader('content-type', type);
  const header = req.headers.range;
  const m = ranges && typeof header === 'string' ? /^bytes=(\d+)-(\d+)$/.exec(header.trim()) : null;
  if (ranges) res.setHeader('accept-ranges', 'bytes');
  if (m) {
    const start = Number(m[1]);
    const end = Number(m[2]);
    if (!(start <= end && end < body.length)) {
      res.statusCode = 416;
      res.setHeader('content-range', `bytes */${body.length}`);
      res.end();
      return;
    }
    const part = body.subarray(start, end + 1);
    res.statusCode = 206;
    res.setHeader('content-range', `bytes ${start}-${end}/${body.length}`);
    res.setHeader('content-length', String(part.length));
    res.end(req.method === 'HEAD' ? undefined : part);
    return;
  }
  res.setHeader('content-length', String(body.length));
  res.end(req.method === 'HEAD' ? undefined : body);
}

/** `/world/*` (the host page's only), `/codec/*` and `/fixtures/textures/*`, each read per request. */
function staticFiles(worldDir: string | undefined): Plugin {
  return {
    name: 'pof-trial-static',
    configureServer(server: ViteDevServer) {
      server.middlewares.use((req, res, next) => {
        const raw = new URL(req.url ?? '/', 'http://x').pathname;
        if (raw.startsWith('/world/')) {
          // The pattern is checked on the resolved file's path inside the world, never on the raw string, so an
          // escaped separator cannot carry a request from one pattern into another file.
          const file = worldDir === undefined ? undefined : worldFile(worldDir, raw.slice('/world/'.length));
          if (file === undefined || worldDir === undefined) return notFound(res);
          const type = extname(file) === '.json' ? 'application/json' : 'application/octet-stream';
          return sendFile(req, res, file, type, relative(resolve(worldDir), file).split(sep)[0] === 'blobs');
        }
        if (raw.startsWith('/codec/')) {
          const name = raw.slice('/codec/'.length);
          // Own keys only: `constructor` or `toString` name no codec file (an inherited property would be read as its type).
          const type = Object.hasOwn(CODEC_FILES, name) ? CODEC_FILES[name] : undefined;
          if (type === undefined) return notFound(res);
          return sendFile(req, res, resolve(BASIS_DIR, name), type, false);
        }
        if (raw.startsWith('/fixtures/textures/')) {
          const name = raw.slice('/fixtures/textures/'.length);
          if (!FIXTURE_FILES.has(name)) return notFound(res);
          return sendFile(req, res, resolve(TEXTURE_FIXTURES, name), name.endsWith('.json') ? 'application/json' : 'image/ktx2', false);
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

export async function startTrialServer(o: TrialServerOptions = {}): Promise<TrialServer> {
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
    optimizeDeps: { noDiscovery: true, include: [] },
    plugins: [trialHeaders(o.worldDir), kernelFiles(), staticFiles(o.worldDir)],
  });
  try {
    await server.listen();
  } catch (e) {
    await server.close();
    throw e;
  }
  return { url: `http://127.0.0.1:${port}/`, close: () => server.close() };
}
