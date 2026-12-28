/**
 * Server-only: what a thought's worker is told (spark floor-plan-dispatch, WP2): the prompts of Poof's own run, and the
 * brief the owner's own session reads (`buildSessionBrief`: the game's own folder, no fence, no turn budget).
 *
 * FIRST turn: who the agent is, the owner's words, the recipe (or the order to fit Poof's default to the game), the
 * current part with what it produces, how to report (`thoughtProgress`, `submitPart` through `poof_status_write`), and
 * where to work. LATER turns resume the same session (`--resume`) and carry only what changed: the next part, the
 * owner's send-back note for the same part, or the budget nudge.
 */
import type { Recipe, RecipePart, RecipeProduce, Thought, ThoughtPart } from '@pof-std/contracts';
import { THOUGHT_KIND_LABEL } from '@pof-std/contracts';
import { APPLY_FAILED_MARK, applyStopOf } from '@/lib/dispatch/apply';
import { recordsSection } from '@/lib/dispatch/recordsBrief';

/** The id of part 0 when the game had no recipe of the thought's kind yet (the store creates it). */
export const FIT_PART_ID = 'fit';
/** The single item the fit part hands in. */
export const FIT_ITEM_ID = 'recipe';

export interface BriefContext {
  gameId: string;
  gameTitle: string;
  thought: Pick<Thought, 'id' | 'kind' | 'text' | 'title' | 'parts' | 'partIndex' | 'records'>;
  /** The thought's recipe (the game's, or the one the agent fitted); null before a fit. */
  recipe: Recipe | null;
  /** Poof's default recipe for the kind (shown on a fit); null for `other`. */
  defaultRecipe: Recipe | null;
  worktree: string;
  branch: string;
  mainBranch: string;
  /** The turn budget of the current part. */
  budget: number;
}

/** What the brief of a session thought is built from: the owner's session works in the game's own folder. */
export type SessionBriefContext = Pick<BriefContext, 'gameId' | 'gameTitle' | 'recipe' | 'defaultRecipe'> & {
  thought: Pick<Thought, 'id' | 'kind' | 'text' | 'title' | 'parts' | 'partIndex' | 'records' | 'state' | 'reason'>;
  /** The game's folder, when Poof knows it. */
  gameRoot: string | null;
  /** Poof's own folder for the game: what only helps to make it. */
  pofDir: string;
};

/** What `partSection` reads: a run has a turn budget, a session does not (`budget` left out). */
type PartContext = Pick<BriefContext, 'gameId' | 'gameTitle' | 'thought' | 'recipe' | 'defaultRecipe'> & { budget?: number };

export type LaterTurn =
  | { kind: 'next-part' }
  | { kind: 'sent-back'; note: string }
  | { kind: 'nudge'; turn: number }
  | { kind: 'resume' };

/** The recipe part that matches a thought part (by id); undefined for the fit part. */
export function recipePartFor(recipe: Recipe | null, part: Pick<ThoughtPart, 'id'> | undefined): RecipePart | undefined {
  return part ? recipe?.parts.find((p) => p.id === part.id) : undefined;
}

/** The current part is the recipe fit: part 0 with no matching recipe part. */
export function isFitPart(ctx: Pick<BriefContext, 'thought' | 'recipe'>): boolean {
  const part = ctx.thought.parts[ctx.thought.partIndex];
  return ctx.thought.partIndex === 0 && part?.id === FIT_PART_ID && !recipePartFor(ctx.recipe, part);
}

/** The variants the owner picked on these parts, by name and file: an id alone does not say which one it was. */
function pickLines(parts: readonly Pick<ThoughtPart, 'title' | 'items'>[]): string[] {
  return parts.flatMap((p) => p.items.flatMap((i) => {
    if (!i.picked) return [];
    const v = i.variants?.find((x) => x.id === i.picked);
    const file = v?.image && 'path' in v.image ? `, ${v.image.path}` : '';
    const from = v ? ` (${JSON.stringify(v.label)}${file})` : i.explorationId ? ` of the exploration \`${i.explorationId}\`` : '';
    return [`- ${p.title} / ${i.label}: the owner picked \`${i.picked}\`${from}`];
  }));
}

/** The parts the owner (or an auto gate) let through, and what was picked on them: later parts build on it. */
function approvedSoFar(t: Pick<Thought, 'parts'>): string[] {
  const approved = t.parts.filter((p) => p.state === 'approved');
  return approved.length ? ['## Approved so far', approved.map((p) => `${p.index}. ${p.title}`).join('; '), ...pickLines(approved), ''] : [];
}

/** What the owner had picked on the part they sent back: "darker" is said about that one. */
function pickedBefore(part: ThoughtPart | undefined): string[] {
  const picks = part ? pickLines([part]) : [];
  return picks.length ? ['When they sent it back, this was picked:', ...picks, ''] : [];
}

function produceLine(p: RecipeProduce, paths: string): string {
  const what = p.brief ? `: ${p.brief}` : '';
  const pick = p.pick
    ? ` Make ${p.pick} distinct variants and put them on the item as \`variants: [{ id, label, text?, image?: { path } }]\` (paths relative to ${paths}); the owner picks one.`
    : ' One proposal.';
  return `- \`${p.id}\` "${p.label}" (${p.type})${what}.${pick}`;
}

function submitLine(ctx: PartContext, ids: string[]): string {
  return `When the part is ready, hand it in with \`poof_status_write { gameId: "${ctx.gameId}", op: "submitPart", thoughtId: "${ctx.thought.id}", partIndex: ${ctx.thought.partIndex}, items: [...] }\`, one item per id (${ids.map((i) => `\`${i}\``).join(', ')}), each with label, type and its content (text, image, audio, files, variants). Poof refuses a picture or sound it does not find at the path you give. Add \`title\` once you know a better name for the thought.`;
}

/** The current part, in full: what it produces and how to hand it in. */
export function partSection(ctx: PartContext): string[] {
  const session = ctx.budget === undefined;
  const folder = session ? 'the game\'s folder' : 'the worktree';
  const part = ctx.thought.parts[ctx.thought.partIndex];
  if (isFitPart(ctx)) {
    const base = ctx.defaultRecipe
      ? ['Poof\'s default recipe for this kind (`pof.recipe/1`):', '```json', JSON.stringify(ctx.defaultRecipe, null, 2), '```']
      : ['Poof has no default recipe for this kind: plan the parts yourself (`pof.recipe/1`; the last part must have gate "review").'];
    return [
      `## Part 0 of the thought: fit the recipe to ${ctx.gameTitle}`,
      'This is the first thought of its kind in this game. Fit the default recipe to the game before any other work:',
      '1. Read the game\'s files (design docs, code layout, how its checks run) so the parts, items and apply gates match this game.',
      `2. Call \`poof_status_write { gameId: "${ctx.gameId}", op: "setRecipe", thoughtId: "${ctx.thought.id}", recipe }\` with the fitted recipe. \`apply.gates\` are shell commands ${session ? `you run in ${folder} before you report the thought finished` : `run in ${folder} before the merge`} (the game's lint and tests); all must exit 0.`,
      `3. Then \`submitPart\` part 0 with one text item (id \`${FIT_ITEM_ID}\`, label "Recipe for this game") summarising the fitted recipe in a few lines: the parts, what each produces, which stop for review, and the gates.`,
      'Do not start the recipe\'s parts yet: the owner approves the recipe first, and Poof saves it in the game folder for the next thoughts of this kind.',
      '',
      ...base,
    ];
  }
  const rp = recipePartFor(ctx.recipe, part);
  const title = part?.title ?? rp?.title ?? `part ${ctx.thought.partIndex}`;
  const gate = (part?.gate ?? rp?.gate) === 'auto'
    ? (session ? 'Gate auto: once you submit it, the next part starts at once; the answer of submitPart carries its brief.' : 'Gate auto: once you submit it, the next part starts at once.')
    : (session ? 'Gate review: once you submit it, stop. The owner reviews it and your inbox tells you the answer.' : 'Gate review: once you submit it, the run stops and the owner reviews it.');
  const produces = rp?.produces ?? [];
  return [
    `## Part ${ctx.thought.partIndex}: ${title}`,
    gate,
    'It produces:',
    ...(produces.length ? produces.map((p) => produceLine(p, session ? 'the folder that holds the file' : 'this worktree')) : ['- (the recipe names no items for this part; read it again with poof_status_get)']),
    submitLine(ctx, produces.length ? produces.map((p) => p.id) : ['<the part\'s item ids>']),
    ...(session ? [] : [`You have ${ctx.budget} turns for this part.`]),
  ];
}

/** The first turn of a thought's session. */
export function buildThoughtFirstPrompt(ctx: BriefContext): string {
  const t = ctx.thought;
  const recipe = ctx.recipe && !isFitPart(ctx)
    ? ['## The recipe', `"${ctx.recipe.title}": ${ctx.recipe.parts.map((p, i) => `${i}. ${p.title} (${p.gate})`).join('; ')}.`, ...(ctx.recipe.summary ? [ctx.recipe.summary] : []), '']
    : [];
  return [
    `# Poof thought ${t.id} - ${ctx.gameTitle}`,
    '',
    `You are Poof's agent working the owner's thought for the game ${ctx.gameTitle} (game id \`${ctx.gameId}\`). Kind: ${THOUGHT_KIND_LABEL[t.kind]}.`,
    '',
    '## The owner says',
    t.text,
    '',
    ...recordsSection(t.records, ctx.gameId),
    ...recipe,
    ...approvedSoFar(t),
    ...partSection(ctx),
    '',
    '## How you report',
    `- At milestones send a heartbeat: \`poof_status_write { gameId: "${ctx.gameId}", op: "thoughtProgress", thoughtId: "${t.id}", note }\` (one line, what is done and what is next).`,
    '- Hand the part in with `submitPart` as above. Until you do, Poof gives you another turn; when the turns run out the thought stops and the owner is asked.',
    '- Use your own subagents (the Task tool) for independent items, so they are made in parallel.',
    '- Stop every server or watch you started before you end a turn: Poof goes on only when your session has closed.',
    '',
    '## Where you work (a fence check runs after every turn)',
    `- Work only inside this worktree: ${ctx.worktree}, on branch \`${ctx.branch}\` (cut from \`${ctx.mainBranch}\`). Commit your changes on the current branch as you go.`,
    `- Never touch the game's main checkout, \`${ctx.mainBranch}\`, any other branch, the Poof repo, or any other folder. Never push.`,
    '- After every turn Poof checks that the main checkout is unchanged and that this worktree is still on its branch. A breach stops the thought.',
    `- When the owner approves the last part, Poof runs the recipe's checks in this worktree and merges \`${ctx.branch}\` into \`${ctx.mainBranch}\` itself. Do not merge.`,
  ].join('\n');
}

/**
 * The first turn of a session that is not the thought's first: the earlier conversation is gone (Claude Code deletes old
 * ones), or it never began. The whole brief again, where its work lies, and the owner's note when the part was sent back.
 */
export function buildThoughtFreshPrompt(ctx: BriefContext, why: LaterTurn, begun: boolean): string {
  const note = why.kind === 'sent-back' ? why.note : ctx.thought.parts[ctx.thought.partIndex]?.note;
  return [
    buildThoughtFirstPrompt(ctx),
    ...(begun ? [[
      '## An earlier session worked on this thought',
      `Its conversation can not be read any more; what it made is in this worktree. Before you make anything, look at \`git log ${ctx.mainBranch}..HEAD\` and \`git status\`, and go on from what is there.`,
    ].join('\n')] : []),
    ...(note ? [buildThoughtLaterPrompt(ctx, { kind: 'sent-back', note })] : []),
  ].join('\n\n');
}

/** What to do when the note says the apply failed: the fix happens on the thought's branch, never in the main checkout. */
function applyFixLines(ctx: BriefContext, note: string): string[] {
  const at = note.indexOf(APPLY_FAILED_MARK);
  if (at < 0) return [];
  const main = ctx.mainBranch;
  const merge = applyStopOf(note.slice(at + APPLY_FAILED_MARK.length).trim()) === 'merge';
  return [
    ...(merge ? [
      `The merge conflicted or could not be made. Inside your worktree only, on \`${ctx.branch}\`, run \`git merge ${main}\`, resolve every conflict and commit the merge. Do not rebase. This merge of \`${main}\` INTO your branch is allowed; never check out, commit on or merge into \`${main}\` itself, and never touch the game's main checkout.`,
    ] : [`Make it pass on \`${ctx.branch}\` in your worktree and commit the fix.`]),
    'The owner reviews the part again before Poof applies it.',
    '',
  ];
}

/** A resumed turn: only what changed since the session's last turn. */
export function buildThoughtLaterPrompt(ctx: BriefContext, why: LaterTurn): string {
  const part = ctx.thought.parts[ctx.thought.partIndex];
  switch (why.kind) {
    case 'next-part':
      return ['The previous part is approved. Work the next part now.', '', ...approvedSoFar(ctx.thought), ...partSection(ctx)].join('\n');
    case 'sent-back':
      return [
        `The owner sent part ${ctx.thought.partIndex} back. Their note:`, '', why.note, '', ...pickedBefore(part),
        'Change what the note asks, then submit the part again.', '', ...applyFixLines(ctx, why.note), ...partSection(ctx),
      ].join('\n');
    case 'nudge':
      return [
        `Part ${ctx.thought.partIndex} is not handed in yet (turn ${why.turn} of ${ctx.budget}).`,
        'Submit the part with submitPart when its items are ready; if something blocks you, say what in a thoughtProgress note and submit what you have.',
      ].join('\n');
    case 'resume': {
      const note = part?.note;
      const sent = note ? ['The owner had sent this part back. Their note:', '', note, '', ...pickedBefore(part), ...applyFixLines(ctx, note)] : [];
      return ['The owner pressed Resume. Pick the part up where it stopped.', '', ...approvedSoFar(ctx.thought), ...sent, ...partSection(ctx)].join('\n');
    }
  }
}

/* ------------------------------------------------------------ the owner's own session */

/** Where a session thought stands, in the order to act on it. */
function sessionNow(ctx: SessionBriefContext): string[] {
  const t = ctx.thought;
  const part = t.parts[t.partIndex];
  const note = part?.note ?? '';
  const sent = note ? ['## The owner sent this part back. Their note', note, '', ...pickedBefore(part)] : [];
  const fixFirst = note.includes(APPLY_FAILED_MARK) ? ['Make the failed check pass and commit the fix. The owner reviews the part again.', ''] : [];
  switch (t.state) {
    case 'running':
      return [...sent, ...fixFirst, ...partSection(ctx)];
    case 'review':
      return ['## Now', `Part ${t.partIndex} "${part?.title ?? ''}" waits for the owner's review. Do nothing more on this thought until your inbox says so.`];
    case 'applying': {
      const gates = ctx.recipe?.apply.gates ?? [];
      return [
        '## Now: finish it',
        'The owner approved every part. Poof merges nothing for you:',
        ...(gates.length
          ? ['1. Run each check of the recipe in the game\'s folder:', ...gates.map((g) => `   - \`${g}\``)]
          : ['1. The recipe names no checks.']),
        '2. Commit the work on your current branch. Do not push.',
        `3. Report it: \`poof_status_write { gameId: "${ctx.gameId}", op: "finishThought", thoughtId: "${t.id}", commit: "<git rev-parse HEAD>"${gates.length ? ', checks: [{ command, passed, output? }]' : ''} }\`.`
        + `${gates.length ? ' Report every check with its command as written above, a failed one too: never call a check passed that you did not see pass.' : ''}`,
        'If the game\'s folder is not a git repository, leave `commit` out.',
      ];
    }
    case 'stuck':
    case 'interrupted':
      return ['## Now', `The thought is ${t.state}${t.reason ? `: ${t.reason}` : ''}. Wait: the owner presses Resume or sends the part back.`];
    default:
      return ['## Now', `The thought is ${t.state}. Stop working on it.`];
  }
}

/** The whole brief of a session thought, as it stands now (`poof_status_get { gameId, thought }`). */
export function buildSessionBrief(ctx: SessionBriefContext): string {
  const t = ctx.thought;
  const recipe = ctx.recipe && !isFitPart(ctx)
    ? ['## The recipe', `"${ctx.recipe.title}": ${ctx.recipe.parts.map((p, i) => `${i}. ${p.title} (${p.gate})`).join('; ')}.`, ...(ctx.recipe.summary ? [ctx.recipe.summary] : []), '']
    : [];
  return [
    `# Poof thought ${t.id} - ${ctx.gameTitle}`,
    '',
    `The owner gave this thought to you, their own session, for the game ${ctx.gameTitle} (game id \`${ctx.gameId}\`). Kind: ${THOUGHT_KIND_LABEL[t.kind]}.`,
    '',
    '## The owner says',
    t.text,
    '',
    ...recordsSection(t.records, ctx.gameId),
    ...recipe,
    ...approvedSoFar(t),
    ...sessionNow(ctx),
    '',
    '## Where you work',
    `- In the game's own folder${ctx.gameRoot ? ` (${ctx.gameRoot})` : ''}, on your own branch, by the repository's own rules. Your open editor and tools are yours to use.`,
    `- A file the game uses goes in the game's folder. A file that only helps make it (a concept, a reference, a capture) goes in ${ctx.pofDir}. Give each path relative to the folder that holds the file.`,
    '',
    '## How you report',
    `- At milestones: \`poof_status_write { gameId: "${ctx.gameId}", op: "thoughtProgress", thoughtId: "${t.id}", note }\` (one line, what is done and what is next).`,
    '- You do not mark your own work proven. Hand it in and let the owner judge it.',
  ].join('\n');
}
