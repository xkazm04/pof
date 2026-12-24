/**
 * Test harness: connect an MCP SDK Client to a freshly-spawned pof-mcp server over stdio,
 * and detect whether the PoF backend is reachable (so integration tests skip cleanly when
 * it isn't). Not a test file itself — imported by the *.test.ts / *.itest.ts suites.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { createRequire } from 'node:module';
import { EXAMPLE_GAME, type ToolDef } from './tools/shared.js';

// The floor under every test (no paid program, no request off this machine), for this process and the servers it
// starts. `dist/harness.js` and `src/harness.ts` sit the same number of folders under the repository.
createRequire(import.meta.url)('../../../src/__tests__/helpers/spendFloor.cjs');

const here = dirname(fileURLToPath(import.meta.url));
/** dist/index.js sits next to dist/harness.js (flat dist output). */
export const SERVER_ENTRY = join(here, 'index.js');

/** The Poof the tests may talk to: stated, never assumed. The server's own default is the owner's running Poof. */
export const ORIGIN = (process.env.POF_APP_ORIGIN || '').replace(/\/$/, '');

/** For a test that asks nothing of Poof: nothing listens here. */
export const NO_POOF = 'http://127.0.0.1:1';

/** The address a test stated, or a refusal. */
export function testOrigin(env: Record<string, string | undefined> = {}): string {
  const origin = env.POF_APP_ORIGIN || ORIGIN;
  if (origin) return origin.replace(/\/$/, '');
  throw new Error(
    'A pof-mcp test needs an explicit Poof address, or it would talk to the running Poof on port 3001: ' +
      'pass { POF_APP_ORIGIN } to connectMcp (NO_POOF when the test asks nothing of Poof), or set POF_APP_ORIGIN.',
  );
}

/** Best-effort: is the PoF backend serving its API? */
export async function backendReachable(timeoutMs = 2500): Promise<boolean> {
  if (!ORIGIN) return false;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), timeoutMs);
    const res = await fetch(`${ORIGIN}/api/games`, { signal: ctrl.signal });
    clearTimeout(t);
    return res.ok;
  } catch {
    return false;
  }
}

/** A game this Poof holds, for the examples that need one: a registered one before a sample, or null when it has none. */
export async function anyGame(): Promise<string | null> {
  const { data } = await (await fetch(`${testOrigin()}/api/games`)).json() as { data?: { games?: Array<{ id: string; builtIn?: boolean }> } };
  const games = data?.games ?? [];
  return (games.find((g) => !g.builtIn) ?? games[0])?.id ?? null;
}

/** A tool's example as a call this Poof can answer: the example's game replaced by `game`. Null when it needs one and there is none. */
export function exampleCall(tool: Pick<ToolDef, 'example'>, game: string | null): Record<string, unknown> | null {
  const args = tool.example?.args ?? {};
  if (!Object.values(args).includes(EXAMPLE_GAME)) return args;
  return game === null ? null : Object.fromEntries(Object.entries(args).map(([k, v]) => [k, v === EXAMPLE_GAME ? game : v]));
}

export interface ToolCallResult {
  isError: boolean;
  text: string;
  json: any;
}

export interface McpHandle {
  call(name: string, args?: Record<string, unknown>): Promise<ToolCallResult>;
  listTools(): Promise<Array<{ name: string; description?: string; inputSchema: any; annotations?: any }>>;
  /** What the server told the client when it connected. */
  instructions(): string | undefined;
  close(): Promise<void>;
}

/** Spawn the built server and return a connected client. It needs a stated address (`testOrigin`). */
export async function connectMcp(env: Record<string, string | undefined> = {}): Promise<McpHandle> {
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: [SERVER_ENTRY],
    env: { ...process.env, ...env, POF_APP_ORIGIN: testOrigin(env) } as Record<string, string>,
    stderr: 'ignore',
  });
  const client = new Client({ name: 'pof-mcp-test', version: '0.1.0' }, { capabilities: {} });
  await client.connect(transport);

  return {
    async call(name, args = {}) {
      const res: any = await client.callTool({ name, arguments: args });
      const text: string = res?.content?.[0]?.text ?? '';
      let json: any;
      try {
        json = JSON.parse(text);
      } catch {
        json = undefined;
      }
      return { isError: res?.isError === true, text, json };
    },
    async listTools() {
      const res: any = await client.listTools();
      return res.tools;
    },
    instructions: () => client.getInstructions(),
    async close() {
      await client.close();
    },
  };
}
