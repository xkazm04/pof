import { type ToolDef, reqStr, optStr, obj, STR, BOOL, readOnly, writes, qs } from './shared.js';

/**
 * The decide family (Decision Studio, 2026-12-18): the chat agent's side of the owner's Hall in the Floor Plan
 * (`/layout?v=cockpit&g=<gameId>&at=hall`, which replaced the `/decide` page on 2026-12-21). A thin adapter
 * over `/api/games/[gameId]/studio/*` (`src/lib/decision-studio/studio.ts`; wire types
 * `src/lib/decision-studio/types.ts`, format `pof.studio/1`).
 *
 * The owner compares variants of a design decision in the Hall and picks one (the pick becomes the decision's answer
 * through the status inbox). The agent opens explorations, adds rounds of variants (text, images, runnable spike
 * pages), and serves the owner's "more, with this direction" requests that did not name a council preset.
 *
 * Like the status family: handlers check only what keeps a URL well formed (the game id); everything else is judged by
 * the app's routes, and a refusal comes back word for word. Reads are bounded.
 */

/** Mirrors `GAME_ID_PATTERN` (the `pof.game/1` slug rule); `status.ts` guards the same mirror. */
const GAME_ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,62}$/;
/** Mirrors `OutputKind` in `src/lib/council/types.ts`. */
export const DECIDE_KINDS = ['text', 'image', 'spike'] as const;
export const REQUEST_SETTLE_STATES = ['done', 'failed'] as const;
/** The most explorations a list carries; the rest are counted. */
export const DECIDE_LIST_CAP = 20;

export const decidePaths = {
  studio: (g: string, dimension?: string) => `/api/games/${g}/studio${qs({ dimension })}`,
  open: (g: string) => `/api/games/${g}/studio/explorations`,
  rounds: (g: string, explorationId: string) => `/api/games/${g}/studio/explorations/${encodeURIComponent(explorationId)}/rounds`,
  requests: (g: string) => `/api/games/${g}/studio/requests`,
  answers: (g: string, since?: string) => `/api/games/${g}/studio/answers${qs({ since })}`,
} as const;

type Rec = Record<string, unknown>;
const isObj = (v: unknown): v is Rec => v != null && typeof v === 'object' && !Array.isArray(v);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

function gameIdArg(args: Rec): string {
  const g = reqStr(args, 'gameId');
  if (!GAME_ID_PATTERN.test(g)) throw new Error(`"gameId" must be a game id like "my-game" (lowercase letters, digits, dashes, 2-63 chars); got "${g}"`);
  return g;
}

/** One variant, short: what it answers, its verdict and note, how many files. */
function variantLine(v: Rec): Rec {
  const files = arr(v.files);
  return {
    id: v.id, label: v.label, kind: v.kind, summary: v.summary, verdict: v.verdict,
    ...(v.note ? { note: v.note } : {}),
    ...(files.length ? { files: files.length } : {}),
    ...(isObj(v.source) ? { source: v.source } : {}),
  };
}

/** One exploration: full rounds when `full`, else the counts and the latest round only. */
function explorationView(e: Rec, full: boolean): Rec {
  const rounds = arr(e.rounds).filter(isObj);
  const shownRounds = full ? rounds : rounds.slice(-1);
  return {
    id: e.id, dimension: e.dimension, question: e.question, state: e.state,
    ...(e.pickedVariantId ? { pickedVariantId: e.pickedVariantId } : {}),
    rounds: rounds.length,
    [full ? 'allRounds' : 'latestRound']: shownRounds.map((r) => ({
      id: r.id, n: r.n, by: r.by, blind: r.blind, direction: r.direction,
      ...(r.councilRunId ? { councilRunId: r.councilRunId } : {}),
      variants: arr(r.variants).filter(isObj).map(variantLine),
    })),
  };
}

/** Reduce the Studio read to what the agent acts on. Tolerates a partial payload (never throws). */
export function summarizeStudio(res: unknown, explorationId?: string): Rec {
  const s = isObj(res) ? res : {};
  const explorations = arr(s.explorations).filter(isObj);
  const requests = arr(s.requests).filter(isObj);
  const runs = arr(s.councilRuns).filter(isObj).filter((r) => r.state === 'running');
  if (explorationId) {
    const one = explorations.find((e) => e.id === explorationId);
    if (!one) throw new Error(`no exploration "${explorationId}" for this game (pof_decide_list lists them)`);
    return { gameId: s.gameId, exploration: explorationView(one, true), requests: requests.filter((r) => r.explorationId === explorationId) };
  }
  const shown = explorations.slice(0, DECIDE_LIST_CAP).map((e) => explorationView(e, false));
  return {
    gameId: s.gameId,
    explorations: shown,
    ...(explorations.length > DECIDE_LIST_CAP ? { moreExplorations: explorations.length - DECIDE_LIST_CAP } : {}),
    pendingRequests: requests.length,
    ...(runs.length ? { runningCouncilRuns: runs.map((r) => ({ runId: r.runId, explorationId: r.explorationId, direction: r.direction })) } : {}),
    note: (requests.length ? `${requests.length} owner request(s) wait: call pof_decide_requests. ` : '')
      + 'Pass explorationId to read one exploration with every round.',
  };
}

const GAME_ID = { type: 'string', description: 'The game id (a registered or built-in game, e.g. "my-game").' } as const;
const EXPLORATION_ID = { type: 'string', description: 'The exploration id (`ex-...`) from pof_decide_list or pof_decide_open.' } as const;

const VARIANT = obj({
  kind: { type: 'string', enum: [...DECIDE_KINDS], description: 'text: an answer in words. image: one or more pictures. spike: a runnable page (entry .html first).' },
  summary: { type: 'string', description: 'One line: what this variant answers. Becomes the decision\'s answer if the owner picks it.' },
  body: { type: 'string', description: 'Longer text: trade-offs, rationale.' },
  copyFrom: {
    type: 'array', items: STR,
    description: 'Absolute files or folders inside the game folder or the Studio file area, copied into the variant\'s folder (a folder\'s contents; node_modules, .git and links are skipped).',
  },
  files: { type: 'array', items: STR, description: 'Optional: which copied files to show, relative to the copied folder, entry .html first for a spike. Default: every copied file, index.html first.' },
  recommended: { type: 'boolean', description: 'true on the option you recommend (at most one per round); the page shows a quiet "Recommended" badge.' },
}, ['kind', 'summary']);

export const DECIDE_TOOLS: ToolDef[] = [
  {
    name: 'pof_decide_list',
    annotations: readOnly('Decision Studio: list'),
    description:
      'The Decision Studio of a game (answered by the owner in the Floor Plan\'s Hall, /layout?v=cockpit&g=<gameId>&at=hall): its explorations of design decisions, newest first, each with its state (exploring, picked, parked) and its latest round of variants (label, kind, one-line summary, the owner\'s verdict and note). '
      + 'Also counts the owner\'s pending "more" requests and names running council runs. Pass `explorationId` for every round of one exploration, or `dimension` to filter. '
      + 'Seat identity stays hidden on blind rounds until the owner picks.',
    inputSchema: obj({ gameId: GAME_ID, dimension: { type: 'string', description: 'Only explorations of this decision id (e.g. "look.animation").' }, explorationId: EXPLORATION_ID }, ['gameId']),
    example: { args: { gameId: 'gtai' }, note: 'Read-only; a game with no explorations answers an empty list.' },
    handler: async (args, pof) => {
      const gameId = gameIdArg(args);
      const res = await pof.get(decidePaths.studio(gameId, optStr(args, 'dimension')));
      return summarizeStudio(res, optStr(args, 'explorationId'));
    },
  },
  {
    name: 'pof_decide_open',
    annotations: writes('Decision Studio: open an exploration'),
    description:
      'Open an exploration of one design decision so the owner can compare variants in the Hall (/layout?v=cockpit&g=<gameId>&at=hall/decision:<gameId>:<dimension>). `dimension` is a decision id of the game\'s status set (poof_status_get lists them); `question` is the question in plain words. '
      + 'One exploration per decision at a time: a second one is refused (409) naming the open one; add a round to it instead. Then add round 1 with pof_decide_add_round.',
    inputSchema: obj({ gameId: GAME_ID, dimension: { type: 'string', description: 'A decision id, e.g. "look.animation".' }, question: STR }, ['gameId', 'dimension', 'question']),
    handler: async (args, pof) => {
      const gameId = gameIdArg(args);
      return pof.post(decidePaths.open(gameId), { dimension: reqStr(args, 'dimension'), question: reqStr(args, 'question') });
    },
  },
  {
    name: 'pof_decide_add_round',
    annotations: writes('Decision Studio: add a round of variants'),
    description:
      'Add a round of 1-12 variants to an open exploration; they are labelled A, B, ... in order. Write each variant\'s `summary` as the one-line answer it proposes. '
      + 'Images and spike pages: make them anywhere inside the game folder (or the Studio file area) and pass their absolute paths in `copyFrom`; Poof copies them into the round. '
      + 'A spike is a self-contained page (index.html plus local assets, no network); the page runs it in a sandboxed frame. `blind: true` hides who made each variant until the owner picks. '
      + 'When the round answers an owner request, settle the request afterwards with pof_decide_request_done.',
    inputSchema: obj({
      gameId: GAME_ID,
      explorationId: EXPLORATION_ID,
      direction: { type: 'string', description: 'What this round answers: the owner\'s direction, or your brief.' },
      blind: BOOL,
      variants: { type: 'array', minItems: 1, maxItems: 12, items: VARIANT },
    }, ['gameId', 'explorationId', 'direction', 'variants']),
    handler: async (args, pof) => {
      const gameId = gameIdArg(args);
      const body: Rec = { direction: reqStr(args, 'direction'), variants: args.variants, by: 'agent' };
      if (typeof args.blind === 'boolean') body.blind = args.blind;
      return pof.post(decidePaths.rounds(gameId, reqStr(args, 'explorationId')), body);
    },
  },
  {
    name: 'pof_decide_requests',
    annotations: readOnly('Decision Studio: pending requests'),
    description:
      'The owner\'s pending "more" requests from the Hall that you serve (the ones without a council preset), oldest first: which exploration, and the owner\'s direction. '
      + 'For each: read the exploration (pof_decide_list with explorationId: earlier rounds, verdicts and notes), make the new variants, add them with pof_decide_add_round, then settle the request with pof_decide_request_done.',
    inputSchema: obj({ gameId: GAME_ID }, ['gameId']),
    example: { args: { gameId: 'gtai' }, note: 'Read-only; no pending requests answers pending: 0.' },
    handler: async (args, pof) => {
      const gameId = gameIdArg(args);
      const res = await pof.get(decidePaths.requests(gameId));
      const items = arr(isObj(res) ? res.requests : undefined).filter(isObj);
      return {
        gameId,
        pending: items.length,
        requests: items.map((r) => ({
          id: r.id, explorationId: r.explorationId, direction: r.direction, createdAt: r.createdAt,
          todo: `The direction is the owner's note from the Hall: "${String(r.direction)}". It may ask for another round, give their own answer, or ask a question. Read the exploration (pof_decide_list { gameId: "${gameId}", explorationId: "${String(r.explorationId)}" }), decide which it is, and answer it (a round via pof_decide_add_round, a status answer via poof_status_write, or a question back in chat), then pof_decide_request_done { gameId: "${gameId}", id: "${String(r.id)}", state: "done", note }.`,
        })),
      };
    },
  },
  {
    name: 'pof_decide_answers',
    annotations: readOnly('Decision Studio: the owner\'s answers'),
    description:
      'What the owner did in the Hall, read here each turn instead of answers pasted into chat. Per exploration changed after `since` (every exploration without it), oldest change first: the decision id, question, state, '
      + 'the picked variant (label + summary), the owner\'s own answer (override) if they wrote one, the owner\'s exploration note (latest, plus the notes sent since; "pick B but darker"), verdicts with notes, and pending "more" requests. '
      + 'Pass the answer\'s `next` as `since` on the following call. A pick is already written as the decision\'s answer in the status; act on the note and the requests.',
    inputSchema: obj({
      gameId: GAME_ID,
      since: { type: 'string', description: 'ISO time: only explorations changed after it (use the previous answer\'s `next`).' },
    }, ['gameId']),
    example: { args: { gameId: 'gtai' }, note: 'Read-only; a game with no explorations answers an empty list.' },
    handler: async (args, pof) => {
      const gameId = gameIdArg(args);
      const res = await pof.get(decidePaths.answers(gameId, optStr(args, 'since')));
      const s = isObj(res) ? res : {};
      const answers = arr(s.answers).filter(isObj);
      const requests = answers.reduce((n, a) => n + arr(a.pendingRequests).length, 0);
      return {
        ...s,
        changed: answers.length,
        note: answers.length
          ? `${answers.length} exploration(s) changed.${requests ? ` ${requests} "more" request(s) wait (pof_decide_requests).` : ''} Next call: since "${String(s.next ?? '')}".`
          : 'Nothing changed since then.',
      };
    },
  },
  {
    name: 'pof_decide_request_done',
    annotations: writes('Decision Studio: settle a request'),
    description:
      'Settle one owner request from pof_decide_requests: `done` once the new round is added, `failed` with the reason when you cannot serve it. The note is one line the owner reads. A 409 means it was already settled; move on.',
    inputSchema: obj({
      gameId: GAME_ID,
      id: { type: 'string', description: 'The request id (`rq-...`).' },
      state: { type: 'string', enum: [...REQUEST_SETTLE_STATES] },
      note: { type: 'string', description: 'One line: which round you added, or why you could not.' },
    }, ['gameId', 'id', 'state']),
    handler: async (args, pof) => {
      const gameId = gameIdArg(args);
      const note = optStr(args, 'note');
      return pof.post(decidePaths.requests(gameId), { id: reqStr(args, 'id'), state: reqStr(args, 'state'), ...(note ? { note } : {}) });
    },
  },
];
