import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { TOOLS } from './tools/index.js';
import { LOCAL_ONLY } from './coverage.js';
import { connectMcp, backendReachable, anyGame, exampleCall, ORIGIN, type McpHandle } from './harness.js';

/**
 * The contract with a running Poof. Every tool with a static `example` is called through the real MCP server: it must
 * answer without error and with a structured payload. The same examples are the ones TOOLS-REFERENCE.md shows. All of
 * them read. It reads only the Poof POF_APP_ORIGIN names, and skips without one or when nothing answers there.
 */
const UP = await backendReachable();
const game = UP ? await anyGame() : null;

let mcp: McpHandle;
before(async () => {
  if (UP) mcp = await connectMcp();
});
after(async () => {
  await mcp?.close();
});

for (const tool of TOOLS.filter((t) => t.example)) {
  const args = exampleCall(tool, game);
  const skip = !ORIGIN ? 'no test address: set POF_APP_ORIGIN to the Poof these calls may read'
    : !UP ? `Poof is not reachable at ${ORIGIN}: start it there or set POF_APP_ORIGIN`
    : args === null ? 'this Poof holds no game' : false;
  test(`contract: ${tool.name}`, { skip }, async () => {
    const res = await mcp.call(tool.name, args!);
    assert.equal(res.isError, false, `${tool.name} errored: ${res.text.slice(0, 300)}`);
    // Only a tool that answers from its own process may answer in prose (the guide).
    if (res.json === undefined && tool.name in LOCAL_ONLY) return void assert.ok(res.text.length > 100);
    assert.equal(typeof res.json, 'object', `${tool.name}: expected an object or a list, got ${res.text.slice(0, 200)}`);
  });
}
