import type { ToolDef } from './shared.js';
import { GROUPS_TOOL, TOOL_GROUPS, resolveEnabledGroups, groupOf, GROUPS_ENV } from './groups.js';

export type { ToolDef } from './shared.js';
export { TOOL_GROUPS, GROUP_NAMES, GROUPS_ENV, resolveEnabledGroups, groupReport, groupOf } from './groups.js';

/**
 * The full pof-mcp tool surface, in family order. This stays the registry of record —
 * the docs generator, the schema/example-coverage guards and `CallTool` all resolve
 * against it. What a session ADVERTISES is `advertisedTools()`, which may be a subset.
 */
export const TOOLS: ToolDef[] = [...TOOL_GROUPS.flatMap((g) => g.tools), GROUPS_TOOL];

/**
 * The tools advertised on `tools/list`: the groups the operator enabled for this client
 * (`POF_MCP_TOOL_GROUPS`). The group meta-tool is always included; see `groups.ts` for why
 * group gating is static.
 */
export function advertisedTools(raw: string | undefined = process.env[GROUPS_ENV]): ToolDef[] {
  const { enabled } = resolveEnabledGroups(raw);
  return [...TOOL_GROUPS.filter((g) => enabled.includes(g.name)).flatMap((g) => g.tools), GROUPS_TOOL];
}

/**
 * Is this tool callable this session? A hidden tool is refused with a message naming its
 * group — a decorative gate that hides a tool from the list but still runs it teaches the
 * agent that the list is a lie, and a bare "Unknown tool" teaches it the capability does
 * not exist.
 */
export function toolVisibility(
  name: string,
  raw: string | undefined = process.env[GROUPS_ENV],
): { known: boolean; visible: boolean; group: string } {
  const known = TOOLS.some((t) => t.name === name);
  const group = groupOf(name);
  if (!known) return { known: false, visible: false, group };
  return { known: true, visible: group === 'meta' || resolveEnabledGroups(raw).enabled.includes(group), group };
}
