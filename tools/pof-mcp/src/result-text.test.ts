import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { resultContent, RESULT_MAX_CHARS } from './tools/resultText.js';
import { connectMcp } from './harness.js';

/** What a tool's answer costs the agent that reads it: every character of it stays in the transcript. */

const schema = { properties: { graphId: {}, project: {}, limit: {}, full: {} }, required: ['graphId'] };
const tool = { name: 'pof_x', inputSchema: schema };
const text = (r: unknown, args: Record<string, unknown> = {}) => resultContent(tool, args, r).map((c) => c.text);

test('an answer is compact JSON, with no indentation to pay for', () => {
  const value = { steps: [{ step: 'A', status: 'pass' }], summary: { total: 1 } };
  assert.deepEqual(text(value), [JSON.stringify(value)]);
  assert.deepEqual(text('# A guide\n\nas text'), ['# A guide\n\nas text']);
});

test('an answer without data says so', () => {
  assert.deepEqual(text(undefined), ['Done. The app returned no data.']);
  assert.deepEqual(text(null), ['null']);
});

test('an answer over the limit keeps its shape, and the note counts what was left out', () => {
  const value = { total: 900, assets: Array.from({ length: 900 }, (_, i) => ({ path: `/Game/${i}`, note: 'x'.repeat(200) })), small: [1, 2, 3] };
  const [json, note] = text(value, { graphId: 'arc-1' });
  assert.ok(json.length <= RESULT_MAX_CHARS, `${json.length} characters`);
  const back = JSON.parse(json) as typeof value;
  assert.equal(back.total, 900);
  assert.deepEqual(back.small, [1, 2, 3], 'a short list is never cut');
  assert.deepEqual(back.assets[0], value.assets[0]);
  assert.ok(note.includes(`assets: ${back.assets.length} of 900`), note);
  assert.match(note, /project, limit/, 'the note names the arguments that narrow this tool');
  assert.doesNotMatch(note, /graphId/, 'an argument already given narrows nothing more');
});

test('a list answer stays a list, nested lists and long texts are cut and counted too', () => {
  const [json, note] = text(Array.from({ length: 300 }, () => ({ tags: Array.from({ length: 50 }, () => 'tag'), log: 'y'.repeat(3000) })));
  assert.ok(json.length <= RESULT_MAX_CHARS);
  assert.ok(Array.isArray(JSON.parse(json)));
  assert.match(note, /the list: \d+ of 300/);

  const [one, oneNote] = text({ log: 'z'.repeat(500_000) });
  assert.ok(one.length <= RESULT_MAX_CHARS);
  assert.match(oneNote, /log: \d+ of 500000 characters/);
});

test('a map with thousands of keys is cut as a list is', () => {
  const [json, note] = text({ byFile: Object.fromEntries(Array.from({ length: 5000 }, (_, i) => [`file-${i}`, 'v'.repeat(60)])) });
  assert.ok(json.length <= RESULT_MAX_CHARS);
  assert.match(note, /byFile: \d+ of 5000 entries/);
});

test('full: true is the caller asking for all of it', () => {
  const value = { rows: Array.from({ length: 2000 }, () => 'x'.repeat(100)) };
  assert.deepEqual(text(value, { full: true }), [JSON.stringify(value)]);
});

test('over stdio, a huge answer arrives shortened with its note', async () => {
  const reply = JSON.stringify({ success: true, data: { id: 'cr-1', outputs: Array.from({ length: 5000 }, (_, i) => ({ id: `o${i}`, text: 'n'.repeat(80) })) } });
  const server = http.createServer((_q, res) => { res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(reply); });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const mcp = await connectMcp({ POF_APP_ORIGIN: `http://127.0.0.1:${(server.address() as AddressInfo).port}` });
  try {
    const res = await mcp.call('pof_council_get', { runId: 'cr-1' });
    assert.equal(res.isError, false);
    assert.ok(res.text.length <= RESULT_MAX_CHARS, `${res.text.length} characters`);
    assert.equal((res.json as { outputs: Array<{ id: string }> }).outputs[0].id, 'o0');
  } finally {
    await mcp.close();
    server.closeAllConnections();
    server.close();
  }
});
