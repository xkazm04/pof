/**
 * What left this server on 2026-12-23, when Poof stopped connecting to Unreal and Blender, making assets and grading
 * pipeline steps (`docs/architecture/floor-first-scope.md`). A client's config, a prompt or a script may still name one
 * of them: the answer says it is gone for good, so the caller does not look for a typo or a hidden group.
 */
const REMOVED_ON = '2026-12-23';

const REMOVED_GROUPS = ['pipeline', 'harness', 'sims', 'ue', 'design', 'assets', 'studio'];

/** The removed names by how they start. `removed.test.ts` holds that no tool of today starts like this. */
const REMOVED_PREFIXES = [
  'pof_list_', 'pof_get_', 'pof_preview_', 'pof_submit_', 'pof_gate_', 'pof_settle_', 'pof_drain_', // pipeline
  'pof_harness_',
  'pof_combat_', 'pof_economy_', 'pof_balance_', 'pof_ability_', // sims
  'pof_ue_', 'pof_asset_', 'pof_package_', // ue, assets
  'pof_feature_', 'pof_gdd', 'pof_project_', 'pof_crash_', 'pof_regression', 'pof_ai_', // design
  'pof_studio_',
];

export const isRemovedTool = (name: string): boolean => REMOVED_PREFIXES.some((p) => name.startsWith(p));

/** The answer to a call of a tool this server does not have. */
export function unknownToolText(name: string): string {
  if (!isRemovedTool(name)) return `Unknown tool: ${name}`;
  return `Tool "${name}" was removed on ${REMOVED_ON} with the engine and production parts of Poof, and nothing here replaces it: `
    + 'Poof no longer drives Unreal or Blender, makes assets or grades pipeline steps. Do that work with your own tools and report it as facts. '
    + 'pof_tool_groups lists the tools this server has.';
}

/** Why the group names a client's config asked for were ignored. */
export function unknownGroupsText(envVar: string, unknown: string[], known: string[]): string {
  const gone = unknown.filter((g) => REMOVED_GROUPS.includes(g));
  const never = unknown.filter((g) => !REMOVED_GROUPS.includes(g));
  const why = [
    ...(gone.length ? [`${gone.join(', ')} (removed on ${REMOVED_ON} with the engine and production parts of Poof)`] : []),
    ...(never.length ? [`${never.join(', ')} (no such group)`] : []),
  ];
  return `${envVar} in this server's MCP client config names ${why.join(' and ')}. Ignored; the groups are ${known.join(', ')}.`;
}
