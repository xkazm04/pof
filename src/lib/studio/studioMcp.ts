/**
 * Server-only (fs): the MCP config a Studio thread's Claude session is spawned with, and Studio's own folder.
 * Spark game-cockpit Phase B (WP-B1b).
 *
 * `<studioDir>/mcp.json` holds ONLY the pof-mcp server, copied from the PoF repo's `.mcp.json` entry, with
 * `POF_APP_ORIGIN` set to the origin the owner reached PoF on (so the tools call back into THIS server, on its
 * port) and `POF_OPERATOR_TOKEN` passed through when PoF runs with one (the tools' privileged POSTs need it).
 * The spawn adds `--strict-mcp-config`, so no ambient server (the UE MCP, a user server) reaches the session.
 * The file is rewritten only when its content would change (a new origin, a new token, a moved server entry).
 *
 * `studioDir` derives from `resolveDbPath` (`~/.pof/studio` by default), so a test that redirects `POF_DB_PATH`
 * redirects it too; `POF_STUDIO_DIR` overrides it outright.
 */
import fs from 'node:fs';
import path from 'node:path';
import { resolveDbPath } from '@/lib/db';
import { resolveGamesRoot } from '@/lib/games/intake/files';
import { getAppOrigin } from '@/lib/constants';
import { ok, err, type Result } from '@/types/result';

type Env = Readonly<Record<string, string | undefined>>;

export const STUDIO_MCP_SERVER = 'pof-mcp';

export function studioDir(env: Env = process.env): string {
  return env.POF_STUDIO_DIR || path.join(path.dirname(resolveDbPath(env)), 'studio');
}

/** Where Studio sessions' terminal logs go (never inside the game worktree). */
export function studioLogDir(env: Env = process.env): string {
  return path.join(studioDir(env), 'logs');
}

export function studioMcpConfigPath(env: Env = process.env): string {
  return path.join(studioDir(env), 'mcp.json');
}

/** `http(s)://host[:port]` and nothing else: the origin is written into a config a process runs with. */
const ORIGIN = /^https?:\/\/[A-Za-z0-9.-]+(:\d{1,5})?$|^https?:\/\/\[[0-9A-Fa-f:.]+\](:\d{1,5})?$/;

export interface StudioMcpDeps {
  env?: Env;
  /** The PoF repo root whose `.mcp.json` names pof-mcp. Default `resolveGamesRoot(env)`. */
  repoRoot?: string;
}

/**
 * Write (or keep) `<studioDir>/mcp.json` for `origin`; returns its path, or why it cannot be written.
 * `changed` says whether the file was (re)written.
 */
export function ensureStudioMcpConfig(origin: string, deps: StudioMcpDeps = {}): Result<{ path: string; changed: boolean }, string> {
  const env = deps.env ?? process.env;
  if (!ORIGIN.test(origin)) return err(`refused an MCP origin that is not http(s)://host[:port]: ${JSON.stringify(origin)}`);
  const source = path.join(deps.repoRoot ?? resolveGamesRoot(env), '.mcp.json');
  let entry: unknown;
  try {
    const doc = JSON.parse(fs.readFileSync(source, 'utf8')) as { mcpServers?: Record<string, unknown> };
    entry = doc.mcpServers?.[STUDIO_MCP_SERVER];
  } catch (e) {
    return err(`cannot read ${source}: ${e instanceof Error ? e.message : 'parse failed'}`);
  }
  if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
    return err(`${source} declares no "${STUDIO_MCP_SERVER}" server under mcpServers`);
  }
  const server = entry as Record<string, unknown>;
  const baseEnv = typeof server.env === 'object' && server.env !== null && !Array.isArray(server.env)
    ? (server.env as Record<string, string>) : {};
  const token = env.POF_OPERATOR_TOKEN;
  const config = {
    mcpServers: {
      [STUDIO_MCP_SERVER]: {
        ...server,
        env: { ...baseEnv, POF_APP_ORIGIN: origin, ...(token ? { POF_OPERATOR_TOKEN: token } : {}) },
      },
    },
  };
  const file = studioMcpConfigPath(env);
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

/**
 * The config path a turn spawns with: the file the last owner request wrote, or (when none exists yet, e.g. a turn
 * started by the decisions-answer hook before any Studio request) one written for the server's own origin.
 */
export function studioMcpConfigForTurn(deps: StudioMcpDeps = {}): Result<string, string> {
  const file = studioMcpConfigPath(deps.env ?? process.env);
  if (fs.existsSync(file)) return ok(file);
  const r = ensureStudioMcpConfig(getAppOrigin(), deps);
  return r.ok ? ok(r.data.path) : r;
}
