/**
 * Server-only (fs): the MCP config a Claude session Poof starts is spawned with (a thought's turn).
 *
 * `<dir>/mcp.json` holds ONLY the pof-mcp server, copied from the PoF repo's `.mcp.json` entry, with
 * `POF_APP_ORIGIN` set to the origin the owner reached PoF on (so the tools call back into THIS server, on its
 * port) and `POF_OPERATOR_TOKEN` passed through when PoF runs with one (the tools' privileged POSTs need it).
 * The spawn adds `--strict-mcp-config`, so no ambient server (the UE MCP, a user server) reaches the session.
 * The file is rewritten only when its content would change (a new origin, a new token, a moved server entry).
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
  /** The PoF repo root whose `.mcp.json` names pof-mcp. Default `resolveGamesRoot(env)`. */
  repoRoot?: string;
}

/**
 * Write (or keep) `mcp.json` for `origin`; returns its path, or why it cannot be written.
 * `changed` says whether the file was (re)written.
 */
export function ensurePofMcpConfig(origin: string, deps: PofMcpDeps = {}): Result<{ path: string; changed: boolean }, string> {
  const env = deps.env ?? process.env;
  if (!ORIGIN.test(origin)) return err(`refused an MCP origin that is not http(s)://host[:port]: ${JSON.stringify(origin)}`);
  const source = path.join(deps.repoRoot ?? resolveGamesRoot(env), '.mcp.json');
  let entry: unknown;
  try {
    const doc = JSON.parse(fs.readFileSync(source, 'utf8')) as { mcpServers?: Record<string, unknown> };
    entry = doc.mcpServers?.[POF_MCP_SERVER];
  } catch (e) {
    return err(`cannot read ${source}: ${e instanceof Error ? e.message : 'parse failed'}`);
  }
  if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
    return err(`${source} declares no "${POF_MCP_SERVER}" server under mcpServers`);
  }
  const server = entry as Record<string, unknown>;
  const baseEnv = typeof server.env === 'object' && server.env !== null && !Array.isArray(server.env)
    ? (server.env as Record<string, string>) : {};
  const token = env.POF_OPERATOR_TOKEN;
  const config = {
    mcpServers: {
      [POF_MCP_SERVER]: {
        ...server,
        env: { POF_MCP_TOOL_GROUPS: THOUGHT_TOOL_GROUPS, ...baseEnv, POF_APP_ORIGIN: origin, ...(token ? { POF_OPERATOR_TOKEN: token } : {}) },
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
 * Written again each time, so a new operator token or server entry reaches the next turn.
 */
export function pofMcpConfigForTurn(deps: PofMcpDeps = {}): Result<string, string> {
  const r = ensurePofMcpConfig(originOnDisk(deps.env ?? process.env) ?? getAppOrigin(), deps);
  return r.ok ? ok(r.data.path) : r;
}
