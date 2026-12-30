import { type ToolDef, reqStr, optStr, gameIdArg, EXAMPLE_GAME, obj, STR, BOOL, readOnly, writes, qs } from './shared.js';
import { POOF_IS_OLDER, ownerInbox, phraseStudioItem } from './waiting.js';
import { RESULT_MAX_CHARS } from './resultText.js';

/**
 * The decide family (Decision Studio, 2026-12-18): the chat agent's side of the owner's Hall in the Floor Plan
 * (`/?g=<gameId>&at=hall`, which replaced the `/decide` page on 2026-12-21). A thin adapter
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

/** Mirrors `OutputKind` in `src/lib/council/types.ts`. */
export const DECIDE_KINDS = ['text', 'image', 'spike'] as const;
export const REQUEST_SETTLE_STATES = ['done', 'failed'] as const;
/** The most explorations a list carries; the rest are counted. */
export const DECIDE_LIST_CAP = 20;

export const decidePaths = {
  studio: (g: string, dimension?: string, explorationId?: string) => `/api/games/${g}/studio${qs({ dimension, explorationId })}`,
  open: (g: string) => `/api/games/${g}/studio/explorations`,
  rounds: (g: string, explorationId: string) => `/api/games/${g}/studio/explorations/${encodeURIComponent(explorationId)}/rounds`,
  requests: (g: string) => `/api/games/${g}/studio/requests`,
  inbox: (g: string) => `/api/games/${g}/status/inbox${qs({ state: 'pending' })}`,
  answers: (g: string, since?: string) => `/api/games/${g}/studio/answers${qs({ since })}`,
} as const;

type Rec = Record<string, unknown>;
const isObj = (v: unknown): v is Rec => v != null && typeof v === 'object' && !Array.isArray(v);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

// IDs break timestamp ties without relying on a row's position in a changing list.
const answerKey = (answer: Rec): string => `${String(answer.updatedAt ?? '')}|${String(answer.explorationId ?? '')}`;


/**
 * One variant: what it answers, its verdict and note. In the overview only a count of its files; in the exploration read
 * in full its body and each file's whole path, folder and whether it is gone.
 */
function variantLine(v: Rec, full: boolean): Rec {
  const files = arr(v.files);
  const paths = arr(v.fileList).filter(isObj);
  return {
    id: v.id, label: v.label, kind: v.kind, summary: v.summary, verdict: v.verdict,
    ...(v.note ? { note: v.note } : {}),
    ...(full && v.body ? { body: v.body } : {}),
    ...(files.length ? { files: full && paths.length
      ? paths.map((f) => ({ path: f.path, folder: `${String(f.folder)}'s folder`, ...(f.gone ? { gone: 'the file is gone' } : {}) }))
      : files.length } : {}),
    ...(full && files.length && !paths.length ? { paths: POOF_IS_OLDER } : {}),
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
    ...(e.pickedVariantIds ? { pickedVariantIds: e.pickedVariantIds } : {}),
    rounds: rounds.length,
    [full ? 'allRounds' : 'latestRound']: shownRounds.map((r) => ({
      id: r.id, n: r.n, by: r.by, blind: r.blind, direction: r.direction,
      ...(r.councilRunId ? { councilRunId: r.councilRunId } : {}),
      variants: arr(r.variants).filter(isObj).map((v) => variantLine(v, full)),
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
  source: obj({
    seat: { type: 'string', description: 'Who made it: the agent or role, e.g. "Claude Code".' },
    model: { type: 'string', description: 'The model, e.g. "claude-sonnet-5-6".' },
    effort: { type: 'string', description: 'Reasoning effort, if set.' },
  }, ['seat', 'model']),
  recommended: { type: 'boolean', description: 'true on the option you recommend (at most one per round); the page shows a quiet "Recommended" badge.' },
}, ['kind', 'summary']);

export const DECIDE_TOOLS: ToolDef[] = [
  {
    name: 'pof_decide_list',
    annotations: readOnly('Decision Studio: list'),
    description:
      'The Decision Studio of a game (answered by the owner in the Floor Plan\'s Hall, /?g=<gameId>&at=hall): its explorations of design decisions, newest first, each with its state (exploring, picked, parked) and its latest round of variants (label, kind, one-line summary, the owner\'s verdict and note). '
      + 'Also counts the owner\'s pending "more" requests and names running council runs. Pass `explorationId` for every round of one exploration, with each option\'s body and the path of each of its files, or `dimension` to filter. '
      + 'Who made an option stays hidden on blind rounds until the owner picks or sets the question aside.',
    inputSchema: obj({ gameId: GAME_ID, dimension: { type: 'string', description: 'Only explorations of this decision id (e.g. "look.animation").' }, explorationId: EXPLORATION_ID }, ['gameId']),
    example: { args: { gameId: EXAMPLE_GAME }, note: 'Read-only; a game with no explorations answers an empty list.' },
    handler: async (args, pof) => {
      const gameId = gameIdArg(args);
      const explorationId = optStr(args, 'explorationId');
      const res = await pof.get(decidePaths.studio(gameId, optStr(args, 'dimension'), explorationId));
      return summarizeStudio(res, explorationId);
    },
  },
  {
    name: 'pof_decide_open',
    annotations: writes('Decision Studio: open an exploration'),
    description:
      'Open an exploration of one design decision so the owner can compare variants in the Hall (/?g=<gameId>&at=hall/decision:<gameId>:<dimension>). `dimension` is a decision id of the game\'s status set (poof_status_get lists them); `question` is the question in plain words. '
      + 'One exploration per decision at a time: a second one is refused (409) naming the open one; add a round to it instead. A game with no status is refused, because the owner would see nothing. '
      + 'When the answer carries `settled`, the owner has already decided this: they are shown that you ask to reopen it. Then add round 1 with pof_decide_add_round.',
    inputSchema: obj({ gameId: GAME_ID, dimension: { type: 'string', description: 'A decision id, e.g. "look.animation".' }, question: STR, by: { type: 'string', description: 'Who is asking (your agent or model name); the owner sees it.' } }, ['gameId', 'dimension', 'question']),
    handler: async (args, pof) => {
      const gameId = gameIdArg(args);
      return pof.post(decidePaths.open(gameId), { dimension: reqStr(args, 'dimension'), question: reqStr(args, 'question'), ...(typeof args.by === 'string' && args.by.trim() ? { by: args.by } : {}) });
    },
  },
  {
    name: 'pof_decide_add_round',
    annotations: writes('Decision Studio: add a round of variants'),
    description:
      'Add a round of 1-12 variants to an open exploration; they are labelled A, B, ... in order. Write each variant\'s `summary` as the one-line answer it proposes. '
      + 'Images and spike pages: make them anywhere inside the game folder (or the Studio file area) and pass their absolute paths in `copyFrom`; Poof copies them into the round. '
      + 'A playable option is `kind: "spike"`: a page (entry `.html` first, `index.html` is found by itself) with its files in its own folder, self-contained. The owner presses Play; it runs with scripts only and NO network: nothing from a CDN, no other option\'s files, no forms, popups, localStorage or SharedArrayBuffer (export an engine web build without threads). '
      + 'Poof opens png jpg webp gif svg, mp4 webm, mp3 ogg wav m4a flac, glb gltf fbx obj, txt md json, up to 128 MB each; a page may also read js css wasm pck data unityweb bin and fonts. The answer names in `notShown` any file the owner will not be able to open, and in `leftOut` any file not copied because its name says it holds secrets. Give each option its `source` so the owner learns who made it; `blind: true` hides it until the owner picks or sets the question aside. '
      + 'Pictures the owner must judge go here: one picture per option, at most 12 a round, more pictures as further rounds of the same question. The owner may keep several of any round and end the question with all of them; the answer lists every one. '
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
      const res = await pof.post(decidePaths.rounds(gameId, reqStr(args, 'explorationId')), body);
      const hidden = isObj(res) ? arr(res.notShown).filter(isObj) : [];
      return hidden.length
        ? { ...(res as Rec), note: `The round was added. The owner can not open ${hidden.length} file(s): ${hidden.map((h) => `${String(h.option)} ${String(h.file)} (${String(h.why)})`).join('; ')}` }
        : res;
    },
  },
  {
    name: 'pof_decide_requests',
    annotations: readOnly('Decision Studio: pending requests'),
    description:
      'The requests from the Hall that you serve, oldest first: a new round (the ones without a council preset), a note, or the production hand-off, each with what the owner did, their words, what to do and the call that settles it. '
      + 'These are the requests among the items of poof_inbox; settle each once, with pof_decide_request_done or poof_inbox_ack.',
    inputSchema: obj({ gameId: GAME_ID }, ['gameId']),
    example: { args: { gameId: EXAMPLE_GAME }, note: 'Read-only; no pending requests answers pending: 0.' },
    handler: async (args, pof) => {
      const gameId = gameIdArg(args);
      const inbox = ownerInbox(await pof.get(decidePaths.inbox(gameId)));
      if (inbox.missing) throw new Error(inbox.missing);
      const requests = inbox.studio.filter((i) => String(i.id).startsWith('rq-')).map((i) => phraseStudioItem(i, gameId));
      return { gameId, pending: requests.length, requests };
    },
  },
  {
    name: 'pof_decide_answers',
    annotations: readOnly('Decision Studio: the owner\'s answers'),
    description:
      'What the owner did in the Hall, read here each turn instead of answers pasted into chat. Per exploration changed after `since` (every exploration without it), oldest change first: the decision id, question, state, '
      + 'the picked variant (label + summary; when they kept several, `kept` lists every one with its round and label, and `picked` is only the first), the owner\'s own answer (override) if they wrote one, the owner\'s exploration note (latest, plus the notes sent since; "pick B but darker"), verdicts with notes, and pending "more" requests. '
      + 'Pass the answer\'s `next` unchanged as `since` on the following call. If `more` is true, keep polling to finish reading the changes, including explorations sharing a timestamp. An oversized exploration is marked `shortened` with its full answer available at the HTTP `details` path. A pick is already written as the decision\'s answer in the status; act on the note and the requests.',
    inputSchema: obj({
      gameId: GAME_ID,
      since: { type: 'string', description: 'The previous answer\'s next cursor, or an ISO time to start reading changes after.' },
    }, ['gameId']),
    example: { args: { gameId: EXAMPLE_GAME }, note: 'Read-only; a game with no explorations answers an empty list.' },
    handler: async (args, pof) => {
      const gameId = gameIdArg(args);
      const since = optStr(args, 'since');
      // A continuation carries the original note cutoff and the last delivered timestamp and ID.
      const separator = since?.indexOf('|') ?? -1;
      const cutoff = separator < 0 ? since : since?.slice(0, separator);
      const after = separator < 0 ? undefined : since?.slice(separator + 1);
      const path = decidePaths.answers(gameId, cutoff);
      const res = await pof.get(path);
      const s = isObj(res) ? res : {};
      const answers = arr(s.answers).filter(isObj)
        .map((answer) => ({ answer, key: answerKey(answer) }))
        .filter(({ key }) => after === undefined || key > after)
        .sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
      let end = answers.length;
      for (;;) {
        const page = answers.slice(0, end).map(({ answer }) => answer);
        const more = end < answers.length;
        const next = more ? `${typeof s.since === 'string' ? s.since : cutoff ?? ''}|${answers[end - 1].key}` : s.next;
        const requests = page.reduce((n, a) => n + arr(a.pendingRequests).length, 0);
        const result = {
          gameId,
          since: s.since,
          answers: page,
          next,
          ...(more ? { more } : {}),
          changed: page.length,
          note: page.length
            ? `${page.length} exploration(s) changed.${requests ? ` ${requests} "more" request(s) wait (pof_decide_requests).` : ''} Next call: since "${String(next ?? '')}".`
            : 'Nothing changed since then.',
        };
        if (JSON.stringify(result).length <= RESULT_MAX_CHARS) return result;
        if (end === 1) {
          const { explorationId, updatedAt, state, question, ownerNote } = page[0];
          return {
            ...result,
            answers: [{
              explorationId, updatedAt, state,
              question: typeof question === 'string' ? question.slice(0, 1000) : undefined,
              ownerNote: typeof ownerNote === 'string' ? ownerNote.slice(0, 1000) : undefined,
              shortened: true,
            }],
            details: path,
          };
        }
        end = Math.floor(end / 2);
      }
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
