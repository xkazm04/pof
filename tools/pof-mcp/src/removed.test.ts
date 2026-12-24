import test from 'node:test';
import assert from 'node:assert/strict';
import { TOOLS, GROUP_NAMES, GROUPS_ENV, groupReport } from './tools/index.js';
import { isRemovedTool } from './tools/removed.js';
import { connectMcp, NO_POOF } from './harness.js';

/** A client, a prompt or a script written before 2026-12-23 may still name what left that day. It must read why. */

/** One tool of each family that left, and those whose name shares no prefix with its family. */
const REMOVED = [
  'pof_list_catalogs', 'pof_get_step', 'pof_submit_artifact', 'pof_gate_evidence', 'pof_settle_apply', 'pof_drain_gates', 'pof_preview_hydrate',
  'pof_harness_start', 'pof_combat_simulate', 'pof_economy_sweep', 'pof_balance_baseline', 'pof_ability_spec',
  'pof_ue_compile', 'pof_package_history', 'pof_asset_code_oracle', 'pof_asset_generate',
  'pof_feature_matrix_all', 'pof_gdd', 'pof_gdd_compliance', 'pof_project_health', 'pof_crash_analyze', 'pof_regression', 'pof_ai_testing',
  'pof_studio_show', 'pof_studio_ask', 'pof_studio_ready', 'pof_studio_board',
];

test('the removed names are known as removed, and no tool of today is', () => {
  assert.deepEqual(REMOVED.filter((n) => !isRemovedTool(n)), []);
  assert.deepEqual(TOOLS.map((t) => t.name).filter(isRemovedTool), []);
});

test('a call of a removed tool says when and why it left; a mistyped one is only unknown', async () => {
  const mcp = await connectMcp({ POF_APP_ORIGIN: NO_POOF });
  try {
    const gone = await mcp.call('pof_drain_gates', { catalogId: 'items' });
    assert.equal(gone.isError, true);
    assert.match(gone.text, /"pof_drain_gates" was removed on 2026-12-23 with the engine and production parts/);
    assert.match(gone.text, /pof_tool_groups/);
    const typo = await mcp.call('poof_statsu_get', {});
    assert.equal(typo.isError, true);
    assert.equal(typo.text, 'Unknown tool: poof_statsu_get');
  } finally {
    await mcp.close();
  }
});

test('a client whose config still names a removed group keeps its other groups and is told on connecting', async () => {
  const mcp = await connectMcp({ POF_APP_ORIGIN: NO_POOF, [GROUPS_ENV]: 'pipeline,ue,status' });
  try {
    const listed = (await mcp.listTools()).map((t) => t.name);
    assert.ok(listed.includes('poof_inbox'), 'the group that exists is served');
    assert.ok(!listed.includes('pof_council_run'), 'the others stay hidden, as the client asked');
    assert.match(mcp.instructions() ?? '', /POF_MCP_TOOL_GROUPS .*names pipeline, ue \(removed on 2026-12-23 .*the groups are status, decide, council, story/);
    const { json } = await mcp.call('pof_tool_groups');
    assert.deepEqual([json.enabledGroups, json.unknownGroupsInEnv], [['status'], ['pipeline', 'ue']]);
    assert.match(json.unknownNote, /removed on 2026-12-23/);
  } finally {
    await mcp.close();
  }
});

test('a client that named only removed groups gets every group, never none', async () => {
  const mcp = await connectMcp({ POF_APP_ORIGIN: NO_POOF, [GROUPS_ENV]: 'pipeline,harness,sims,ue,design,assets,studio' });
  try {
    assert.equal((await mcp.listTools()).length, TOOLS.length);
    assert.match(mcp.instructions() ?? '', /studio \(removed on 2026-12-23/);
  } finally {
    await mcp.close();
  }
  assert.deepEqual(groupReport('assets').enabledGroups, GROUP_NAMES);
});

test('a group name that never existed is told apart from a removed one', () => {
  const note = (groupReport('status,ue,statuz') as { unknownNote?: string }).unknownNote ?? '';
  assert.match(note, /ue \(removed on [^)]*\) and statuz \(no such group\)/);
  assert.equal((groupReport('status') as { unknownNote?: string }).unknownNote, undefined);
});
