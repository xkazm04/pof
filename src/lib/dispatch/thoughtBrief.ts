/**
 * Server-only: the prompt a thought's session receives on each turn (spark floor-plan-dispatch, WP2).
 *
 * FIRST turn: who the agent is, the owner's words, the recipe (or the order to fit Poof's default to the game), the
 * current part with what it produces, how to report (`thoughtProgress`, `submitPart` through `poof_status_write`), and
 * where to work. LATER turns resume the same session (`--resume`) and carry only what changed: the next part, the
 * owner's send-back note for the same part, or the budget nudge.
 */
import type { Recipe, RecipePart, RecipeProduce, Thought, ThoughtPart } from '@pof-std/contracts';
import { THOUGHT_KIND_LABEL } from '@pof-std/contracts';
import { APPLY_FAILED_MARK, applyStopOf } from '@/lib/dispatch/apply';

/** The id of part 0 when the game had no recipe of the thought's kind yet (the store creates it). */
export const FIT_PART_ID = 'fit';
/** The single item the fit part hands in. */
export const FIT_ITEM_ID = 'recipe';

export interface BriefContext {
  gameId: string;
  gameTitle: string;
  thought: Pick<Thought, 'id' | 'kind' | 'text' | 'title' | 'parts' | 'partIndex'>;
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

function produceLine(p: RecipeProduce): string {
  const what = p.brief ? `: ${p.brief}` : '';
  const pick = p.pick
    ? ` Make ${p.pick} distinct variants and put them on the item as \`variants: [{ id, label, text?, image?: { path } }]\` (paths relative to this worktree); the owner picks one.`
    : ' One proposal.';
  return `- \`${p.id}\` "${p.label}" (${p.type})${what}.${pick}`;
}

function submitLine(ctx: BriefContext, ids: string[]): string {
  return `When the part is ready, hand it in with \`poof_status_write { gameId: "${ctx.gameId}", op: "submitPart", thoughtId: "${ctx.thought.id}", partIndex: ${ctx.thought.partIndex}, items: [...] }\`, one item per id (${ids.map((i) => `\`${i}\``).join(', ')}), each with label, type and its content (text, image, audio, files, variants). Add \`title\` once you know a better name for the thought.`;
}

/** The current part, in full: what it produces and how to hand it in. */
export function partSection(ctx: BriefContext): string[] {
  const part = ctx.thought.parts[ctx.thought.partIndex];
  if (isFitPart(ctx)) {
    const base = ctx.defaultRecipe
      ? ['Poof\'s default recipe for this kind (`pof.recipe/1`):', '```json', JSON.stringify(ctx.defaultRecipe, null, 2), '```']
      : ['Poof has no default recipe for this kind: plan the parts yourself (`pof.recipe/1`; the last part must have gate "review").'];
    return [
      `## Part 0 of the thought: fit the recipe to ${ctx.gameTitle}`,
      'This is the first thought of its kind in this game. Fit the default recipe to the game before any other work:',
      '1. Read the game\'s files (design docs, code layout, how its checks run) so the parts, items and apply gates match this game.',
      `2. Call \`poof_status_write { gameId: "${ctx.gameId}", op: "setRecipe", thoughtId: "${ctx.thought.id}", recipe }\` with the fitted recipe. \`apply.gates\` are shell commands run in the worktree before the merge (the game's lint and tests); all must exit 0.`,
      `3. Then \`submitPart\` part 0 with one text item (id \`${FIT_ITEM_ID}\`, label "Recipe for this game") summarising the fitted recipe in a few lines: the parts, what each produces, which stop for review, and the gates.`,
      'Do not start the recipe\'s parts yet: the owner approves the recipe first, and Poof saves it in the game folder for the next thoughts of this kind.',
      '',
      ...base,
    ];
  }
  const rp = recipePartFor(ctx.recipe, part);
  const title = part?.title ?? rp?.title ?? `part ${ctx.thought.partIndex}`;
  const gate = (part?.gate ?? rp?.gate) === 'auto'
    ? 'Gate auto: once you submit it, the next part starts at once.'
    : 'Gate review: once you submit it, the run stops and the owner reviews it.';
  const produces = rp?.produces ?? [];
  return [
    `## Part ${ctx.thought.partIndex}: ${title}`,
    gate,
    'It produces:',
    ...(produces.length ? produces.map(produceLine) : ['- (the recipe names no items for this part; read it again with poof_status_get)']),
    submitLine(ctx, produces.length ? produces.map((p) => p.id) : ['<the part\'s item ids>']),
    `You have ${ctx.budget} turns for this part.`,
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
    ...recipe,
    ...partSection(ctx),
    '',
    '## How you report',
    `- At milestones send a heartbeat: \`poof_status_write { gameId: "${ctx.gameId}", op: "thoughtProgress", thoughtId: "${t.id}", note }\` (one line, what is done and what is next).`,
    '- Hand the part in with `submitPart` as above. Until you do, Poof gives you another turn; when the turns run out the thought stops and the owner is asked.',
    '- Use your own subagents (the Task tool) for independent items, so they are made in parallel.',
    '',
    '## Where you work (a fence check runs after every turn)',
    `- Work only inside this worktree: ${ctx.worktree}, on branch \`${ctx.branch}\` (cut from \`${ctx.mainBranch}\`). Commit your changes on the current branch as you go.`,
    `- Never touch the game's main checkout, \`${ctx.mainBranch}\`, any other branch, the Poof repo, or any other folder. Never push.`,
    '- After every turn Poof checks that the main checkout is unchanged and that this worktree is still on its branch. A breach stops the thought.',
    `- When the owner approves the last part, Poof runs the recipe's checks in this worktree and merges \`${ctx.branch}\` into \`${ctx.mainBranch}\` itself. Do not merge.`,
  ].join('\n');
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
  switch (why.kind) {
    case 'next-part':
      return ['The previous part is approved. Work the next part now.', '', ...partSection(ctx)].join('\n');
    case 'sent-back':
      return [
        `The owner sent part ${ctx.thought.partIndex} back. Their note:`, '', why.note, '',
        'Change what the note asks, then submit the part again.', '', ...applyFixLines(ctx, why.note), ...partSection(ctx),
      ].join('\n');
    case 'nudge':
      return [
        `Part ${ctx.thought.partIndex} is not handed in yet (turn ${why.turn} of ${ctx.budget}).`,
        'Submit the part with submitPart when its items are ready; if something blocks you, say what in a thoughtProgress note and submit what you have.',
      ].join('\n');
    case 'resume': {
      const note = ctx.thought.parts[ctx.thought.partIndex]?.note;
      const sent = note ? ['The owner had sent this part back. Their note:', '', note, '', ...applyFixLines(ctx, note)] : [];
      return ['The owner pressed Resume. Pick the part up where it stopped.', '', ...sent, ...partSection(ctx)].join('\n');
    }
  }
}
