#!/usr/bin/env node
/**
 * pof-mcp — a stdio MCP server through which an agent keeps a game's facts in Poof and
 * works with its owner: the project status and the owner's click inbox, the Decision
 * Studio, the model council and the story graphs.
 *
 * It is a THIN adapter over the running Poof app (POF_APP_ORIGIN); the app and its
 * SQLite remain the source of truth. It drives no engine and makes no assets.
 */
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { ListToolsRequestSchema, CallToolRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { createPofClient, cancellable, PofApiError, originFromEnv } from './pofClient.js';
import { TOOLS, advertisedTools, toolVisibility, GROUPS_ENV } from './tools/index.js';
import { serverInstructions } from './tools/instructions.js';
import { unknownToolText } from './tools/removed.js';
import { argumentError } from './tools/validateArgs.js';
import { resultContent } from './tools/resultText.js';

const pof = createPofClient();

const server = new Server(
  { name: 'pof-mcp', version: '0.1.0' },
  { capabilities: { tools: {} }, instructions: serverInstructions(process.env[GROUPS_ENV]) },
);

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  // Groups gate WHICH tools are advertised; annotations describe the blast radius of each
  // one that is. Both survive: a host tiers consent per tool (tools/shared.ts) over the
  // surface an operator left enabled (tools/groups.ts).
  tools: advertisedTools().map((t) => ({
    name: t.name,
    description: t.description,
    inputSchema: t.inputSchema,
    annotations: t.annotations,
  })),
}));

/** A client that pipes its requests in and closes its end still gets the answers that come at once. */
const LAST_ANSWERS_MS = 2_000;

server.setRequestHandler(CallToolRequestSchema, async (req, extra) => {
  const vis = toolVisibility(req.params.name);
  const tool = TOOLS.find((t) => t.name === req.params.name);
  if (!tool) {
    return { content: [{ type: 'text', text: unknownToolText(req.params.name) }], isError: true };
  }
  if (!vis.visible) {
    // Refused, not silently run: the advertised list must stay the truth about what is callable.
    return {
      content: [{
        type: 'text',
        text: `Tool "${req.params.name}" is in the "${vis.group}" group, which is not enabled this session (${GROUPS_ENV}). Call pof_tool_groups to see every group and what it holds; enabling it needs a change to this server's MCP client config and a reconnect.`,
      }],
      isError: true,
    };
  }
  try {
    const args = (req.params.arguments ?? {}) as Record<string, unknown>;
    // In-band and not a protocol error: the model wrote the arguments, so the model is who can fix them.
    const refusal = argumentError(tool, args);
    if (refusal) return { content: [{ type: 'text', text: refusal }], isError: true };
    return { content: resultContent(tool, args, await tool.handler(args, cancellable(pof, extra.signal))) };
  } catch (e) {
    const msg = e instanceof PofApiError || e instanceof Error ? e.message : String(e);
    return { content: [{ type: 'text', text: `Error: ${msg}` }], isError: true };
  }
});

async function main(): Promise<void> {
  const transport = new StdioServerTransport();
  server.oninitialized = () => {
    const shown = advertisedTools().length;
    const trim = shown < TOOLS.length ? ` (${TOOLS.length - shown} hidden by ${GROUPS_ENV})` : '';
    // stdout is the JSON-RPC channel — only ever log to stderr.
    console.error(`pof-mcp connected · backend ${originFromEnv()} · ${shown} tools${trim}`);
  };
  await server.connect(transport);
  // Closing ends every waiting call (`extra.signal`): one may wait on Poof for minutes and would keep this process alive.
  process.stdin.once('end', () => { setTimeout(() => void server.close(), LAST_ANSWERS_MS).unref(); });
}

main().catch((e) => {
  console.error('pof-mcp fatal:', e);
  process.exit(1);
});
