/**
 * Server-only: whether a seat's CLI can work on this computer, as far as can be known without a model call: it is on
 * the PATH, and its own status command (`claude auth status`, `codex login status`) says it is signed in. Anything
 * else is `unknown`, never "ready". The status runs with the environment a seat gets, so it reports that sign-in.
 */
import os from 'node:os';
import { childEnv, findOnPath, runChild, type ChildResult } from '@pof-std/bridge';
import { UI_TIMEOUTS } from '@/lib/constants';
import type { CliStatus } from '@/lib/council/view';
import type { SeatCli } from '@/lib/council/types';

type Probe = (cli: SeatCli) => Promise<CliStatus>;

const STATUS_ARGS: Partial<Record<SeatCli, string[]>> = { claude: ['auth', 'status'], codex: ['login', 'status'] };
const STRIP_ENV = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDECODE', 'CLAUDE_CODE_ENTRYPOINT', 'OPENAI_API_KEY', 'CODEX_API_KEY'];

/** What a status command's answer means. Exported for tests. */
export function readStatus(cli: SeatCli, r: Pick<ChildResult, 'code' | 'stdout' | 'stderr'>): CliStatus {
  const said = `${r.stdout}\n${r.stderr}`;
  if (cli === 'claude') {
    let doc: { loggedIn?: unknown; authMethod?: unknown } = {};
    try { doc = JSON.parse(r.stdout.slice(r.stdout.indexOf('{'))) as typeof doc; } catch { /* an older CLI: unknown */ }
    if (doc.loggedIn === true) return { state: 'ready', ...(/api.?key|console/i.test(String(doc.authMethod)) ? { apiKey: true } : {}) };
    return { state: doc.loggedIn === false ? 'not-signed-in' : 'unknown' };
  }
  if (/not logged in/i.test(said)) return { state: 'not-signed-in' };
  if (r.code === 0 && /logged in/i.test(said)) return { state: 'ready', ...(/api key/i.test(said) ? { apiKey: true } : {}) };
  return { state: 'unknown' };
}

const realProbe: Probe = async (cli) => {
  const args = STATUS_ARGS[cli];
  if (!args) return { state: 'unknown' };
  if (!findOnPath(cli)) return { state: 'not-installed' };
  const r = await runChild({ command: cli, args, cwd: os.tmpdir(), env: childEnv(STRIP_ENV), signal: AbortSignal.timeout(UI_TIMEOUTS.councilCliCheck) });
  return r.aborted || r.spawnError !== undefined ? { state: 'unknown' } : readStatus(cli, r);
};

let probe: Probe = realProbe;

/** Replace the probe (tests never start a CLI). No argument puts the real one back. */
export function configureCliProbe(next?: Probe): void {
  probe = next ?? realProbe;
}

export async function cliStatus(cli: SeatCli): Promise<CliStatus> {
  try {
    return await probe(cli);
  } catch {
    return { state: 'unknown' };
  }
}
