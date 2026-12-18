/**
 * Node side of the harness: serves `test/harness/` with an in-process vite server on a free port and
 * opens it in headless Chromium. Everything started here is closed by `close()` (no process is
 * spawned or killed by name). GL: `swiftshader` (software, deterministic, the golden basis) or
 * `gpu` (ANGLE on the host GPU, for the informational perf note).
 */
import { createServer as netServer } from 'node:net';
import { fileURLToPath } from 'node:url';
import { chromium, type Browser, type Page } from '@playwright/test';
import { createServer, type ViteDevServer } from 'vite';

const HARNESS = fileURLToPath(new URL('.', import.meta.url));
const STANDARD = fileURLToPath(new URL('../../../../', import.meta.url));
const PACKAGES = fileURLToPath(new URL('../../../', import.meta.url)).replace(/\\/g, '/');
const REPO_MODULES = fileURLToPath(new URL('../../../../../node_modules/', import.meta.url));

export type GlMode = 'swiftshader' | 'gpu';

export interface Harness {
  page: Page;
  url: string;
  errors: string[];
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

const GL_ARGS: Record<GlMode, string[]> = {
  swiftshader: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
  gpu: ['--use-angle=default', '--ignore-gpu-blocklist', '--enable-gpu'],
};

export async function openHarness(gl: GlMode = 'swiftshader'): Promise<Harness> {
  const port = await freePort();
  let server: ViteDevServer | undefined;
  let browser: Browser | undefined;
  try {
    server = await createServer({
      configFile: false,
      root: HARNESS,
      cacheDir: `${REPO_MODULES}.vite/pof-engine-pixi-harness`,
      logLevel: 'error',
      server: { host: '127.0.0.1', port, strictPort: true, fs: { allow: [STANDARD, REPO_MODULES] } },
      resolve: { alias: [{ find: /^@pof-std\/([a-z0-9-]+)$/, replacement: `${PACKAGES}$1/src/index.ts` }] },
      optimizeDeps: { include: ['pixi.js'] },
    });
    await server.listen();
    browser = await chromium.launch({ args: GL_ARGS[gl] });
    const page = await browser.newPage({ viewport: { width: 400, height: 260 } });
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(String(e)));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    const url = `http://127.0.0.1:${port}/`;
    await page.goto(url);
    await page.waitForFunction(() => window.__harness?.ready === true, null, { timeout: 90_000 });
    const b = browser;
    const s = server;
    return {
      page,
      url,
      errors,
      async close() {
        await b.close();
        await s.close();
      },
    };
  } catch (e) {
    await browser?.close();
    await server?.close();
    throw e;
  }
}
