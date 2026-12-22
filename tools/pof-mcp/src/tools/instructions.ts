import { resolveEnabledGroups } from './groups.js';

/**
 * The server's `instructions`, which a client gives the model when it connects. They say where to start, which no
 * single tool description can, and only about the groups this client enables. Every session pays for them: keep them
 * short, and leave how a tool works to its own description.
 */

const BY_GROUP: Array<{ group: string; text: string }> = [
  { group: 'status', text: 'Working in a game\'s folder: call poof_status_guide once, then start every turn with poof_inbox { gameId } (the id in pof.game.json). It holds what the owner clicked in Poof since your last turn.' },
  { group: 'decide', text: 'A design decision worth comparing: pof_decide_open, then pof_decide_add_round with the variants. The owner picks in Poof and the pick comes back to you; never pick for them.' },
  { group: 'council', text: 'pof_council_run spends one model call per seat: start one only when the owner asked for it.' },
  { group: 'pipeline', text: 'Making catalog content: pof_list_catalogs, pof_get_step for the recipe, do the work, pof_submit_artifact, then the act its `next.settle` names. Poof grades the work, never you.' },
  { group: 'ue', text: 'Before a tool that needs the Unreal editor, pof_ue_status says whether one is connected.' },
];

export function serverInstructions(groupsEnv: string | undefined): string {
  const { enabled } = resolveEnabledGroups(groupsEnv);
  return [
    'These tools work on Poof, the app that holds a game\'s design, production and proof. Poof has to be running; when it is not, the error says how to start it.',
    ...BY_GROUP.filter((g) => enabled.includes(g.group)).map((g) => g.text),
    'A tool you expected and do not see may be in a hidden group: pof_tool_groups lists them.',
  ].join('\n');
}
