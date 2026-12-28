/**
 * Server-only (fs): the MCP config a Claude session Poof starts is spawned with (a thought's turn).
 *
 * `<dir>/mcp.json` holds ONLY the pof-mcp server: the one built in this Poof's own folder (a path somebody wrote down is
 * right on one computer), run by the Node that runs Poof, with `POF_APP_ORIGIN` set to the origin the owner reached PoF
 * on (so the tools call back into THIS server, on its port) and `POF_OPERATOR_TOKEN` passed through when PoF runs with
 * one (the tools' privileged POSTs need it).
 * The spawn adds `--strict-mcp-config`, so no ambient server (the UE MCP, a user server) reaches the session.
 * The file is rewritten only when its content would change (a new origin, a new token, a moved Poof).
 *
 * The folder derives from `resolveDbPath` (`~/.pof/studio` by default), so a test that redirects `POF_DB_PATH`
 * redirects it too; `POF_STUDIO_DIR` overrides it outright. Folder and variable keep the Studio's name: files exist there.
 */
import fs from 'node:fs';
import path from 'node:path';
import { resolveDbPath } from '@/lib/db';
import { resolveGamesRoot } from '@/lib/games/gamesRoot';
import { getAppOrigin } from '@/lib/constants';
import { ok, err, type Result } from '@/types/result';

type Env = Readonly<Record<string, string | undefined>>;

const POF_MCP_SERVER = 'pof-mcp';
/** Where the tools are in a checkout; `npm run build` there makes the file (it is not in git). */
const TOOLS_DIR = path.join('tools', POF_MCP_SERVER);
const serverIn = (checkout: string) => path.join(checkout, TOOLS_DIR, 'dist', 'index.js');
/** The tool groups a thought is shown: what it reads and writes for the Floor Plan. A model council spends a call per seat, so only the owner's own session starts one. */
const THOUGHT_TOOL_GROUPS = 'status,decide,story';

/** The folder of the config and of the Studio's terminal logs. */
export function agentRunDir(env: Env = process.env): string {
  return env.POF_STUDIO_DIR || path.join(path.dirname(resolveDbPath(env)), 'studio');
}

export function pofMcpConfigPath(env: Env = process.env): string {
  return path.join(agentRunDir(env), 'mcp.json');
}

/** `http(s)://host[:port]` and nothing else: the origin is written into a config a process runs with. */
const ORIGIN = /^https?:\/\/[A-Za-z0-9.-]+(:\d{1,5})?$|^https?:\/\/\[[0-9A-Fa-f:.]+\](:\d{1,5})?$/;

export interface PofMcpDeps {
  env?: Env;
  /** The PoF repo root that holds `tools/pof-mcp`. Default `resolveGamesRoot(env)`. */
  repoRoot?: string;
}

const rootOf = (deps: PofMcpDeps) => path.resolve(deps.repoRoot ?? resolveGamesRoot(deps.env ?? process.env));

/** The main checkout around a git worktree (there `.git` is a file that names it), else null. */
function mainCheckout(root: string): string | null {
  try {
    const main = /^gitdir:\s*(.+?)[\\/]\.git[\\/]worktrees[\\/]/m.exec(fs.readFileSync(path.join(root, '.git'), 'utf8'))?.[1];
    return main ? path.resolve(root, main) : null;
  } catch { return null; }
}

/** The built tools of this Poof, or null. A worktree is never installed: without its own it uses the main checkout's. */
function builtServer(root: string): string | null {
  const main = mainCheckout(root);
  return [serverIn(root), ...(main ? [serverIn(main)] : [])].find((file) => fs.existsSync(file)) ?? null;
}

/**
 * Write (or keep) `mcp.json` for `origin`; returns its path, or why it cannot be written.
 * `changed` says whether the file was (re)written. Tools that are not built yet do not stop it: the address the owner
 * is on is kept for the turn that starts once they are (`pofMcpConfigForTurn` refuses until then).
 */
export function ensurePofMcpConfig(origin: string, deps: PofMcpDeps = {}): Result<{ path: string; changed: boolean }, string> {
  const env = deps.env ?? process.env;
  if (!ORIGIN.test(origin)) return err(`refused an MCP origin that is not http(s)://host[:port]: ${JSON.stringify(origin)}`);
  const root = rootOf(deps), token = env.POF_OPERATOR_TOKEN;
  const config = {
    mcpServers: {
      [POF_MCP_SERVER]: {
        type: 'stdio',
        command: process.execPath,
        args: [builtServer(root) ?? serverIn(root)],
        env: { POF_MCP_TOOL_GROUPS: THOUGHT_TOOL_GROUPS, POF_APP_ORIGIN: origin, ...(token ? { POF_OPERATOR_TOKEN: token } : {}) },
      },
    },
  };
  const file = pofMcpConfigPath(env);
  const text = `${JSON.stringify(config, null, 2)}\n`;
  try {
    if (fs.existsSync(file) && fs.readFileSync(file, 'utf8') === text) return ok({ path: file, changed: false });
    fs.mkdirSync(path.dirname(file), { recursive: true });
    // Holds the operator token when one is set: owner-only where the platform honours the mode.
    fs.writeFileSync(file, text, { encoding: 'utf8', mode: 0o600 });
    return ok({ path: file, changed: true });
  } catch (e) {
    return err(`cannot write ${file}: ${e instanceof Error ? e.message : 'write failed'}`);
  }
}

/** The origin the file on disk was written for, or null (no file, or one that cannot be read). */
function originOnDisk(env: Env): string | null {
  try {
    const doc = JSON.parse(fs.readFileSync(pofMcpConfigPath(env), 'utf8')) as { mcpServers?: Record<string, { env?: Record<string, unknown> }> };
    const origin = doc.mcpServers?.[POF_MCP_SERVER]?.env?.POF_APP_ORIGIN;
    return typeof origin === 'string' && ORIGIN.test(origin) ? origin : null;
  } catch {
    return null;
  }
}

/**
 * The config path a turn spawns with. The routes that send, resume or review a thought write it for the origin the
 * owner is on (`ensurePofMcpConfig`); a turn the runner starts by itself keeps that origin, or takes the server's own.
 * Written again each time, so a new operator token reaches the next turn. Refused while the tools are not built: a
 * session without them can hand nothing in, and would spend its whole budget of turns before anybody heard of it.
 */
export function pofMcpConfigForTurn(deps: PofMcpDeps = {}): Result<string, string> {
  const root = rootOf(deps);
  if (!builtServer(root)) return err(`Poof's own tools are not built yet, and without them the run cannot hand its work in. In ${path.join(root, TOOLS_DIR)} run "npm install", then "npm run build". Then press Resume`);
  const r = ensurePofMcpConfig(originOnDisk(deps.env ?? process.env) ?? getAppOrigin(), deps);
  return r.ok ? ok(r.data.path) : r;
}
