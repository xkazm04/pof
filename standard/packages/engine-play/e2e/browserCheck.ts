/**
 * Browser check of the dev player with headless Chromium (not part of the vitest gate):
 *
 *   node standard/packages/engine-play/e2e/browserCheck.ts
 *
 * Starts `cli.ts sample` on a free port as a child process (and kills only that PID), opens the
 * host page, and asserts from the sandboxed frame's own log: hello -> welcome, a host save read
 * back, the AI request refused cleanly with no bridge running; reports what `local` does in the
 * opaque-origin frame; clicks Export and waits for the download on the host page; reloads and
 * reads the host save back (persistence on the host origin). Prints one JSON summary; exit 1 on
 * any failed expectation.
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const HERE = dirname(fileURLToPath(import.meta.url));
const CLI = join(HERE, '..', 'src', 'cli.ts');
const SAMPLE = join(HERE, '..', 'sample');

function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const a = s.address();
      const port = typeof a === 'object' && a !== null ? a.port : 0;
      s.close(() => resolve(port));
    });
  });
}

const port = await freePort();
const child = spawn(process.execPath, [CLI, SAMPLE, '--port', String(port)], { stdio: ['ignore', 'pipe', 'pipe'] });
let out = '';
child.stdout.on('data', (d: Buffer) => (out += d.toString()));
child.stderr.on('data', (d: Buffer) => (out += d.toString()));
const result: Record<string, unknown> = { port, pid: child.pid };
const failures: string[] = [];
const expectThat = (ok: boolean, what: string): void => {
  if (!ok) failures.push(what);
};

try {
  const url = await new Promise<string>((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`server did not start:\n${out}`)), 30_000);
    const check = (): void => {
      const m = /local:\s+(http\S+)/.exec(out);
      if (m?.[1]) {
        clearTimeout(t);
        resolve(m[1]);
      } else setTimeout(check, 100);
    };
    check();
    child.once('exit', (code) => reject(new Error(`server exited ${code}:\n${out}`)));
  });
  result.url = url;
  const browser = await chromium.launch({ headless: true });
  try {
    const context = await browser.newContext({ acceptDownloads: true });
    const page = await context.newPage();
    const console: string[] = [];
    page.on('console', (m) => console.push(`${m.type()}: ${m.text()}`));
    page.on('pageerror', (e) => console.push(`pageerror: ${e.message}`));
    await page.goto(url);
    const frame = page.frameLocator('#frame');
    const log = frame.locator('#log');
    await frame.locator('#log', { hasText: 'ai: ' }).waitFor({ timeout: 30_000 });
    const text = await log.innerText();
    result.frameLog = text.split('\n').filter((l) => l.length > 0);
    expectThat(/welcome: stores=host,file/.test(text), 'welcome lists host,file');
    expectThat(/host save: ok gold=42/.test(text), 'host save ok');
    expectThat(/host load: ok gold=42/.test(text), 'host load reads it back');
    expectThat(/ai: refused (no-provider|provider-error|not-granted|timeout)/.test(text), 'AI shows a clean refusal');
    result.local = /local[^\n]*/.exec(text)?.[0];
    result.strip = {
      tier: await page.getByTestId('tier').innerText(),
      stores: await page.getByTestId('stores').innerText(),
      ready: await page.getByTestId('ready').innerText(),
      issues: await page.getByTestId('issues').innerText(),
    };
    await page.waitForTimeout(1500);
    result.fps = await page.getByTestId('fps').innerText();
    result.bridge = await page.getByTestId('bridge').innerText();
    result.frameOrigin = await page.frames()[1]?.evaluate(() => self.origin);
    expectThat(result.frameOrigin === 'null', 'game frame is an opaque origin');

    const [download] = await Promise.all([page.waitForEvent('download', { timeout: 10_000 }), frame.locator('#b-export').click()]);
    result.download = download.suggestedFilename();
    expectThat(/^poof-sample-manual-1-.*\.poofsave\.json$/.test(download.suggestedFilename()), 'export downloads a .poofsave.json');

    // Persistence on the host origin: a fresh page load reads the save the last one wrote.
    await page.reload();
    await frame.locator('#log', { hasText: 'ai: ' }).waitFor({ timeout: 30_000 });
    result.reloadLog = (await log.innerText()).split('\n').filter((l) => l.startsWith('host'));
    expectThat((result.reloadLog as string[]).includes('host list: manual-1(v1)'), 'host save persists across a reload (host origin IndexedDB)');
    // What exactly the opaque-origin frame gets from IndexedDB.
    result.frameIndexedDb = await page.frames()[1]?.evaluate(async () => {
      try {
        const f = globalThis.indexedDB;
        const open = f.open('probe');
        return await new Promise<string>((resolve) => {
          open.onsuccess = () => resolve('opened');
          open.onerror = () => resolve(`onerror: ${open.error?.name ?? '?'}: ${open.error?.message ?? ''}`);
        });
      } catch (e) {
        return `threw: ${e instanceof Error ? `${e.name}: ${e.message}` : String(e)}`;
      }
    });
    result.frameLocalStorage = await page.frames()[1]?.evaluate(() => {
      try {
        return `ok: ${typeof globalThis.localStorage.length}`;
      } catch (e) {
        return `threw: ${e instanceof Error ? e.name : String(e)}`;
      }
    });
    // A paired device (token on the HOST origin) with no bridge running: the refusal names the bridge.
    await page.evaluate(() => localStorage.setItem('poof.bridge.token', 'x'.repeat(40)));
    await page.reload();
    await frame.locator('#log', { hasText: 'ai: ' }).waitFor({ timeout: 90_000 });
    result.pairedNoBridge = /ai: [^\n]*/.exec(await log.innerText())?.[0];
    expectThat(/ai: refused provider-error \(Poof Bridge is unreachable\)/.test(String(result.pairedNoBridge)), 'paired + no bridge -> provider-error');
    result.console = console.filter((c) => !c.includes('ERR_CONNECTION_REFUSED') && !c.includes('Failed to load resource'));
    result.consoleConnectionRefused = console.length - (result.console as string[]).length;
  } finally {
    await browser.close();
  }
} catch (e) {
  failures.push(e instanceof Error ? e.message : String(e));
} finally {
  child.kill();
}
result.failures = failures;
process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
process.exit(failures.length === 0 ? 0 : 1);
