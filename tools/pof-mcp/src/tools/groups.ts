/**
 * Tool groups: the families of the surface, and which of them a session is shown.
 *
 * Every advertised tool is tokens in every turn, and the wrong-tool rate rises with the size of the menu. So an operator
 * may trim the surface per client in `.mcp.json` (`"env": { "POF_MCP_TOOL_GROUPS": "status,decide" }`). This table is the
 * only list of the families: `TOOLS` and the reference generator (`scripts/gen-tools-reference.mjs`) both read it.
 *
 * **Gating is opt-in and static.** With `POF_MCP_TOOL_GROUPS` unset every group is on, so an unattended run cannot lose
 * a capability it had yesterday. There is deliberately no in-session `activate`: that needs `tools/listChanged`, which
 * clients honour unevenly, and a capability an agent cannot get back mid-run is worse than a long tool list. What the
 * agent gets instead is `pof_tool_groups`, always visible, so a trimmed session can SEE and NAME what it is missing.
 */
import { type ToolDef, readOnly } from './shared.js';
import { STATUS_TOOLS } from './status.js';
import { DECIDE_TOOLS } from './decide.js';
import { COUNCIL_TOOLS } from './council.js';
import { STORY_TOOLS } from './story.js';
import { unknownGroupsText } from './removed.js';

/** The env var an operator sets per client to trim the advertised surface. */
export const GROUPS_ENV = 'POF_MCP_TOOL_GROUPS';

export interface ToolGroup {
  name: string;
  /** One line an agent reads to decide whether it needs the group. */
  description: string;
  tools: ToolDef[];
}

/**
 * The families, in the order `TOOLS` lists them. `meta` is not here: the group tool
 * itself is always visible, which is the whole point of it.
 */
export const TOOL_GROUPS: ToolGroup[] = [
  { name: 'status', description: 'Poof project status (the Floor Plan) — the onboarding guide, register a game folder, a bounded read of decisions and problems, one write door, the owner\'s click inbox with its ack, and where a game stands.', tools: STATUS_TOOLS },
  { name: 'decide', description: 'Decision Studio (answered in the Floor Plan\'s Hall, /?g=<gameId>&at=hall) — open an exploration of a design decision, add rounds of variants (text, images, runnable spike pages via copyFrom), and serve the owner\'s "more" requests. The owner picks in the Hall; a pick becomes the decision\'s answer in the status inbox.', tools: DECIDE_TOOLS },
  { name: 'council', description: 'Model council — the same brief on several model x effort seats (Fable high vs Astra xhigh): attempts, cross-judging, synthesis; text, images (codex) or runnable spikes. Starting a run SPENDS one model call per seat.', tools: COUNCIL_TOOLS },
  { name: 'story', description: 'Story decision graphs (pof.storygraph/1) — read a stored graph (bounded), its structural findings, the bounded walker whose findings are LEADS, and import.', tools: STORY_TOOLS },
];

export const GROUP_NAMES: string[] = TOOL_GROUPS.map((g) => g.name);

export interface GroupResolution {
  enabled: string[];
  /** Names in the env var that match no group — reported, never silently dropped. */
  unknown: string[];
  /** True when no gating was requested, i.e. the whole surface is advertised. */
  all: boolean;
}

/**
 * Resolve which groups are advertised. Unset/blank/`all` → every group.
 *
 * An env var that names ONLY unknown groups resolves to every group rather than to none:
 * a typo must not silently strip an autonomous run of its entire tool surface. The unknown
 * names are carried out so `pof_tool_groups` can say so out loud.
 */
export function resolveEnabledGroups(raw: string | undefined): GroupResolution {
  const spec = (raw ?? '').trim();
  if (spec === '' || spec.toLowerCase() === 'all') return { enabled: [...GROUP_NAMES], unknown: [], all: true };
  const asked = spec.split(',').map((s) => s.trim().toLowerCase()).filter((s) => s.length > 0);
  const enabled = GROUP_NAMES.filter((g) => asked.includes(g));
  const unknown = asked.filter((a) => !GROUP_NAMES.includes(a));
  if (enabled.length === 0) return { enabled: [...GROUP_NAMES], unknown, all: true };
  return { enabled, unknown, all: enabled.length === GROUP_NAMES.length };
}

/** Which group a tool belongs to, or `meta` for the always-visible group tool. */
export function groupOf(toolName: string): string {
  for (const g of TOOL_GROUPS) if (g.tools.some((t) => t.name === toolName)) return g.name;
  return 'meta';
}

/** The report `pof_tool_groups` returns — the discovery surface for a trimmed session. */
export function groupReport(raw: string | undefined) {
  const res = resolveEnabledGroups(raw);
  const groups = TOOL_GROUPS.map((g) => ({
    group: g.name,
    enabled: res.enabled.includes(g.name),
    toolCount: g.tools.length,
    description: g.description,
    tools: g.tools.map((t) => t.name),
  }));
  const hidden = groups.filter((g) => !g.enabled);
  return {
    groups,
    enabledGroups: res.enabled,
    hiddenGroups: hidden.map((g) => g.group),
    hiddenToolCount: hidden.reduce((n, g) => n + g.toolCount, 0),
    envVar: GROUPS_ENV,
    note: res.all
      ? `Every group is advertised (${GROUPS_ENV} is unset or lists no known group). Set ${GROUPS_ENV} to a comma-separated subset of [${GROUP_NAMES.join(', ')}] in this server's MCP client config to trim the surface.`
      : `${hidden.length} group(s) are hidden from tools/list this session and CANNOT be called. Their tools are listed here so you can name what you are missing: change ${GROUPS_ENV} in the MCP client config and reconnect to get them back.`,
    ...(res.unknown.length
      ? { unknownGroupsInEnv: res.unknown, unknownNote: unknownGroupsText(GROUPS_ENV, res.unknown, GROUP_NAMES) }
      : {}),
  };
}

/**
 * The group meta-tool. Always advertised, in every configuration — a session that cannot
 * see it cannot find out what it cannot see.
 */
export const GROUPS_TOOL: ToolDef = {
  name: 'pof_tool_groups',
  // Reads the group table and one env var inside this process: it touches no backend and
  // no disk, so it is the most auto-approvable tool the server has.
  annotations: readOnly('Tool groups'),
  description:
    `List pof-mcp's tool groups and which are advertised this session. The surface is split into families (${GROUP_NAMES.join(', ')}) and an operator may trim it per client via the ${GROUPS_ENV} env var. Call this when a tool you expected is absent: it names every hidden group and the tools inside it, so you can say what you are missing instead of assuming the capability does not exist. Gating is static — hidden tools return an explicit error rather than silently missing.`,
  inputSchema: { type: 'object', properties: {}, required: [], additionalProperties: false },
  example: { args: {}, note: 'Read-only; reports the group table for the running server.' },
  handler: async () => groupReport(process.env[GROUPS_ENV]),
};
