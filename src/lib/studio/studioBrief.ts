/**
 * Server-only: the prompts a Studio thread's session receives. Spark game-cockpit Phase B (WP-B1b).
 *
 * The FIRST turn carries the Studio brief, GENERATED from `studioTypes.ts` (one authority): the closed view
 * vocabulary with each view's params and host label, the limits, and the refusal codes. The two tables below are
 * typed against the contract (`VIEW_PARAMS_DOC` must name exactly each view's params; `REFUSAL_DOC` every refusal),
 * so a view, param or refusal added to the contract without a line here fails the typecheck instead of drifting.
 * LATER turns resume the session (`--resume`) and send only the owner's text plus a one-line board summary
 * (card ids + views), so the session names its targets by identity.
 */
import type { GameDef } from '@/lib/games/types';
import {
  STUDIO_CAPTION_MAX, STUDIO_MAX_CARDS, STUDIO_MAX_OPS_PER_TURN, STUDIO_SPANS, STUDIO_TITLE_MAX,
  STUDIO_VIEWS, STUDIO_VIEW_LABEL, studioAskLane,
  type StudioBoard, type StudioRefusal, type StudioView, type StudioViewParams,
} from '@/lib/studio/studioTypes';
import type { TurnSource } from '@/lib/studio/threadRunner';

/** One line per param: exactly the keys of `StudioViewParams[V]` (optional ones included, marked in the text). */
type ParamDocs = { [V in StudioView]: { [K in keyof Required<StudioViewParams[V]>]: string } };

export const VIEW_PARAMS_DOC: ParamDocs = {
  ask: { askId: 'an ask id from pof_studio_ask (the card is placed for you when you ask)' },
  'art-round': { round: 'an art-direction round folder name' },
  'night-page': { night: 'a night id (e.g. "n39", or "studio")', lane: 'optional: one lane id on that page' },
  lanes: {},
  'build-health': { lane: 'optional: one lane id' },
  decisions: {},
  where: {},
  'entity-step': { catalogId: 'a catalog pipeline id', entityId: 'an entity id in that catalog', step: 'a step id of that pipeline' },
  'story-map': {},
  'combat-lab': {},
  'voice-cast': { character: 'a character id' },
  doc: { path: 'a markdown file, relative to your worktree' },
  code: { path: 'a source file, relative to your worktree', focusLine: 'optional: the line to open at' },
  diff: { path: 'optional: one file, relative to your worktree', base: 'optional: a git ref (default: merge-base with main)' },
  'sim-chart': { sim: '"combat" or "economy"', preset: 'a preset name of that simulator' },
  navigate: { href: 'a PoF lab address (a link card; nothing navigates by itself)' },
};

export const REFUSAL_DOC: Record<StudioRefusal, string> = {
  'unknown-view': 'the view is not in the list above',
  'bad-params': 'a param is missing, extra or the wrong type',
  'bad-span': `span is not one of ${STUDIO_SPANS.join(', ')}`,
  'figure-in-caption': 'a title or caption holds a digit; the card shows its own numbers (the title falls back to the host label)',
  'unknown-binding': 'an id in params does not resolve (no such ask, round, night, entity or file)',
  'board-full': `the board already holds ${STUDIO_MAX_CARDS} cards; remove one first`,
  'op-cap': `this turn already applied ${STUDIO_MAX_OPS_PER_TURN} board ops`,
  'thread-not-running': 'the thread has no running turn',
  'stale-target': 'the card you named is gone (removed or undone); read the board again',
  'unknown-thread': 'no such thread for this game',
  closed: 'the thread is closed',
};

function viewLines(): string[] {
  return STUDIO_VIEWS.map((v) => {
    const params = Object.entries(VIEW_PARAMS_DOC[v] as Record<string, string>);
    const p = params.length ? params.map(([k, d]) => `${k} (${d})`).join('; ') : 'no params';
    return `- \`${v}\` "${STUDIO_VIEW_LABEL[v]}": ${p}`;
  });
}

export interface BriefInput {
  game: Pick<GameDef, 'id' | 'title'>;
  slug: string;
  title: string;
  branch: string;
  worktree: string;
  base: string;
}

/** The Studio brief (first turn only), followed by the owner's first message. */
export function buildFirstTurnPrompt(b: BriefInput, ownerText: string): string {
  const id = `game="${b.game.id}", thread="${b.slug}"`;
  return [
    `# PoF Studio - ${b.game.title}, thread "${b.title}"`,
    '',
    `You are working with the owner in a PoF Studio thread. Game: ${b.game.id} (${b.game.title}). Thread: ${b.slug}.`,
    '',
    '## Where you work (a fence check runs after every turn)',
    `- Work ONLY inside this worktree: ${b.worktree}, on branch \`${b.branch}\` (cut from \`${b.base}\`). Commit your work there.`,
    `- Never touch the game's main checkout, \`${b.base}\`, any other branch, the PoF repo, or any other folder. Never push.`,
    '- After every turn PoF checks that the main checkout and the PoF repo are unchanged and that this worktree is still on',
    `  \`${b.branch}\`. A breach stops the thread until the owner clears it.`,
    '',
    '## The board (pof-mcp tools; always pass ' + id + ')',
    '- `pof_studio_show` places a card (a live PoF view that fetches its own data) or, with `focus`, emphasises an existing card or removes one (`kind: remove`; never a card the owner pinned).',
    '- `pof_studio_board` lists the cards with their ids: name cards by id, never by position.',
    '- `pof_studio_ask` asks the owner to choose (options with key, label, tradeoff). It lands on the decisions board',
    `  (lane \`${studioAskLane(b.slug)}\`); the owner's answer starts your next turn. Ask instead of guessing when the owner must choose.`,
    '- `pof_studio_ready` hands finished work to the Night room for review (verdict, got, weak, calls, media). Call it when the work is ready.',
    '- `pof_game_where` reads where the game stands.',
    '',
    `Rules: titles (<= ${STUDIO_TITLE_MAX} chars) and captions (<= ${STUDIO_CAPTION_MAX} chars) carry NO figures (no digits);`,
    `the card shows its own numbers. Spans: ${STUDIO_SPANS.join(', ')} of a 12-column grid. At most ${STUDIO_MAX_CARDS} cards on the board;`,
    `at most ${STUDIO_MAX_OPS_PER_TURN} board ops per turn. Undo and Stop belong to the owner; no tool undoes.`,
    '',
    '## Views (params are identities and filters, never figures)',
    ...viewLines(),
    '',
    '## Refusals (a refused op returns one of these with its reason)',
    ...(Object.entries(REFUSAL_DOC) as [StudioRefusal, string][]).map(([k, d]) => `- \`${k}\`: ${d}`),
    '',
    '## The owner says',
    ownerText,
  ].join('\n');
}

/** One line naming every card by id and view, so a resumed session targets by identity. */
export function boardSummaryLine(board: Pick<StudioBoard, 'cards'> | null): string {
  if (!board) return 'Board: (could not be read this turn; call pof_studio_board).';
  if (!board.cards.length) return 'Board: empty.';
  const cards = [...board.cards].sort((a, b) => a.order - b.order)
    .map((c) => `${c.id} ${c.view}${c.pinned ? ' (pinned)' : ''}${c.highlighted ? ' (highlighted)' : ''}`);
  return `Board: ${cards.join(', ')}.`;
}

/** What the owner's message reads as on the wire to the session. */
export function ownerTextFor(text: string, source: TurnSource): string {
  if (source.kind === 'owner') return text;
  // The caller's text is the answer as the owner gave it; the note is the fallback when it is empty.
  const body = text.trim() || source.note.trim();
  return `The owner answered your ask ${source.askId}: option ${source.choice}.${body ? `\n\n${body}` : ''}`;
}

/** A resumed turn: the owner's text plus the board line. */
export function buildLaterTurnPrompt(ownerText: string, board: Pick<StudioBoard, 'cards'> | null): string {
  return `${ownerText}\n\n${boardSummaryLine(board)}`;
}
