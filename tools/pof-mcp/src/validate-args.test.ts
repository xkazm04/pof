import test from 'node:test';
import assert from 'node:assert/strict';
import { TOOLS } from './tools/index.js';
import { argumentError } from './tools/validateArgs.js';
import { connectMcp } from './harness.js';

/**
 * The published schema is a contract the server keeps: a call that breaks it is answered with what is wrong and
 * what is accepted. It used to reach the handler, which left the bad value out and answered a different question
 * (`explorationid` listed everything, `limit: "5"` gave the default page).
 */

const tool = (name: string) => {
  const t = TOOLS.find((x) => x.name === name);
  assert.ok(t, `${name} is not registered`);
  return t;
};
const errorOf = (name: string, args: Record<string, unknown>) => argumentError(tool(name), args);

test('an unknown argument is refused, naming the likely one and what is accepted', () => {
  const e = errorOf('pof_decide_list', { gameId: 'my-game', explorationid: 'ex-1' });
  assert.match(e ?? '', /unknown argument "explorationid"/);
  assert.match(e ?? '', /did you mean "explorationId"\?/);
  assert.match(e ?? '', /Accepted: .*dimension/);
});

test('a wrong type is refused, naming the type wanted and the value sent', () => {
  const run = { mode: 'attempts', kind: 'text', prompt: 'p', outDir: 'C:/out' };
  assert.equal(errorOf('pof_council_run', run), null);
  assert.match(errorOf('pof_council_runs', { limit: '5' }) ?? '', /"limit" must be a number; got the string "5"/);
  assert.match(errorOf('pof_council_run', { ...run, blind: 'true' }) ?? '', /"blind" must be true or false/);
  assert.match(errorOf('pof_council_run', { ...run, refs: 'C:/a.png' }) ?? '', /"refs" must be an array/);
  assert.match(errorOf('pof_council_run', { ...run, refs: ['C:/a.png', 7] }) ?? '', /"refs\[1\]" must be a string/);
  assert.match(errorOf('poof_status_write', { gameId: 'my-game', op: 'recordMetric', value: true }) ?? '', /"value" must be a string or a number/);
});

test('a value outside a closed list is refused with the list', () => {
  assert.match(errorOf('poof_inbox_ack', { gameId: 'my-game', id: 'ib-1', state: 'Applied', note: 'n' }) ?? '', /"state" must be one of: applied, failed; got "Applied"/);
});

test('a missing required argument is named, and every problem is reported at once', () => {
  const e = errorOf('pof_decide_open', { gameId: 'my-game', dimention: 'x' }) ?? '';
  for (const part of ['"dimension" is required', '"question" is required', 'unknown argument "dimention"']) assert.ok(e.includes(part), `${part} missing from: ${e}`);
});

test('null for an optional argument means not given', () => {
  assert.equal(errorOf('pof_council_runs', { limit: null, origin: undefined }), null);
});

test('a document may be an object or its JSON string, and a measured value a number or a string', () => {
  assert.equal(errorOf('pof_story_import', { document: '{}' }), null);
  assert.equal(errorOf('pof_story_import', { document: {} }), null);
  assert.equal(errorOf('poof_status_write', { gameId: 'my-game', op: 'recordMetric', id: 'fps', value: 60 }), null);
  assert.equal(errorOf('poof_status_write', { gameId: 'my-game', op: 'recordMetric', id: 'engine', value: '4.7' }), null);
});

test('every recorded example satisfies the schema of its own tool', () => {
  for (const t of TOOLS) if (t.example) assert.equal(argumentError(t, t.example.args), null, t.name);
});

test('a bad call is refused over stdio before any route is asked', async () => {
  const mcp = await connectMcp({ POF_APP_ORIGIN: 'http://127.0.0.1:1' });
  try {
    const res = await mcp.call('pof_council_get', { runid: 'cr-1' });
    assert.equal(res.isError, true);
    assert.match(res.text, /pof_council_get/);
    assert.match(res.text, /did you mean "runId"\?/);
    assert.doesNotMatch(res.text, /not reachable/, 'the call reached the client');
  } finally {
    await mcp.close();
  }
});
