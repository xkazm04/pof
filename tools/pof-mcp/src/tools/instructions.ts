import { resolveEnabledGroups, GROUPS_ENV, GROUP_NAMES } from './groups.js';
import { unknownGroupsText } from './removed.js';

/**
 * The server's `instructions`, which a client gives the model when it connects. They say where to start, which no
 * single tool description can, and only about the groups this client enables. Every session pays for them: keep them
 * short, and leave how a tool works to its own description.
 */

const BY_GROUP: Array<{ group: string; text: string }> = [
  { group: 'status', text: 'Working in a game\'s folder: call poof_status_guide once, then start every turn with poof_status_get { gameId } (the id in pof.game.json): what to do next, with who must act. What the owner did in Poof is in poof_inbox. Every fact you write names the file it comes from, and you never mark your own work proven: a check needs a report or log it wrote.' },
  { group: 'decide', text: 'A design decision worth comparing: pof_decide_open, then pof_decide_add_round with the variants. The owner picks in Poof and the pick comes back to you; never pick for them.' },
  { group: 'council', text: 'pof_council_run spends one model call per seat: start one only when the owner asked for it.' },
];

export function serverInstructions(groupsEnv: string | undefined): string {
  const { enabled, unknown } = resolveEnabledGroups(groupsEnv);
  return [
    'These tools work on Poof, the app where a game\'s decisions, facts and proof are kept and its owner answers. Poof has to be running; when it is not, the error says how to start it.',
    ...BY_GROUP.filter((g) => enabled.includes(g.group)).map((g) => g.text),
    'A tool you expected and do not see may be in a hidden group: pof_tool_groups lists them.',
    ...(unknown.length ? [unknownGroupsText(GROUPS_ENV, unknown, GROUP_NAMES)] : []),
  ].join('\n');
}
