/**
 * The ONE validation door for Studio board ops (spark game-cockpit Phase B; registry: reversible-screen-ops "one
 * validation door", model-composed-workspace/composition-region). Pure: everything it needs to know about the world
 * (does this ask, round, night, entity, character or file exist?) comes in through `DoorBindings`, so the rules are
 * tested one by one without a disk, and `boardStore.ts` is the only caller that applies a verdict.
 *
 * Rules, in order (the first that fails names the refusal):
 *  1. the thread exists (`unknown-thread`) and is not `closed`/`breached` (`closed`); a thread other than `inbox`
 *     takes assistant ops only while a turn runs (`thread-not-running`: a late tool call after Stop cannot move the
 *     board the Stop just restored);
 *  2. `focus` names a live card by id (`stale-target`), then only the op cap applies;
 *  3. the view is in the closed vocabulary (`unknown-view`);
 *  4. params are checked PER VIEW against `StudioViewParams`: unknown keys dropped, a missing or wrongly typed key
 *     refused (`bad-params`);
 *  5. `span` is one of `STUDIO_SPANS`, default 12 for night-page/story-map/diff and 6 otherwise (`bad-span`);
 *  6. title and caption: a TITLE holding a figure or longer than `STUDIO_TITLE_MAX` is replaced by the host's
 *     `STUDIO_VIEW_LABEL` and the op still applies (the note lands in the op line); a CAPTION holding a figure is
 *     refused (`figure-in-caption`) - a caption is optional prose the model chose to add, so dropping it silently
 *     would hide the refusal, while a title always has an honest fallback; a caption over `STUDIO_CAPTION_MAX` is
 *     `bad-params`;
 *  7. bindings resolve (`unknown-binding`): the ask is this thread's, the round/night/entity step/character exists,
 *     a doc/code/diff path is inside the worktree, a diff base is a real ref, a navigate href is a lab address;
 *  8. a new card fits: live cards < `STUDIO_MAX_CARDS` (`board-full`);
 *  9. ops this turn < `STUDIO_MAX_OPS_PER_TURN` (`op-cap`) - counted for a running turn only.
 */
import {
  INBOX_SLUG, isStudioSpan, isStudioView, STUDIO_CAPTION_MAX, STUDIO_MAX_CARDS, STUDIO_MAX_OPS_PER_TURN, STUDIO_TITLE_MAX,
  STUDIO_VIEW_LABEL, type StudioCard, type StudioRefusal, type StudioShowRequest, type StudioSpan, type StudioView,
} from '@/lib/studio/studioTypes';
import type { ThreadRow } from '@/lib/studio/threadStore';

/** Each answers `null` when the identity resolves, else the reason it does not. */
export interface DoorBindings {
  ask(askId: string): string | null;
  artRound(round: string): string | null;
  night(night: string, lane?: string): string | null;
  entityStep(catalogId: string, entityId: string, step: string): string | null;
  voiceCharacter(character: string): string | null;
  /** An existing file inside the thread's worktree. */
  worktreeFile(rel: string): string | null;
  /** A path inside the worktree that need not exist (a diff may name a deleted file). */
  worktreePath(rel: string): string | null;
  gitRef(ref: string): string | null;
  simPreset(sim: 'combat' | 'economy', preset: string): string | null;
}

export interface DoorContext {
  thread: ThreadRow | undefined;
  /** Live (not removed) cards, in board order. */
  liveCards: readonly StudioCard[];
  /** Assistant ops already applied in the thread's current turn (undone ones included: an op spent is spent). */
  opsThisTurn: number;
  by: 'assistant' | 'owner';
  bindings: DoorBindings;
}

/** A card the door accepted, before the store gives it an id, an order and a time. */
export interface CardDraft {
  view: StudioView;
  params: Record<string, unknown>;
  title: string;
  caption?: string;
  span: StudioSpan;
}

export type DoorRefused = { ok: false; refusal: StudioRefusal; reason: string };
export type DoorVerdict =
  | { ok: true; kind: 'show'; draft: CardDraft; notes: string[] }
  | { ok: true; kind: 'focus' | 'highlight' | 'remove'; target: StudioCard }
  | DoorRefused;

const refuse = (refusal: StudioRefusal, reason: string): DoorRefused => ({ ok: false, refusal, reason });
const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Identities a view may bind to: the alphabet ask ids, rounds, lanes and catalog ids already use. */
const ID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/;
const NIGHT = /^(n\d{1,4}|studio)$/;
const CHARACTER = /^[a-z0-9-]{1,80}$/;
/** Step labels carry spaces ("UE Packaging"); a line break or control character is never one. */
const STEP_LABEL = /^[^\u0000-\u001f]{1,120}$/;
const PATHISH = /^[^\u0000-\u001f]{1,300}$/;
/** A relative lab address: `/?...` or `/layout?...`, no whitespace, no backslash. */
export const LAB_HREF = /^\/(?:layout)?\?[A-Za-z0-9\-._~%&=+,:@!*'()/]{0,500}$/;

type Field =
  | { t: 'str'; re: RegExp; what: string; optional?: true }
  | { t: 'int'; min: number; optional?: true }
  | { t: 'enum'; values: readonly string[] };

const id = (what: string, optional?: true): Field => ({ t: 'str', re: ID, what, ...(optional ? { optional } : {}) });
const relPath = (optional?: true): Field => ({ t: 'str', re: PATHISH, what: 'a worktree-relative path', ...(optional ? { optional } : {}) });

/** `StudioViewParams`, as data the door can check. */
export const VIEW_PARAMS: Record<StudioView, Record<string, Field>> = {
  ask: { askId: id('an ask id') },
  'art-round': { round: id('a round folder name') },
  'night-page': { night: { t: 'str', re: NIGHT, what: 'a night id like n39 (or studio)' }, lane: id('a lane id', true) },
  lanes: {},
  'build-health': { lane: id('a lane id', true) },
  decisions: {},
  where: {},
  'entity-step': { catalogId: id('a catalog id'), entityId: id('an entity id'), step: { t: 'str', re: STEP_LABEL, what: 'a step label' } },
  'story-map': {},
  'combat-lab': {},
  'voice-cast': { character: { t: 'str', re: CHARACTER, what: 'a lowercase character id' } },
  doc: { path: relPath() },
  code: { path: relPath(), focusLine: { t: 'int', min: 1, optional: true } },
  diff: { path: relPath(true), base: { t: 'str', re: PATHISH, what: 'a git ref', optional: true } },
  'sim-chart': { sim: { t: 'enum', values: ['combat', 'economy'] }, preset: id('a preset id') },
  navigate: { href: { t: 'str', re: PATHISH, what: 'a lab address' } },
};

const WIDE: readonly StudioView[] = ['night-page', 'story-map', 'diff'];
export const defaultSpan = (view: StudioView): StudioSpan => (WIDE.includes(view) ? 12 : 6);

/** Params checked against the view's fields: unknown keys dropped, the rest typed. */
export function validateParams(view: StudioView, raw: unknown): { ok: true; params: Record<string, unknown> } | DoorRefused {
  if (raw !== undefined && !isObj(raw)) return refuse('bad-params', 'params must be an object');
  const src = (raw ?? {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const [key, f] of Object.entries(VIEW_PARAMS[view])) {
    const v = src[key];
    if (v === undefined || v === null) {
      if ('optional' in f && f.optional) continue;
      return refuse('bad-params', `${view} needs params.${key}`);
    }
    if (f.t === 'int') {
      if (typeof v !== 'number' || !Number.isInteger(v) || v < f.min) return refuse('bad-params', `params.${key} must be a whole number >= ${f.min}`);
    } else if (f.t === 'enum') {
      if (typeof v !== 'string' || !f.values.includes(v)) return refuse('bad-params', `params.${key} must be one of ${f.values.join(', ')}`);
    } else if (typeof v !== 'string' || !f.re.test(v)) {
      return refuse('bad-params', `params.${key} must be ${f.what}`);
    }
    out[key] = v;
  }
  return { ok: true, params: out };
}

const HAS_FIGURE = /\d/;

/** Title and caption: the title falls back to the host label, a figure in a caption refuses. */
export function validateText(view: StudioView, title: unknown, caption: unknown): { ok: true; title: string; caption?: string; notes: string[] } | DoorRefused {
  if (title !== undefined && typeof title !== 'string') return refuse('bad-params', 'title must be text');
  if (caption !== undefined && typeof caption !== 'string') return refuse('bad-params', 'caption must be text');
  const notes: string[] = [];
  let t = (title ?? '').trim().replace(/\s+/g, ' ');
  if (t && HAS_FIGURE.test(t)) { notes.push('the title held a figure, so the card uses its own name'); t = ''; }
  if (t.length > STUDIO_TITLE_MAX) { notes.push(`the title ran past ${STUDIO_TITLE_MAX} characters, so the card uses its own name`); t = ''; }
  const c = (caption ?? '').trim();
  if (c && HAS_FIGURE.test(c)) return refuse('figure-in-caption', 'a caption may not carry figures (the view shows its own numbers); say it in words or leave the caption out');
  if (c.length > STUDIO_CAPTION_MAX) return refuse('bad-params', `the caption is longer than ${STUDIO_CAPTION_MAX} characters`);
  return { ok: true, title: t || STUDIO_VIEW_LABEL[view], ...(c ? { caption: c } : {}), notes };
}

/** Bindings: every identity the card names must resolve. */
export function checkBindings(view: StudioView, p: Record<string, unknown>, b: DoorBindings): string | null {
  const s = (k: string) => p[k] as string;
  switch (view) {
    case 'ask': return b.ask(s('askId'));
    case 'art-round': return b.artRound(s('round'));
    case 'night-page': return b.night(s('night'), p.lane as string | undefined);
    case 'entity-step': return b.entityStep(s('catalogId'), s('entityId'), s('step'));
    case 'voice-cast': return b.voiceCharacter(s('character'));
    case 'doc': case 'code': return b.worktreeFile(s('path'));
    case 'diff': return (p.path !== undefined ? b.worktreePath(s('path')) : null) ?? (p.base !== undefined ? b.gitRef(s('base')) : null);
    case 'sim-chart': return b.simPreset(s('sim') as 'combat' | 'economy', s('preset'));
    case 'navigate': return LAB_HREF.test(s('href')) ? null : `${s('href')} is not a lab address (/?... or /layout?...)`;
    default: return null;
  }
}

/** Rules 1 and 9 alone: may this thread take one more op now? (Also used for the `ready` op, which places no card.) */
export function validateThreadOp(ctx: Pick<DoorContext, 'thread' | 'opsThisTurn' | 'by'>): DoorRefused | null {
  const t = ctx.thread;
  if (!t) return refuse('unknown-thread', 'no such thread');
  if (t.state === 'closed') return refuse('closed', `thread ${t.slug} is closed`);
  if (t.state === 'breached') return refuse('closed', `thread ${t.slug} is stopped after a fence breach until the owner clears it`);
  if (ctx.by === 'assistant' && t.slug !== INBOX_SLUG && t.state !== 'running') {
    return refuse('thread-not-running', `thread ${t.slug} has no turn running (${t.state}); a session outside a Studio turn names no thread and lands in ${INBOX_SLUG}`);
  }
  return null;
}

function opCap(ctx: DoorContext): DoorRefused | null {
  const capped = ctx.by === 'assistant' && ctx.thread?.state === 'running';
  return capped && ctx.opsThisTurn >= STUDIO_MAX_OPS_PER_TURN
    ? refuse('op-cap', `this turn already made ${STUDIO_MAX_OPS_PER_TURN} board changes; the owner reads the board before more`)
    : null;
}

/** The whole door for one `pof_studio_show` (or ask-card) request. */
export function validateShow(req: unknown, ctx: DoorContext): DoorVerdict {
  const early = validateThreadOp(ctx);
  if (early) return early;
  if (!isObj(req)) return refuse('bad-params', 'the request must be an object');
  const r = req as Partial<StudioShowRequest> & Record<string, unknown>;

  if (r.focus !== undefined) {
    if (!isObj(r.focus) || typeof r.focus.cardId !== 'string' || (r.focus.kind !== 'focus' && r.focus.kind !== 'highlight' && r.focus.kind !== 'remove')) {
      return refuse('bad-params', 'focus must be { cardId, kind: focus | highlight | remove }');
    }
    const target = ctx.liveCards.find((c) => c.id === r.focus!.cardId);
    if (!target) return refuse('stale-target', `no live card ${r.focus.cardId} on this board (read the board for current ids)`);
    // The owner's pin is a standing instruction (composition-region): the model may not take a pinned card away.
    if (r.focus.kind === 'remove' && target.pinned) return refuse('stale-target', `${r.focus.cardId} is pinned by the owner; leave it`);
    return opCap(ctx) ?? { ok: true, kind: r.focus.kind, target };
  }

  if (!isStudioView(r.view)) return refuse('unknown-view', `${String(r.view)} is not a Studio view`);
  const view = r.view;
  const params = validateParams(view, r.params);
  if (!params.ok) return params;
  if (r.span !== undefined && !isStudioSpan(r.span)) return refuse('bad-span', 'span must be 4, 6, 8 or 12');
  const span = r.span ?? defaultSpan(view);
  const text = validateText(view, r.title, r.caption);
  if (!text.ok) return text;
  const unbound = checkBindings(view, params.params, ctx.bindings);
  if (unbound) return refuse('unknown-binding', unbound);
  if (ctx.liveCards.length >= STUDIO_MAX_CARDS) {
    return refuse('board-full', `the board already holds ${STUDIO_MAX_CARDS} cards; one must be removed (an owner control) before another is placed`);
  }
  const capped = opCap(ctx);
  if (capped) return capped;
  return {
    ok: true, kind: 'show', notes: text.notes,
    draft: { view, params: params.params, title: text.title, ...(text.caption ? { caption: text.caption } : {}), span },
  };
}
