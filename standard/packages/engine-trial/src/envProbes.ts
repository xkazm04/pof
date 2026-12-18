/**
 * Runs the environment probes (`harness/env.ts`) in the sandboxed game frame, per browser, in both isolation
 * variants: `none`, then `document-isolation-policy` (the server adds `Document-Isolation-Policy:
 * isolate-and-credentialless` to the frame document; the sandbox stays exactly `allow-scripts`). Browser launch
 * and page lifecycle are matrix.ts's own (`launchBrowser`, `forEachPage`).
 *
 * Never rejects for a browser: if a browser cannot launch or one of its pages yields no result, that browser
 * gives no records and the error goes to `onError` (default: the console). Its two records come together or
 * not at all. The trial server starts only once a browser has launched; if it cannot start, the run rejects.
 */
import type { Browser, Page } from '@playwright/test';
import type { TrialEnvResult } from '../harness/env.ts';
import type { TrialHostState } from '../harness/host.ts';
import { browserVersion, firstLine, forEachPage, launchBrowser } from './matrix.ts';
import { BROWSER_ORDER, ISOLATION_ORDER, type BrowserId, type EnvIsolation, type EnvProbe } from './report.ts';
import { DIP_QUERY, startTrialServer, type TrialServer } from './server.ts';

export interface EnvOptions {
  browsers?: BrowserId[];
  /** Default both, in `ISOLATION_ORDER`. */
  isolations?: EnvIsolation[];
  /** Firefox only, as in `runMatrix`. */
  headed?: boolean;
  /** The harness's own tests: make one probe (an `EnvProbe` field) hang or throw. */
  testHook?: { hang?: string; throw?: string };
  /** Tests only: replaces `launchBrowser`. */
  launcher?: (browser: BrowserId, headed: boolean) => Promise<Browser>;
  /** Where a browser's error goes; default `console.error`. */
  onError?: (browser: BrowserId, e: unknown) => void;
}

const LOAD_TIMEOUT_MS = 60_000;
/** Nine probes of at most 5 s each, run one after another, plus margin. */
const RESULT_TIMEOUT_MS = 60_000;

function envQuery(isolation: EnvIsolation, hook: EnvOptions['testHook']): string {
  const q = new URLSearchParams({ probe: 'env' });
  if (hook?.hang !== undefined) q.set('envHang', hook.hang);
  if (hook?.throw !== undefined) q.set('envThrow', hook.throw);
  return isolation === 'document-isolation-policy' ? `${q.toString()}&${DIP_QUERY}` : q.toString();
}

async function probePage(page: Page, baseUrl: string, query: string): Promise<TrialEnvResult> {
  await page.goto(`${baseUrl}host.html?${query}`, { waitUntil: 'load', timeout: LOAD_TIMEOUT_MS });
  const handle = await page.waitForFunction(() => window.__trial?.env, null, { timeout: RESULT_TIMEOUT_MS });
  return (await handle.jsonValue()) as NonNullable<TrialHostState['env']>;
}

/** Probes one launched browser; `server` is started on first use. The browser is closed here. */
async function probeBrowser(browser: Browser, id: BrowserId, o: EnvOptions, server: () => Promise<TrialServer>): Promise<EnvProbe[]> {
  try {
    const { url } = await server();
    const version = browserVersion(browser);
    const results = await forEachPage<EnvIsolation, EnvProbe | Error>(
      browser,
      o.isolations ?? ISOLATION_ORDER,
      async (page, isolation) => {
        const r = await probePage(page, url, envQuery(isolation, o.testHook));
        return { browser: id, browserVersion: version, isolation, ...r.probes };
      },
      (isolation, detail) => new Error(`${isolation}: ${detail}`),
    );
    const failed = results.find((r) => r instanceof Error);
    if (failed !== undefined) throw failed;
    return results as EnvProbe[];
  } finally {
    await browser.close().catch(() => {});
  }
}

export async function runEnvProbes(o: EnvOptions = {}): Promise<EnvProbe[]> {
  const browsers = o.browsers ?? BROWSER_ORDER;
  const onError = o.onError ?? ((b, e) => console.error(`environment probes, ${b}: ${firstLine(e)}`));
  const out: EnvProbe[] = [];
  // Started after the first browser has launched, so a run whose browsers all fail to launch starts no server.
  // A server that cannot start rejects the run (and every browser is closed first).
  let server: Promise<TrialServer> | undefined;
  const lazyServer = (): Promise<TrialServer> => (server ??= startTrialServer());
  try {
    for (const id of browsers) {
      let browser: Browser;
      try {
        browser = await (o.launcher ?? launchBrowser)(id, o.headed === true);
      } catch (e) {
        onError(id, e);
        continue;
      }
      try {
        out.push(...(await probeBrowser(browser, id, o, lazyServer)));
      } catch (e) {
        if (server !== undefined && (await server.then(() => false, () => true))) throw e;
        onError(id, e);
      }
    }
  } finally {
    await server?.then((s) => s.close(), () => {});
  }
  return out;
}
