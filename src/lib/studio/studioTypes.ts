/**
 * Studio — the wire contract (client-safe: no fs, no db). Spark game-cockpit Phase B, 2026-12-13.
 *
 * A Studio THREAD is a named design conversation for one game: a Claude Code session resumed turn after turn
 * (`--resume`), working in its own worktree of the game repo on branch `studio/<slug>`, with pof-mcp attached.
 * The session composes a BOARD of cards through MCP tools (`pof_studio_show`, `pof_studio_ask`, `pof_studio_ready`);
 * each card is an existing PoF view that fetches its own data (registry: model-composed-workspace/composition-region).
 * Every board change is an OP with a host-owned undo (reversible-screen-ops). Live updates reach the browser over
 * one SSE stream per thread (`StudioEvent`).
 *
 * Absent-value convention (stated once): OMIT a key for "not there" (`caption`, `claudeSessionId`, `worktree`,
 * `reason`, `focus`, `askId`); `null` is never used on the wire.
 */

// ── Threads ──────────────────────────────────────────────────────────────────────────────────────────────

/** Thread slugs: lowercase kebab, 2-40 chars; also the branch suffix (`studio/<slug>`) and worktree name. */
export const STUDIO_SLUG = /^[a-z0-9][a-z0-9-]{1,39}$/;
/** The thread external sessions (your terminal, night lanes) land in when they name none. */
export const INBOX_SLUG = 'inbox';

/**
 * `preparing` worktree being made · `idle` ready · `running` a turn is live · `interrupted` was running when the
 * server lost the execution (DERIVED at read, never stored) · `breached` the fence check failed (stopped until the
 * owner clears it) · `closed` worktree removed, branch kept · `failed` preparation failed (`reason`).
 */
export type StudioThreadState = 'preparing' | 'idle' | 'running' | 'interrupted' | 'breached' | 'closed' | 'failed';

export interface StudioThread {
  gameId: string;
  slug: string;
  title: string;
  state: StudioThreadState;
  /** Why the state is what it is (failed / breached / interrupted). */
  reason?: string;
  branch: string;
  /** Absolute worktree path, once created. */
  worktree?: string;
  claudeSessionId?: string;
  /** Open asks this thread is waiting on (from the decisions board). */
  openAsks: number;
  createdAt: string;
  updatedAt: string;
}

export interface StudioMessage {
  id: number;
  role: 'owner' | 'assistant' | 'system';
  text: string;
  at: string;
}

// ── Board ────────────────────────────────────────────────────────────────────────────────────────────────

/** The closed view vocabulary. One authority: the renderer's registry and the session's brief both read this. */
export const STUDIO_VIEWS = [
  'ask', 'art-round', 'night-page', 'lanes', 'build-health', 'decisions', 'where',
  'entity-step', 'story-map', 'combat-lab', 'voice-cast',
  'doc', 'code', 'diff', 'sim-chart', 'navigate',
] as const;
export type StudioView = (typeof STUDIO_VIEWS)[number];

/** The host's own name for each view: the title a card falls back to (a model title with a figure is refused). */
export const STUDIO_VIEW_LABEL: Record<StudioView, string> = {
  ask: 'Question for you', 'art-round': 'Art round', 'night-page': 'Night page', lanes: 'Lanes',
  'build-health': 'Build health', decisions: 'Decisions', where: 'Where it stands',
  'entity-step': 'Pipeline step', 'story-map': 'Campaign map', 'combat-lab': 'Combat lab', 'voice-cast': 'Voice casting',
  doc: 'Document', code: 'Code', diff: 'Change', 'sim-chart': 'Simulation', navigate: 'Open in PoF',
};

/**
 * Params per view: identities and filters only, NEVER figures to display (each view fetches its own numbers).
 * Paths in `doc`/`code`/`diff` are relative to the thread's worktree and resolved server-side (no `..`).
 */
export interface StudioViewParams {
  ask: { askId: string };
  'art-round': { round: string };
  'night-page': { night: string; lane?: string };
  lanes: Record<string, never>;
  'build-health': { lane?: string };
  decisions: Record<string, never>;
  where: Record<string, never>;
  'entity-step': { catalogId: string; entityId: string; step: string };
  'story-map': Record<string, never>;
  'combat-lab': Record<string, never>;
  'voice-cast': { character: string };
  doc: { path: string };
  code: { path: string; focusLine?: number };
  /** `base` defaults to the branch's merge-base with main; `path` narrows to one file. */
  diff: { path?: string; base?: string };
  /** A sim run through PoF's own simulators; the card runs it and charts the result. */
  'sim-chart': { sim: 'combat' | 'economy'; preset: string };
  /** A link card to an existing PoF screen (lab address); never auto-navigates. */
  navigate: { href: string };
}

/** Allowed column spans on the 12-column board grid. */
export const STUDIO_SPANS = [4, 6, 8, 12] as const;
export type StudioSpan = (typeof STUDIO_SPANS)[number];

/** Density and rate limits (composition-region: low density; reversible-screen-ops: op cap per turn). */
export const STUDIO_MAX_CARDS = 8;
export const STUDIO_MAX_OPS_PER_TURN = 6;
/** Threads running at once per game (the owner's two-builder pace). */
export const STUDIO_MAX_RUNNING = 2;
export const STUDIO_TITLE_MAX = 80;
export const STUDIO_CAPTION_MAX = 240;
export const STUDIO_MESSAGE_MAX = 20_000;

export interface StudioCard<V extends StudioView = StudioView> {
  id: string;
  view: V;
  params: StudioViewParams[V];
  /** Model title (figure-free) or the host label. */
  title: string;
  caption?: string;
  span: StudioSpan;
  /** Reading order on the board (0-based, dense). */
  order: number;
  pinned: boolean;
  /** Emphasis only: a highlighted card is drawn with a marker, never moved. */
  highlighted: boolean;
  createdAt: string;
}

/** The closed op vocabulary (reversible-screen-ops). Undo and stop are HOST actions, never ops. */
export type StudioOpKind = 'show' | 'remove' | 'focus' | 'highlight' | 'ask' | 'ready';

/** One applied op = one step: its own undo, its own plain-words line. */
export interface StudioOp {
  id: number;
  kind: StudioOpKind;
  cardId?: string;
  /** "Showing the n39 night page, Bossart lane." — names the effect, not the reasoning. */
  line: string;
  /** Which turn applied it (Stop restores the board before the turn's first op). */
  turn: number;
  by: 'assistant' | 'owner';
  at: string;
  undone: boolean;
}

export interface StudioBoard {
  gameId: string;
  slug: string;
  readAt: string;
  cards: StudioCard[];
  /** Newest first, at most 30. */
  ops: StudioOp[];
}

/** Why a requested op was not applied (the one validation door). */
export type StudioRefusal =
  | 'unknown-view' | 'bad-params' | 'bad-span' | 'figure-in-caption' | 'unknown-binding'
  | 'board-full' | 'op-cap' | 'thread-not-running' | 'stale-target' | 'unknown-thread' | 'closed';

export type StudioOpResult =
  | { ok: true; op: StudioOp; card?: StudioCard }
  | { ok: false; refusal: StudioRefusal; reason: string };

// ── Tool request bodies (pof-mcp -> PoF routes) ──────────────────────────────────────────────────────────

/** `POST /api/studio/[gameId]/threads/[slug]/cards` — the `pof_studio_show` body. */
export interface StudioShowRequest {
  view: StudioView;
  params: Record<string, unknown>;
  title?: string;
  caption?: string;
  span?: StudioSpan;
  /**
   * Act on an existing card instead of placing a new one: emphasis (`focus`, `highlight`) or taking it off the board
   * (`remove`, refused on a card the owner pinned) so a full board never locks the model out.
   */
  focus?: { cardId: string; kind: 'focus' | 'highlight' | 'remove' };
}

/** `POST /api/studio/[gameId]/threads/[slug]/asks` — the `pof_studio_ask` body (written to the decisions board). */
export interface StudioAskRequest {
  question: string;
  options: { key: string; label: string; tradeoff: string; media?: string[] }[];
  default?: string;
}

/** `POST /api/studio/[gameId]/threads/[slug]/ready` — the `pof_studio_ready` body (becomes a lane card). */
export interface StudioReadyRequest {
  verdict: string;
  got: string[];
  weak: string[];
  calls: { question: string; recommendation: string }[];
  /** Worktree-relative media files to show on the card. */
  media?: string[];
}

// ── Owner actions (browser -> PoF) ───────────────────────────────────────────────────────────────────────

/** `POST /api/studio/[gameId]/threads` */
export interface StudioCreateThread { slug: string; title: string }
/** `POST /api/studio/[gameId]/threads/[slug]/messages` — starts a turn. */
export interface StudioSendMessage { text: string }
/** `POST /api/studio/[gameId]/threads/[slug]/control` */
export interface StudioControl { action: 'stop' | 'undo' | 'remove-card' | 'pin' | 'unpin' | 'clear-breach' | 'close'; cardId?: string }

// ── Live stream (`GET /api/studio/[gameId]/threads/[slug]/stream?after=<seq>`) ───────────────────────────

export type StudioEvent =
  | { seq: number; type: 'thread'; thread: StudioThread }
  | { seq: number; type: 'message'; message: StudioMessage }
  /** Assistant text as it streams (one turn's running text; the final text also lands as a `message`). */
  | { seq: number; type: 'delta'; turn: number; text: string }
  | { seq: number; type: 'tool'; turn: number; name: string; status: 'started' | 'done' | 'error' }
  | { seq: number; type: 'board'; board: StudioBoard }
  | { seq: number; type: 'refused'; turn: number; refusal: StudioRefusal; reason: string }
  | { seq: number; type: 'heartbeat' };

/** Route paths in one place (relative; client and pof-mcp both build from these). */
export const studioUrls = {
  threads: (g: string) => `/api/studio/${g}/threads`,
  thread: (g: string, s: string) => `/api/studio/${g}/threads/${s}`,
  messages: (g: string, s: string) => `/api/studio/${g}/threads/${s}/messages`,
  control: (g: string, s: string) => `/api/studio/${g}/threads/${s}/control`,
  board: (g: string, s: string) => `/api/studio/${g}/threads/${s}/board`,
  cards: (g: string, s: string) => `/api/studio/${g}/threads/${s}/cards`,
  asks: (g: string, s: string) => `/api/studio/${g}/threads/${s}/asks`,
  ready: (g: string, s: string) => `/api/studio/${g}/threads/${s}/ready`,
  stream: (g: string, s: string, after?: number) => `/api/studio/${g}/threads/${s}/stream${after !== undefined ? `?after=${after}` : ''}`,
  /** Worktree file content for doc/code cards: `?path=` (and `&diff=1[&base=]` for diff cards). */
  file: (g: string, s: string) => `/api/studio/${g}/threads/${s}/file`,
} as const;

/** The decisions-board lane a thread's asks are filed under. */
export const studioAskLane = (slug: string) => `studio-${slug}`;
/** The Night room's id for the PoF-owned page of ready Studio threads. */
export const STUDIO_NIGHT_ID = 'studio';

export function isStudioView(v: unknown): v is StudioView {
  return typeof v === 'string' && (STUDIO_VIEWS as readonly string[]).includes(v);
}
export function isStudioSpan(v: unknown): v is StudioSpan {
  return typeof v === 'number' && (STUDIO_SPANS as readonly number[]).includes(v);
}
