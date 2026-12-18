import { type ToolDef, reqStr, optStr, obj, STR, BOOL, readOnly, writes, qs } from './shared.js';

/**
 * The status family (Floor Plan WP2, 2026-12-17): the tools the owner's own LLM agent uses to onboard a game into
 * Poof's project status and keep it current. A thin adapter over `/api/games/[gameId]/status/*` and `/api/games`
 * (registration). The data plane, its rules and its routes are documented in `docs/architecture/project-status.md`.
 *
 * pof-mcp cannot import app code, so the wire vocabulary below is MIRRORED from its one authority:
 * `STATUS_WRITE_OPS` from `src/app/api/games/[gameId]/status/write/route.ts`, `DECISION_ACTIONS` from
 * `src/lib/game-status/writes.ts`, the game id rule from `GAME_ID_PATTERN` (`src/lib/games/types.ts`).
 * `status.test.ts` reads those files' TEXT and fails when a mirror here drifts.
 *
 * Three properties this family keeps.
 *
 * 1. **One validation door, and it is the app's.** Handlers check only what keeps a URL well-formed (the game id)
 *    and the closed enums an agent can get wrong before a round trip. Everything else is judged by the write
 *    route, and a refusal comes back as a tool error carrying the route's own message, word for word.
 * 2. **Bounded reads.** `poof_status_get` never dumps all 65 decisions with their history (or the views' blocks); it
 *    lists what needs work (asked, proposed, open) by id, and one decision in full only when asked for it.
 * 3. **The agent acks; nothing acks for it.** An owner's click stays pending until `poof_inbox_ack` settles it.
 */

// ── Mirrors (guarded by status.test.ts) ────────────────────────────────────────────────────────────────

/** Mirrors `STATUS_WRITE_OPS` in the write route. */
export const STATUS_WRITE_OPS = ['writeDecision', 'openProblem', 'fixProblem', 'addEvidence', 'importAssets', 'setMeta', 'setView'] as const;
/** Mirrors `DECISION_ACTIONS` in `src/lib/game-status/writes.ts`. */
export const DECISION_ACTIONS = ['ask', 'propose', 'confirm', 'change', 'lock', 'na', 'evidence', 'block', 'reopen'] as const;
/** Mirrors `GAME_ID_PATTERN` (the `pof.game/1` slug rule). */
export const GAME_ID_PATTERN = /^[a-z0-9][a-z0-9-]{1,62}$/;
/** Mirrors `DimensionId` in `@pof-std/contracts` (`<area>.<camelCaseKey>`). */
export const DIMENSION_ID = /^[a-z][a-z0-9]{1,31}\.[a-z][A-Za-z0-9]{1,47}$/;
export const ACK_STATES = ['applied', 'failed'] as const;
/** The eight areas of `DEFAULT_DIMENSIONS` (`@pof-std/contracts` `dimensions.ts`), in display order. */
export const AREA_IDS = ['vision', 'play', 'story', 'systems', 'look', 'tech', 'ship', 'rights'] as const;
/** The block types of `ViewBlockSchema` (`@pof-std/contracts` `status.ts`) and the limits per view. */
export const VIEW_BLOCK_TYPES = ['figure', 'text', 'facts', 'chips', 'steps', 'checklist', 'images', 'cards', 'bars', 'swatches', 'progress', 'tally', 'trend', 'asks'] as const;
export const VIEW_ROOM_MAX = 3;
export const VIEW_HALL_MAX = 12;

export const statusPaths = {
  snapshot: (g: string) => `/api/games/${g}/status`,
  write: (g: string) => `/api/games/${g}/status/write`,
  inbox: (g: string) => `/api/games/${g}/status/inbox${qs({ state: 'pending' })}`,
  ack: (g: string) => `/api/games/${g}/status/inbox/ack`,
  register: () => '/api/games',
} as const;

/** The most entries any one list in a bounded read carries; the rest are counted, never silently dropped. */
export const LIST_CAP = 40;

// ── argument helpers ────────────────────────────────────────────────────────────────────────────────────────

function gameIdArg(args: Record<string, unknown>): string {
  const g = reqStr(args, 'gameId');
  if (!GAME_ID_PATTERN.test(g)) throw new Error(`"gameId" must be a game id like "my-game" (lowercase letters, digits, dashes, 2-63 chars); got "${g}"`);
  return g;
}

function oneOf<T extends string>(args: Record<string, unknown>, key: string, allowed: readonly T[]): T {
  const v = reqStr(args, key);
  if (!(allowed as readonly string[]).includes(v)) throw new Error(`"${key}" must be one of: ${allowed.join(', ')}; got "${v}"`);
  return v as T;
}

type Rec = Record<string, unknown>;
const isObj = (v: unknown): v is Rec => v != null && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.length ? v : undefined);
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

/** A capped list plus how many were left out (absent when none were). */
function capped<T>(items: T[]): { items: T[]; more?: number } {
  return items.length > LIST_CAP ? { items: items.slice(0, LIST_CAP), more: items.length - LIST_CAP } : { items };
}

// ── the bounded summary ──────────────────────────────────────────────────────────────────────────────────────

/** Reduce a `pof.status-snapshot/4` to what an agent acts on. Tolerates a partial snapshot (never throws). */
export function summarizeSnapshot(snap: unknown): Rec {
  const s = isObj(snap) ? snap : {};
  const dims = isObj(s.dimensions) ? s.dimensions : {};
  const byState: Record<string, number> = {};
  const asked: Rec[] = [];
  const proposed: Rec[] = [];
  const open: Rec[] = [];
  for (const [id, raw] of Object.entries(dims)) {
    if (!isObj(raw)) continue;
    const state = str(raw.state) ?? 'open';
    byState[state] = (byState[state] ?? 0) + 1;
    const prov = isObj(raw.provenance) ? raw.provenance : {};
    if (state === 'asked') asked.push({ id, label: raw.label, question: raw.question, ...(raw.proposal ? { proposal: raw.proposal } : {}) });
    else if (state === 'proposed') proposed.push({ id, label: raw.label, proposal: raw.proposal, ...(prov.source ? { source: prov.source } : {}) });
    else if (state === 'open') open.push({ id, label: raw.label, who: raw.who });
  }
  const blockers = arr(s.blockers).filter(isObj).map((b) => {
    const action = isObj(b.action) ? b.action : undefined;
    return {
      rank: b.rank, id: b.id, kind: b.kind, dimension: b.dimension, severity: b.severity, title: b.title,
      ...(b.cause ? { cause: b.cause } : {}),
      ...(action ? { needsHuman: action.needsHuman, choices: arr(action.choices).filter(isObj).map((c) => c.label) } : {}),
    };
  });
  const areas = arr(s.areas).filter(isObj).map((a) => ({ id: a.id, label: a.label, status: a.status, dimensions: a.dimensions, counts: a.counts }));
  const assets = isObj(s.assets) ? s.assets : undefined;
  const inbox = isObj(s.inbox) ? s.inbox : { pending: 0 };
  // Which targets have a view (ids only, never the blocks), and which areas still show no room.
  const views = isObj(s.views) ? s.views : {};
  const viewTargets = Object.keys(views).sort();
  const roomsMissing = areas.map((a) => String(a.id)).filter((id) => !(isObj(views[id]) && Array.isArray(views[id].room)));
  return {
    gameId: s.gameId,
    asOf: s.asOf,
    ...(isObj(s.meta) ? { meta: s.meta } : {}),
    ...(isObj(s.readiness) ? { readiness: s.readiness } : {}),
    decisions: { total: Object.keys(dims).length, byState },
    areas,
    ...(s.dominant ? { dominant: s.dominant } : {}),
    asked: capped(asked),
    proposed: capped(proposed),
    open: capped(open),
    problems: { ...capped(blockers), ranking: s.ranking },
    inbox,
    ...(assets ? { assets: { total: assets.total } } : {}),
    views: { targets: viewTargets, roomsMissing },
    note:
      (typeof inbox.pending === 'number' && inbox.pending > 0 ? `${inbox.pending} owner click(s) are pending: call poof_inbox first. ` : '')
      + 'Pass `dimension` to read one decision in full (answer, proposal, reason, provenance, its problems and history).',
  };
}

/** One decision in full: its view, the open problems on it, and its own history lines (newest first, capped). */
export function decisionDetail(snap: unknown, dimension: string): Rec {
  const s = isObj(snap) ? snap : {};
  const dims = isObj(s.dimensions) ? s.dimensions : {};
  const view = dims[dimension];
  if (!isObj(view)) throw new Error(`"${dimension}" is not a decision of this game's set (see the ids poof_status_get lists)`);
  const problems = arr(s.blockers).filter((b) => isObj(b) && b.dimension === dimension);
  const history = arr(s.history).filter((h) => isObj(h) && h.dimension === dimension);
  return { gameId: s.gameId, asOf: s.asOf, dimension, decision: view, problems, history: capped(history) };
}

// ── inbox phrasing ───────────────────────────────────────────────────────────────────────────────────────────

const ALIGN = 'Bring every decision that depends on it, any open problem about it, and any game file that states the old value into line with it';

function ackHint(gameId: string | undefined, id: string): string {
  const g = gameId ? `gameId: "${gameId}", ` : '';
  return `then call poof_inbox_ack { ${g}id: "${id}", state: "applied", note: "<one line: what you changed>" } (state "failed" with the reason if you cannot apply it).`;
}

/**
 * One pending click, phrased for the agent: what the owner did (`said`), and what to do next (`todo`).
 * `snap` is optional: with it, decisions are named by label and problems by title.
 */
export function phraseInboxItem(item: Rec, snap?: unknown): Rec {
  const s = isObj(snap) ? snap : {};
  const dims = isObj(s.dimensions) ? s.dimensions : {};
  const id = String(item.id ?? '');
  const ack = ackHint(str(item.gameId) ?? str(s.gameId), id);
  const p = isObj(item.payload) ? item.payload : {};
  const dimension = str(item.dimension);
  const problemId = str(item.problemId);
  const base = { id, kind: item.kind, createdAt: item.createdAt, expiresAt: item.expiresAt };

  if (problemId) {
    const b = arr(s.blockers).find((x) => isObj(x) && x.id === problemId) as Rec | undefined;
    const name = b?.title ? `problem ${problemId} "${String(b.title)}"` : `problem ${problemId}`;
    const target = { problemId, ...(b?.title ? { title: b.title } : {}), ...(b?.dimension ? { dimension: b.dimension } : {}) };
    if (item.kind === 'answer' && p.choice) {
      return {
        ...base, target,
        said: `The owner chose "${String(p.choice)}" for ${name}${p.then ? `: ${String(p.then)}` : ''}.`,
        todo: `Carry out that choice. When the problem is resolved, close it with poof_status_write { op: "fixProblem", id: "${problemId}", note }. ${ALIGN}; ${ack}`,
      };
    }
    return {
      ...base, target,
      said: `The owner asked you to decide how to handle ${name}.`,
      todo: `Pick the option you would recommend (or the fix), carry it out, and close the problem with fixProblem when it is resolved. ${ALIGN}; ${ack} Name your choice in the note.`,
    };
  }

  const view = dimension && isObj(dims[dimension]) ? (dims[dimension] as Rec) : undefined;
  const name = view?.label ? `"${String(view.label)}" (${dimension})` : `${dimension ?? 'a decision'}`;
  const target = { dimension, ...(view?.label ? { label: view.label } : {}), ...(view?.question ? { question: view.question } : {}) };
  const moved = p.from !== undefined && p.to !== undefined ? ` It went from ${String(p.from)} to ${String(p.to)}.` : '';

  if (item.kind === 'answer') {
    return {
      ...base, target,
      said: `The owner answered ${name}: "${String(p.value ?? '')}".${moved}`,
      todo: `Treat that as the owner's answer; do not re-ask it. ${ALIGN}; ${ack}`,
    };
  }
  if (item.kind === 'decide-for-me') {
    const accepted = typeof p.applied === 'string' && p.applied.startsWith('Accepted the proposal');
    return accepted
      ? {
          ...base, target,
          said: `The owner let you decide ${name}; your proposal was accepted and is now confirmed.${moved}`,
          todo: `${ALIGN}; ${ack}`,
        }
      : {
          ...base, target,
          said: `The owner asked you to decide ${name}; nothing was proposed yet.`,
          todo: `Work the answer out from the game's files and confirm it (poof_status_write { op: "writeDecision", dimension: "${dimension ?? ''}", action: "confirm", value, reason, source }); the owner delegated this one. ${ALIGN}; ${ack}`,
        };
  }
  // move
  const to = String(p.to ?? '');
  const after =
    to === 'na' ? 'It no longer applies: close or re-point problems about it and drop work that only served it.'
      : to === 'open' ? 'Its answer was cleared: stop relying on it, and ask about it again only when it is next in line.'
        : to === 'locked' ? 'It is locked: you may not change it; make everything else agree with its answer.'
          : 'It stands as the owner\'s answer.';
  return {
    ...base, target,
    said: `The owner moved ${name} from ${String(p.from ?? '?')} to ${to}.`,
    todo: `${after} ${ALIGN}; ${ack}`,
  };
}

// ── the guide ────────────────────────────────────────────────────────────────────────────────────────────────

export const STATUS_GUIDE = `# Poof project status: onboarding and upkeep

You keep a game's project status in Poof: its design decisions, its open problems, the evidence behind them and its assets. The owner sees it on the Floor Plan page and can click there; every click waits for you in an inbox. Work in this order.

## (a0) A game that does not exist yet
With only an idea, the chat is your source. Before (a):
1. Agree the idea, genre and platforms with the user; genre playbooks are in Poof's \`docs/knowledge/genres/\`, mechanic cards in \`docs/knowledge/mechanics/\`.
2. Choose \`engine.kind\`: \`web\` (Poof's own browser engine, phones and browsers, marketplace-ready), \`godot\`, \`ue5\` or \`story\`.
3. Choose \`framework\`: \`web-action\` (action, cRPG, jRPG, tactics) or \`decision-story\`. Ids are not checked, so use one that exists.
4. Create an empty folder outside the Poof repo, \`git init\`, and propose \`pof.game.json\` as in (a). The repo holds only the game; design data and media live in Poof.
5. Register, \`setMeta\`, write the user's chat answers as \`confirm\` with \`source: "chat"\` and your drafts as \`propose\`.
6. Send decisions worth comparing (art, animation, combat feel) to the Decision Studio (h). On \`web\`, the first playable runs with \`npm run play -- <game folder>\` from Poof (it needs a \`game.poof.json\`).

## (a) Register the game
1. Make sure the game's root folder has a \`pof.game.json\` (format \`pof.game/1\`): \`{ "format": "pof.game/1", "id": "<slug>", "title": "...", "framework": "<slug>", "engine": { "kind": "ue5|godot|web|story", "version": "..." }, "designDir"?: "<relative path>", "evidenceDir"?: "<relative path>" }\`. If it is missing, propose its full contents to the user and write it only after they agree.
2. Register the folder with \`poof_game_register { root: "<absolute path>" }\`. Re-registering is harmless.
3. \`poof_status_get { gameId }\` answers "no project status yet" until your first write. \`poof_status_write { op: "setMeta", pitch?, genre?, engine?, phase?, launchAt?, launchLabel?, milestones? }\` onboards it.

The status has eight areas: vision, play, story, systems, look, tech, ship, rights. Old ids still work and mean their new one (\`knowhow.tests\` is \`tech.tests\`, \`knowhow.playtest\` is \`play.playtest\`, \`knowhow.certification\` is \`ship.certification\`, every \`production.*\` is \`ship.*\`). \`knowhow.framework\` and \`knowhow.rules\` are gone: they are your settings, not decisions.

## (b) Read before you write
Read the game's docs and machine-readable files first. Prefer generated sources (status files, evidence JSON, version pins, CI) over narrative docs, which go stale. When two sources disagree, trust the newer generated one and record the disagreement as a problem (d).

## (c) Draft decisions from files
\`poof_status_get { gameId }\` lists every decision that is open, asked or proposed, by id. For each one a file answers, write \`{ op: "writeDecision", dimension, action: "propose", proposal, reason?, source }\`. \`source\` is the repo-relative path plus a line or key (\`docs/pitch.md:12\`). Keep proposals short, in the game's own words.
Never confirm, change or lock a decision on the owner's behalf. Those are the owner's moves; "decide for me" in the inbox is the one exception.

## (d) Flag problems
Stale or contradictory facts become problems: \`{ op: "openProblem", kind, dimension, severity: "blocked"|"attention", title, detail?, cause, action }\`. Typical causes: files disagree, evidence older than its claim, a question answered elsewhere, red CI. \`kind\` is a short slug (\`buildfail\`, \`stale-doc\`, ...).
Every problem gets \`action: { who, what, needsHuman, choices }\`. Set \`needsHuman: true\` only when a person must act. When the owner must choose, give 2-3 \`choices: [{ label, then }]\`, where \`then\` says in a few words what happens next. Otherwise use \`choices: []\`. Use \`severity: "blocked"\` only when the decision cannot move until the problem is solved. Close a problem with \`{ op: "fixProblem", id, note }\` when it is solved.

## (e) Import evidence
Attach machine-written check results (test reports, build logs, evidence JSON) to the decision they prove.
- When the decision is settled: \`{ op: "writeDecision", dimension, action: "evidence", evidence: { name, passed, runRef?, checked? } }\`.
- When it is not: \`{ op: "addEvidence", dimension, name, passed, runRef?, checked? }\`.
\`checked\` is when the check ran. When the evidence is older than the code or claim it covers, say so in \`name\` and open a problem.

## (f) Import assets
If the game keeps a provenance or manifest log of its assets, import it with \`{ op: "importAssets", assets: [{ id, name, category?, stage?, licence?, source?, tool?, model?, path? }] }\`. One record per file, its \`id\` the file's repo-relative path (no \`..\`, at most 256 characters), so a re-import changes nothing.

## (g) Mark what does not apply
For a decision that does not fit this game, write \`{ op: "writeDecision", dimension, action: "na", reason }\`, the reason in one line.

## (h) Ask in chat, one question at a time
After drafting, ask the user in chat about decisions no file answers. Ask one question per message, starting with the dominant item \`poof_status_get\` names. Mark the one you are asking with \`action: "ask"\`. When they answer, write \`action: "confirm"\` with \`value\` and \`source: "chat"\`. Never ask what a file already answers; propose it instead.
If the user answers in batches, ask several related questions at once and write every answer they give. A decision worth comparing goes to the Decision Studio instead: the \`decide\` tools (\`pof_decide_open\`, \`pof_decide_add_round\`; \`council\` tools make variants) and the page \`/decide?g=<gameId>\`. The owner's pick comes back as an answer in the inbox (i).

## (i) Every turn: the inbox first
At the start of every turn, before anything else, call \`poof_inbox { gameId }\` (a hook may have listed the pending clicks already). For each click:
1. Do what its \`todo\` says: bring the decisions that depend on it, the problems about it and the game's files into line.
2. Settle it with \`poof_inbox_ack { gameId, id, state: "applied", note }\`, where the note says in one line what you changed.
3. If you cannot apply it, use \`state: "failed"\` and give the reason.
An unacked click expires after 7 days. A 409 on ack means it was already settled (superseded or expired); move on.

## (j) Tell the user what they will see
After a pass, tell the user in a few lines what the Floor Plan now shows: readiness, which areas are done, partial or waiting, the top problem and its choices, what waits for their confirmation, and which question comes next.
Point them to the Floor Plan to confirm, change, lock or answer. Their clicks reach you through the inbox.

## Views: what the rooms and the hall show
The Floor Plan draws each area as a room, and the centre hall shows the open room or decision. You fill them with typed blocks: \`{ op: "setView", target, room?, hall? }\`. \`target\` is an area id or a decision id. A room holds at most ${VIEW_ROOM_MAX} blocks and the hall at most ${VIEW_HALL_MAX}. A decision target has a hall only. Each write replaces the whole view; \`clear: true\` deletes it.

**A room at rest draws ONE block**, the most visual you wrote: \`progress\`, then \`tally\`, \`trend\`, \`figure\`, \`steps\`, \`bars\`, \`swatches\`, \`images\`, \`checklist\` (as a meter), \`cards\` with pictures. \`text\`, \`facts\`, \`chips\` and \`asks\` never draw in a room. So write each room as **one visual block** and put the detail in the **hall**: an open room shows its other blocks, then the hall's (a hall block of the same kind replaces the room's).

**Never restate what Poof derives**: per room, decisions by state, open problems (age, who moves), evidence freshness and the last 14 days of changes; on ship, the timeline from \`meta.milestones\` + \`launchAt\`.

**Ask, never invent.** Every number comes from a file, a count or a check. What you cannot estimate or fill goes in the hall's \`asks\`: each question with what its answer \`unlocks\` and the \`dimension\` it lands on.

During onboarding, write a room and a hall for every one of the eight areas, from this game's own facts:
- **vision**: a \`progress\` of playtime toward the estimated whole, with \`parts\` per act; when the estimate moves, keep the old one as \`was\` + \`wasOn\`.
- **play**: the core loop as a \`steps\` cycle; hall: a \`tally\` of playtest coverage (\`verb: "playtested"\`).
- **story**: a \`tally\` of quests per act, one item per act with something designed (named is not designed), its \`estimate\` when known, entries with a \`note\`; hall: the tally, the story spine, drill detail.
- **systems**: a \`checklist\` of systems, each line's \`evidence\` its tests or its last regression.
- **look**: the palette as \`swatches\` early; once production starts, a \`progress\` of assets or voice recorded (\`verb: "recorded"\`); hall: real \`images\`, providers and tools as \`cards\`.
- **tech**: a \`trend\` of frame time against the budget (\`target\`) once dated runs exist, else a \`checklist\` of what a production-ready project on the actual engine still needs (\`source: "Godot knowledge"\`), each line with its \`evidence\` and the \`problem\` id it waits on; hall: the engine as a \`figure\`.
- **ship**: Poof draws the milestones, so keep \`meta.milestones\` and \`launchAt\` current (below); a \`steps\` spine only while nothing is dated; hall: a \`trend\` of open problems, the store's \`checklist\`.
- **rights**: a \`trend\` of provenance coverage, or the rights \`checklist\`; hall: provenance and licence \`facts\`.
Write a hall for a decision that deserves its own page: \`story.cast\` as \`cards\` with portraits and \`state: "missing"\` slots.

The blocks, one example each:
- \`{ type: "figure", value: "5/10", unit: "ready", label: "Shipping checklist" }\`
- \`{ type: "text", text: "...", quote?: true }\`
- \`{ type: "facts", rows: [{ label: "Engine", value: "Godot 4.4" }] }\`
- \`{ type: "chips", items: [{ label: "Gamepad", state: "todo" }] }\`
- \`{ type: "steps", shape: "cycle"|"spine", items: [{ label: "Act 1", state: "done", note?, image?, steps? }] }\`
- \`{ type: "checklist", source, items: [{ label: "CI export", state: "missing", evidence?, problem? }] }\`
- \`{ type: "images", items: [{ ref: { asset: "<id>" } | { path: "art/x.png" }, label?, tag: "in game" }] }\`
- \`{ type: "cards", items: [{ name, role?, image?, tag?, lines?, state? }] }\`
- \`{ type: "bars", unit?, items: [{ label, value, highlight? }] }\`
- \`{ type: "swatches", items: [{ name: "Ink", color: "#1d1b2e", rule? }] }\`
- \`{ type: "progress", unit: "min", verb?, built: 9, designed?: 24, estimate: 274, estimateMax?, firm?, parts?: [{ label: "Act 1", built: 5, designed?: 5, estimate: 55 }], was?: 240, wasOn?: "2026-11-02" }\` (designed includes built; "~" unless \`firm\`)
- \`{ type: "tally", unit?: "quests", verb?, items: [{ label: "Act 1", designed: 3, built: 1, estimate?: 9, note?, entries?: [{ label, state?, note? }] }] }\` (\`designed: 0\` is not drawn)
- \`{ type: "trend", unit: "ms", better: "down", target?: 16.6, points: [{ at: "2026-12-01", value: 14.2, fail? }] }\` (2 to 90 points; Poof reads the newest value, its age, the target gap and the direction from them: write no verdict)
- \`{ type: "asks", items: [{ question: "How many quests should Act 2 hold?", unlocks: "the Act 2 estimate", dimension?: "story.quests" }] }\` (1 to 6)
Item \`state\`: done, partial, todo, failing, decided, missing, info. Every block takes an optional \`title\`.
Captions count only \`done\` (partial is named beside it); a bars room never shows a sum.

Be honest. Tag an image \`"in game"\` only when it is in the build, otherwise \`"art target"\`. A real gap is \`state: "missing"\`, shown as a gap. An \`{ asset }\` must be an imported asset id; a \`{ path }\` is relative to the game folder (.png .jpg .webp .gif).

For the countdown and the ship timeline, set \`{ op: "setMeta", launchAt, launchLabel: "Steam Next Fest", milestones: [{ label, date: "YYYY-MM-DD", done? }] }\` (1 to 8 milestones).

## Rules
- Errors from a write come back word for word. Fix the call; do not retry it unchanged. A locked decision refuses every action but \`evidence\` (409).
- Every write lands in the game's history: write only what you can cite.
`;

// ── schemas ─────────────────────────────────────────────────────────────────────────────────────────────────

const GAME_ID = { type: 'string', description: 'The game id: the `id` in the game folder\'s pof.game.json (a registered game, e.g. "my-game").' } as const;
const DIMENSION = { type: 'string', description: 'A decision id, `<area>.<camelCaseKey>` (e.g. "vision.pitch"), as poof_status_get lists them.' } as const;

/** A view's blocks: typed by `type`; the app validates every field (poof_status_guide lists each block's shape). */
function VIEW_BLOCKS(max: number) {
  return {
    type: 'array', minItems: 1, maxItems: max,
    items: { type: 'object', properties: { type: { type: 'string', enum: [...VIEW_BLOCK_TYPES] }, title: STR }, required: ['type'] },
  };
}

const PROBLEM_ACTION = obj({
  who: STR,
  what: STR,
  needsHuman: BOOL,
  choices: { type: 'array', items: obj({ label: STR, then: { type: 'string', description: 'What happens next, in a few words.' } }, ['label', 'then']) },
}, ['who', 'what', 'needsHuman', 'choices']);

const WRITE_FIELDS: Record<string, unknown> = {
  dimension: DIMENSION,
  action: {
    description: `writeDecision: one of ${DECISION_ACTIONS.join(' | ')}. openProblem: the problem's action { who, what, needsHuman, choices[{ label, then }] }.`,
    anyOf: [{ type: 'string', enum: [...DECISION_ACTIONS] }, PROBLEM_ACTION],
  },
  value: { type: 'string', description: 'writeDecision confirm/change/lock: the answer.' },
  proposal: { type: 'string', description: 'writeDecision propose (or ask): the drafted answer.' },
  reason: { type: 'string', description: 'writeDecision: why (required for na and block).' },
  source: { type: 'string', description: 'writeDecision: where the answer came from, a repo-relative path plus line or key, or "chat". Kept when omitted.' },
  by: { type: 'string', description: 'Who decided: "Claude Code" (the default), "you" (the owner) or a person\'s name.' },
  evidence: { ...obj({ name: STR, passed: BOOL, runRef: STR, checked: STR }, ['name', 'passed']), description: 'writeDecision evidence: the proof.' },
  id: { type: 'string', description: 'openProblem (optional, default p-<8 hex>) / fixProblem (required): the problem id.' },
  kind: { type: 'string', description: 'openProblem: a lowercase slug (buildfail, desync, fps, stale-doc, ...).' },
  severity: { type: 'string', enum: ['blocked', 'attention'], description: 'openProblem.' },
  title: { type: 'string', description: 'openProblem: one line.' },
  detail: STR,
  cause: { type: 'string', description: 'openProblem: why it is a problem (two files disagree, stale evidence, red CI, ...).' },
  owner: STR,
  note: { type: 'string', description: 'fixProblem: how it was fixed.' },
  name: { type: 'string', description: 'addEvidence: the check\'s name.' },
  passed: { type: 'boolean', description: 'addEvidence: did the check pass.' },
  runRef: { type: 'string', description: 'addEvidence: a run id or report path.' },
  checked: { type: 'string', description: 'addEvidence: when the check ran (ISO instant).' },
  assets: {
    type: 'array',
    description: 'importAssets: one record per file; id = the repo-relative path (1..256 letters, digits, spaces, ".", "_", "-", "/"; no "..").',
    items: obj({ id: STR, name: STR, category: STR, stage: STR, licence: STR, source: STR, tool: STR, model: STR, path: STR }, ['id', 'name']),
  },
  pitch: STR,
  genre: STR,
  engine: STR,
  phase: STR,
  launchAt: { type: 'string', description: 'setMeta: an ISO instant.' },
  launchLabel: { type: 'string', description: 'setMeta: what launchAt is ("Steam Next Fest", "Release"), 1..60 characters.' },
  milestones: {
    type: 'array', minItems: 1, maxItems: 8,
    description: 'setMeta: the steps to launch; stored sorted by date.',
    items: obj({ label: STR, date: { type: 'string', description: 'YYYY-MM-DD' }, done: BOOL }, ['label', 'date']),
  },
  target: { type: 'string', description: `setView: an area id (${AREA_IDS.join(', ')}) or a decision id ("story.cast").` },
  room: { ...VIEW_BLOCKS(VIEW_ROOM_MAX), description: `setView: the room at rest (an area target only), 1..${VIEW_ROOM_MAX} blocks.` },
  hall: { ...VIEW_BLOCKS(VIEW_HALL_MAX), description: `setView: the hall when the room or decision is open, 1..${VIEW_HALL_MAX} blocks.` },
  clear: { type: 'boolean', description: 'setView: true deletes the target\'s view (give it alone).' },
};

// ── tools ───────────────────────────────────────────────────────────────────────────────────────────────────

export const STATUS_TOOLS: ToolDef[] = [
  {
    name: 'poof_status_guide',
    annotations: readOnly('Poof status: guide'),
    description:
      'The procedure for onboarding a game into Poof\'s project status and keeping it current: register, read before writing, draft decisions from files with sources, flag problems, import evidence and assets, mark not-needed, ask one question at a time, process the inbox every turn, and fill the Floor Plan\'s rooms and hall with views (the block catalogue). Read it once before the first status write of a session.',
    inputSchema: obj({}),
    example: { args: {}, note: 'Read-only; returns the guide text from this server.' },
    handler: async () => STATUS_GUIDE,
  },
  {
    name: 'poof_status_get',
    annotations: readOnly('Poof status: read'),
    description:
      'A bounded summary of a game\'s project status: readiness, the eight areas with counts, the dominant item, the decisions that are asked, proposed or open (by id), the ranked open problems, the pending inbox count, and which view targets are set (and which areas still show no room). '
      + 'Never lists every decision in full; pass `dimension` to read one decision in full (answer, proposal, reason, provenance, its problems and its history). '
      + 'A game with nothing written yet answers an error "<id> has no project status yet".',
    inputSchema: obj({ gameId: GAME_ID, dimension: DIMENSION }, ['gameId']),
    handler: async (args, pof) => {
      const gameId = gameIdArg(args);
      const dimension = optStr(args, 'dimension');
      if (dimension !== undefined && !DIMENSION_ID.test(dimension)) throw new Error(`"dimension" must be a decision id like "vision.pitch"; got "${dimension}"`);
      const snap = await pof.get(statusPaths.snapshot(gameId));
      return dimension ? decisionDetail(snap, dimension) : summarizeSnapshot(snap);
    },
  },
  {
    name: 'poof_status_write',
    // Destructive: change / reopen / na overwrite a stored answer.
    annotations: writes('Poof status: write', { destructive: true, idempotent: false }),
    description:
      'One write to a game\'s project status (passes through to the app\'s write door; every write is recorded in the game\'s history). '
      + '`op` and its fields: writeDecision { dimension, action, value?, proposal?, reason?, source?, by?, evidence? } '
      + `(action: ${DECISION_ACTIONS.join(', ')}); openProblem { id?, kind, dimension, severity, title, detail?, cause?, owner?, action? }; `
      + 'fixProblem { id, note? }; addEvidence { dimension, name, passed, runRef?, checked? }; importAssets { assets }; '
      + 'setMeta { pitch?, genre?, engine?, phase?, launchAt?, launchLabel?, milestones? }; setView { target, room?, hall?, clear? }. '
      + 'A refusal comes back as an error with the app\'s message word for word: fix the call, do not retry it unchanged. Read poof_status_guide first.',
    inputSchema: obj({ gameId: GAME_ID, op: { type: 'string', enum: [...STATUS_WRITE_OPS], description: 'Which write.' }, ...WRITE_FIELDS }, ['gameId', 'op']),
    handler: async (args, pof) => {
      const gameId = gameIdArg(args);
      const op = oneOf(args, 'op', STATUS_WRITE_OPS);
      const body: Rec = { op };
      for (const [k, v] of Object.entries(args)) {
        if (k === 'gameId' || k === 'op' || v === undefined || v === null) continue;
        body[k] = v;
      }
      return pof.post(statusPaths.write(gameId), body);
    },
  },
  {
    name: 'poof_inbox',
    annotations: readOnly('Poof status: inbox'),
    description:
      'The owner\'s pending clicks on the Floor Plan, oldest first, each phrased for you: what the owner did (`said`), on which decision or problem (`target`), and what to do next (`todo`). '
      + 'Call it at the start of every turn. For each click, bring dependent decisions, problems and files into line, then settle it with poof_inbox_ack. This read never acks anything.',
    inputSchema: obj({ gameId: GAME_ID }, ['gameId']),
    example: { args: { gameId: 'gtai' }, note: 'Read-only; an empty inbox answers pending: 0.' },
    handler: async (args, pof) => {
      const gameId = gameIdArg(args);
      const res = await pof.get(statusPaths.inbox(gameId));
      const items = arr(isObj(res) ? res.items : undefined).filter(isObj);
      if (items.length === 0) return { gameId, pending: 0, items: [], note: 'No pending clicks.' };
      // Names only: a snapshot that cannot be read leaves the items phrased by id.
      let snap: unknown;
      try { snap = await pof.get(statusPaths.snapshot(gameId)); } catch { snap = undefined; }
      return {
        gameId,
        pending: items.length,
        items: items.map((it) => phraseInboxItem(it, snap)),
        note: 'Process each click, then ack it with poof_inbox_ack { gameId, id, state, note }. Nothing is acked until you do.',
      };
    },
  },
  {
    name: 'poof_inbox_ack',
    annotations: writes('Poof status: ack a click', { idempotent: false }),
    description:
      'Settle one owner click from poof_inbox: `applied` when you brought everything into line, `failed` with the reason when you could not. '
      + 'The note is one line the owner reads in the history. A 409 means the click was already settled (by a newer click, by expiry or by an earlier ack); move on.',
    inputSchema: obj({
      gameId: GAME_ID,
      id: { type: 'string', description: 'The click id from poof_inbox.' },
      state: { type: 'string', enum: [...ACK_STATES] },
      note: { type: 'string', description: 'One line: what you changed, or why you could not.' },
    }, ['gameId', 'id', 'state', 'note']),
    handler: async (args, pof) => {
      const gameId = gameIdArg(args);
      const body = { id: reqStr(args, 'id'), state: oneOf(args, 'state', ACK_STATES), note: reqStr(args, 'note') };
      return pof.post(statusPaths.ack(gameId), body);
    },
  },
  {
    name: 'poof_game_register',
    // Idempotent: registering the same folder again is a no-op success (`created: false`).
    annotations: writes('Poof: register a game folder', { idempotent: true }),
    description:
      'Register a game folder with Poof. The folder must hold a valid pof.game.json (pof.game/1) and live outside the Poof repo. '
      + 'A repeat registration of the same folder changes nothing. A refusal (missing or invalid manifest, built-in or taken id) comes back as an error with its reason.',
    inputSchema: obj({ root: { type: 'string', description: 'Absolute path of the game\'s root folder (the one holding pof.game.json).' } }, ['root']),
    handler: async (args, pof) => pof.post(statusPaths.register(), { root: reqStr(args, 'root') }),
  },
];
