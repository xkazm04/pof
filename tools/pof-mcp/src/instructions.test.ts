import test from 'node:test';
import assert from 'node:assert/strict';
import { connectMcp, NO_POOF } from './harness.js';
import { TOOLS } from './tools/index.js';
import { groupOf, GROUPS_ENV } from './tools/groups.js';

/** What a session is told when it connects, before it has read one tool description. */

async function told(groups: string | undefined) {
  const mcp = await connectMcp({ POF_APP_ORIGIN: NO_POOF, [GROUPS_ENV]: groups ?? '' });
  try {
    return { text: mcp.instructions() ?? '', advertised: (await mcp.listTools()).map((t) => t.name) };
  } finally {
    await mcp.close();
  }
}

test('a session in a game folder is told where to start and to read the inbox every turn', async () => {
  const { text } = await told(undefined);
  assert.match(text, /poof_status_guide/);
  assert.match(text, /every turn with poof_status_get/);
  assert.match(text, /never mark your own work proven/);
  assert.ok(text.split(/\s+/).length <= 170, `${text.split(/\s+/).length} words, paid for in every session`);
});

test('a trimmed session is told only about tools it has', async () => {
  for (const groups of ['status,decide,council', 'council', 'story']) {
    const { text, advertised } = await told(groups);
    const named = [...new Set(text.match(/\bpoo?f_[a-z_]+\b/g) ?? [])];
    assert.ok(text.length > 0, groups);
    assert.deepEqual(named.filter((n) => !TOOLS.some((t) => t.name === n)), [], 'names a tool that does not exist');
    assert.deepEqual(named.filter((n) => !advertised.includes(n)), [], `${groups}: ${named.map((n) => `${n} (${groupOf(n)})`).join(', ')}`);
  }
});
