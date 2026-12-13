import { type ToolDef, reqStr, optStr, optNum, reqObj, obj, STR, readOnly, writes } from './shared.js';

/**
 * The studio family (spark game-cockpit Phase B, 2026-12-13): the tools a Studio THREAD's Claude Code session
 * uses to compose the owner's board in PoF, ask the owner a question, and hand finished work to the Night room.
 * A thin adapter over `/api/studio/[gameId]/threads/[slug]/*` and `/api/games/[gameId]/where`.
 *
 * pof-mcp cannot import app code, so the wire shapes below are MIRRORED from the one authority,
 * `src/lib/studio/studioTypes.ts` (`STUDIO_VIEWS`, `STUDIO_SPANS`, `STUDIO_SLUG`, `INBOX_SLUG`, `studioUrls`,
 * `StudioShowRequest`, `StudioAskRequest`, `StudioReadyRequest`). `studio-tools.test.ts` reads that file's TEXT
 * and fails when a mirror here drifts from it.
 *
 * Three properties this family keeps.
 *
 * 1. **One validation door, and it is the app's.** These handlers check only what keeps a URL well-formed (the
 *    game id and the thread slug, so `..` or `/` can never reach a path). Everything else — a view's params, the
 *    span, figure-free titles, bindings, the card and op caps — is judged by the app's door, and a refusal comes
 *    back as an error carrying the app's own code and reason, verbatim.
 * 2. **No thread identity from the environment.** A session learns its thread from its brief and passes `thread`
 *    explicitly; omitted, the call lands in the `inbox` thread (where external sessions — your terminal, a night
 *    lane — land when they name none).
 * 3. **Numbers belong to the views.** A card names an existing PoF view and its identities; the view fetches its
 *    own data. Titles and captions carry no figures (the door refuses a digit as `figure-in-caption`).
 */

// ── Mirrors of src/lib/studio/studioTypes.ts (guarded by studio-tools.test.ts) ───────────────────────────────

/** Mirrors `STUDIO_VIEWS` — the closed view vocabulary. */
export const STUDIO_VIEWS = [
  'ask', 'art-round', 'night-page', 'lanes', 'build-health', 'decisions', 'where',
  'entity-step', 'story-map', 'combat-lab', 'voice-cast',
  'doc', 'code', 'diff', 'sim-chart', 'navigate',
] as const;
export type StudioView = (typeof STUDIO_VIEWS)[number];

/** Mirrors `STUDIO_SPANS` — allowed column spans on the 12-column board grid. */
export const STUDIO_SPANS = [4, 6, 8, 12] as const;

/** Mirrors `STUDIO_SLUG` — thread slugs: lowercase kebab, 2-40 chars. */
export const STUDIO_SLUG = /^[a-z0-9][a-z0-9-]{1,39}$/;
/** Mirrors `INBOX_SLUG`. */
export const INBOX_SLUG = 'inbox';

/** Game ids are registry keys (`pof`, `gtai`); this only keeps the URL segment path-safe — the app 404s an unknown one. */
const GAME_ID = /^[a-z0-9][a-z0-9-]{0,39}$/;

/** Mirrors `studioUrls` (the subset these tools call). */
export const studioPaths = {
  board: (g: string, s: string) => `/api/studio/${g}/threads/${s}/board`,
  cards: (g: string, s: string) => `/api/studio/${g}/threads/${s}/cards`,
  asks: (g: string, s: string) => `/api/studio/${g}/threads/${s}/asks`,
  ready: (g: string, s: string) => `/api/studio/${g}/threads/${s}/ready`,
  where: (g: string) => `/api/games/${g}/where`,
} as const;

/**
 * What each view's `params` carry — identities and filters only, never figures. Mirrors `StudioViewParams`
 * (typed against the view list, so a new view cannot be added here without its params line).
 */
export const STUDIO_VIEW_PARAMS: Record<StudioView, string> = {
  ask: '{ askId } — an ask already on this board (pof_studio_ask places its own card; rarely shown by hand)',
  'art-round': '{ round } — an art round id',
  'night-page': '{ night, lane? } — a night id (e.g. "n39"), optionally one lane of it',
  lanes: '{} — the game\'s lanes',
  'build-health': '{ lane? } — build health, optionally for one lane',
  decisions: '{} — the decisions board',
  where: '{} — where the game stands (main tip, last night, open decisions, unjudged art)',
  'entity-step': '{ catalogId, entityId, step } — one catalog pipeline step of one entity',
  'story-map': '{} — the campaign map',
  'combat-lab': '{} — the combat lab',
  'voice-cast': '{ character } — voice casting for one character',
  doc: '{ path } — a document, path relative to the thread\'s worktree (no "..")',
  code: '{ path, focusLine? } — a source file, worktree-relative',
  diff: '{ path?, base? } — the thread branch\'s change (base defaults to its merge-base with main; path narrows to one file)',
  'sim-chart': '{ sim: "combat" | "economy", preset } — runs one of PoF\'s simulators and charts the result',
  navigate: '{ href } — a link card to an existing PoF screen (never navigates by itself)',
};

// ── argument helpers ────────────────────────────────────────────────────────────────────────────────────────

function gameArg(args: Record<string, unknown>): string {
  const g = reqStr(args, 'game');
  if (!GAME_ID.test(g)) throw new Error(`"game" must be a game id like "gtai" (lowercase letters, digits, dashes); got "${g}"`);
  return g;
}

function threadArg(args: Record<string, unknown>): string {
  const s = optStr(args, 'thread') ?? INBOX_SLUG;
  if (!STUDIO_SLUG.test(s)) throw new Error(`"thread" must be a thread slug (lowercase kebab, 2-40 chars, e.g. "boss-arena"); got "${s}"`);
  return s;
}

function isObj(v: unknown): v is Record<string, unknown> {
  return v != null && typeof v === 'object' && !Array.isArray(v);
}

/** Copy a key only when the caller stated it (absent = omit the key; null is never sent). */
function put(out: Record<string, unknown>, key: string, v: unknown): void {
  if (v !== undefined && v !== null) out[key] = v;
}

/**
 * A door refusal the app returned as DATA (`{ ok: false, refusal, reason }`, the `StudioOpResult` shape) becomes
 * a thrown error, so the agent sees `isError` and the code + reason verbatim. A refusal the app returned as an
 * HTTP error already throws from the client with the app's own message.
 */
function surfaceRefusal(result: unknown): unknown {
  if (isObj(result) && result.ok === false) {
    const code = typeof result.refusal === 'string' ? result.refusal : 'refused';
    const reason = typeof result.reason === 'string' ? result.reason : JSON.stringify(result);
    throw new Error(`Refused (${code}): ${reason}`);
  }
  return result;
}

function withNote(result: unknown, note: string): unknown {
  return isObj(result) ? { ...result, note } : { result, note };
}

// ── schemas ─────────────────────────────────────────────────────────────────────────────────────────────────

const GAME = { type: 'string', description: 'Game id from the PoF game registry, e.g. "gtai".' } as const;
const THREAD = {
  type: 'string',
  description: `The Studio thread slug your brief names (lowercase kebab). Omit to land in the "${INBOX_SLUG}" thread. No thread identity reaches this server from the environment — always pass the one you were given.`,
} as const;
const STR_LIST = { type: 'array', items: STR } as const;

const VIEW_GUIDE = STUDIO_VIEWS.map((v) => `${v} ${STUDIO_VIEW_PARAMS[v]}`).join('; ');

const ASK_NOTE =
  'The question is on the owner\'s decisions board. Do not wait or poll for the answer: it arrives as this thread\'s next turn. End your turn when you have nothing else to do.';
const READY_NOTE =
  'The thread\'s branch is now on the owner\'s Night room (night "studio") for review. The director merges; never merge or push it yourself.';

// ── tools ───────────────────────────────────────────────────────────────────────────────────────────────────

export const STUDIO_TOOLS: ToolDef[] = [
  {
    name: 'pof_studio_show',
    annotations: writes('Studio show', { idempotent: false }),
    description:
      'Place an existing PoF view as a card on a Studio thread\'s board (or, with `focus`, emphasise or remove a card already there). '
      + 'Cards are live PoF views that fetch their own data: `params` name identities, never figures. '
      + 'Model-written `title`/`caption` must contain no figures (a digit is refused as figure-in-caption; omit the title to use the view\'s own name). '
      + 'Each call is one op with a host-owned undo; the board holds at most 8 cards and a turn at most 6 ops. '
      + 'A refused op comes back as an error with the app\'s refusal code and reason — fix the call, do not retry it unchanged. '
      + `Views and their params: ${VIEW_GUIDE}.`,
    inputSchema: obj({
      game: GAME,
      thread: THREAD,
      view: { type: 'string', enum: [...STUDIO_VIEWS], description: 'Which PoF view the card shows (closed vocabulary).' },
      params: { type: 'object', description: 'The view\'s identities/filters (see the tool description per view). `{}` for views that take none.' },
      title: { type: 'string', description: 'Optional card title, figure-free, at most 80 chars. Omit to use the view\'s own name.' },
      caption: { type: 'string', description: 'Optional one-line caption, figure-free, at most 240 chars.' },
      span: { type: 'number', enum: [...STUDIO_SPANS], description: 'Column span on the 12-column grid: 4, 6, 8 or 12.' },
      focus: obj({
        cardId: { type: 'string', description: 'An id from pof_studio_board.' },
        kind: { type: 'string', enum: ['focus', 'highlight', 'remove'], description: 'focus = move to the top, highlight = toggle the marker, remove = take it off the board (refused on a card the owner pinned).' },
      }, ['cardId', 'kind']),
    }, ['game', 'view', 'params']),
    handler: async (args, pof) => {
      const game = gameArg(args);
      const thread = threadArg(args);
      // Mirrors StudioShowRequest. The view and params are judged by the app's door, not here.
      const body: Record<string, unknown> = { view: reqStr(args, 'view'), params: reqObj(args, 'params') };
      put(body, 'title', optStr(args, 'title'));
      put(body, 'caption', optStr(args, 'caption'));
      put(body, 'span', optNum(args, 'span'));
      if (isObj(args.focus)) body.focus = args.focus;
      return surfaceRefusal(await pof.post(studioPaths.cards(game, thread), body));
    },
  },
  {
    name: 'pof_studio_ask',
    annotations: writes('Studio ask', { idempotent: false }),
    description:
      'Ask the owner a decision question with 2-4 options (A/B/C style), each with its tradeoff. '
      + 'The question goes on the game\'s decisions board (lane studio-<thread>) and an ask card on the thread\'s board. '
      + 'The owner answers in PoF; the answer arrives as the thread\'s NEXT TURN — do not wait or poll for it, end your turn. '
      + 'A refused ask comes back as an error with the app\'s refusal code and reason.',
    inputSchema: obj({
      game: GAME,
      thread: THREAD,
      question: { type: 'string', description: 'The decision, in plain words.' },
      options: {
        type: 'array',
        minItems: 2,
        maxItems: 4,
        description: '2-4 options.',
        items: obj({
          key: { type: 'string', description: 'Short key, e.g. "A".' },
          label: { type: 'string', description: 'What the option is.' },
          tradeoff: { type: 'string', description: 'What choosing it costs or risks.' },
          media: { ...STR_LIST, description: 'Optional worktree-relative images that illustrate the option.' },
        }, ['key', 'label', 'tradeoff']),
      },
      default: { type: 'string', description: 'Optional key of the option you recommend.' },
    }, ['game', 'question', 'options']),
    handler: async (args, pof) => {
      const game = gameArg(args);
      const thread = threadArg(args);
      if (!Array.isArray(args.options)) throw new Error('"options" (array of { key, label, tradeoff, media? }) is required');
      // Mirrors StudioAskRequest. The option count and shapes are judged by the app's door.
      const body: Record<string, unknown> = { question: reqStr(args, 'question'), options: args.options };
      put(body, 'default', optStr(args, 'default'));
      return withNote(surfaceRefusal(await pof.post(studioPaths.asks(game, thread), body)), ASK_NOTE);
    },
  },
  {
    name: 'pof_studio_ready',
    // Destructive: a repeat ready REPLACES the thread's lane card on the Studio review page (lane id = thread slug).
    annotations: writes('Studio ready', { destructive: true, idempotent: false }),
    description:
      'Hand the thread\'s branch (studio/<thread>) to the owner\'s Night room for review, as a lane card on the "studio" night page: '
      + 'a one-line verdict, what you got, what is weak, and the calls the owner must make (each with your recommendation). '
      + 'The director merges — never merge or push yourself. Calling it again replaces the thread\'s card. '
      + 'A refused call comes back as an error with the app\'s refusal code and reason.',
    inputSchema: obj({
      game: GAME,
      thread: THREAD,
      verdict: { type: 'string', description: 'One line: where the work stands.' },
      got: { ...STR_LIST, description: 'What the branch delivers.' },
      weak: { ...STR_LIST, description: 'What is weak or unverified, stated honestly.' },
      calls: {
        type: 'array',
        description: 'Decisions the owner must make at review.',
        items: obj({ question: STR, recommendation: STR }, ['question', 'recommendation']),
      },
      media: { ...STR_LIST, description: 'Optional worktree-relative media files to show on the card.' },
    }, ['game', 'verdict', 'got', 'weak', 'calls']),
    handler: async (args, pof) => {
      const game = gameArg(args);
      const thread = threadArg(args);
      for (const k of ['got', 'weak', 'calls'] as const) {
        if (!Array.isArray(args[k])) throw new Error(`"${k}" (array) is required`);
      }
      // Mirrors StudioReadyRequest.
      const body: Record<string, unknown> = { verdict: reqStr(args, 'verdict'), got: args.got, weak: args.weak, calls: args.calls };
      if (Array.isArray(args.media)) body.media = args.media;
      return withNote(surfaceRefusal(await pof.post(studioPaths.ready(game, thread), body)), READY_NOTE);
    },
  },
  {
    name: 'pof_studio_board',
    annotations: readOnly('Studio board'),
    description:
      'Read a Studio thread\'s board: its cards (each with the `id` later ops name as their target, view, params, title, span, order, pinned, highlighted) '
      + 'and the newest ops (what changed, by whom, which turn, whether undone). Read it before focusing or replacing a card — the owner may have moved, pinned or removed cards since your last turn.',
    inputSchema: obj({ game: GAME, thread: THREAD }, ['game']),
    handler: async (args, pof) => pof.get(studioPaths.board(gameArg(args), threadArg(args))),
  },
  {
    name: 'pof_game_where',
    annotations: readOnly('Game: where it stands'),
    description:
      'Where a game stands right now: the game repo\'s main tip, the newest night with a page, open decisions and unjudged art, each counted by its own reader. '
      + 'A reader that failed is named in `problems` and its figure is OMITTED (absent = unknown, never 0).',
    inputSchema: obj({ game: GAME }, ['game']),
    example: { args: { game: 'gtai' }, note: 'Read-only; a reader that cannot reach the game repo names itself in `problems` instead of failing.' },
    handler: async (args, pof) => pof.get(studioPaths.where(gameArg(args))),
  },
];
