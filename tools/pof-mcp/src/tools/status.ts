import { type ToolDef, reqStr, optStr, gameIdArg, EXAMPLE_GAME, obj, STR, BOOL, readOnly, writes, qs } from './shared.js';
import { emptyNote, ownerInbox, phrasePick, phraseStudioItem } from './waiting.js';

/**
 * The status family (Floor Plan WP2, 2026-12-17): the tools the owner's own LLM agent uses to onboard a game into
 * Poof's project status and keep it current. A thin adapter over `/api/games/[gameId]/status/*`, `/api/games`
 * (registration) and `/api/games/[gameId]/where` (the counted strip of where a game stands). The data plane, its rules and its routes are documented in `docs/architecture/project-status.md`.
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
export const STATUS_WRITE_OPS = ['writeDecision', 'openProblem', 'fixProblem', 'addEvidence', 'importAssets', 'setMeta', 'setView', 'setProduction', 'logWork', 'recordMetric', 'submitPart', 'thoughtProgress', 'setRecipe', 'finishThought', 'setStructure', 'setLore', 'setSurvey', 'setRecords', 'removeRecords'] as const;
/** The Floor Plan v2 document ops whose payload rides in one object field (`lore`, `survey`), spread into the body. */
export const FLOOR_DOC_FIELDS = { setLore: 'lore', setSurvey: 'survey' } as const;
/** Mirrors `AREA_STATES` in `@pof-std/contracts` `floor.ts` (an area's honesty on the Floor Plan). */
export const FLOOR_AREA_STATES = ['measured', 'partial', 'decision-only', 'no-source', 'not-in-genre', 'proposed'] as const;
/** Mirrors `AREA_SIZES` and `ASSET_MEDIA_TYPES` (`floor.ts`, `src/lib/game-status/assetMedia.ts`). */
export const FLOOR_AREA_SIZES = ['S', 'M', 'L'] as const;
export const ASSET_MEDIA_TYPES = ['image', 'gif', 'audio', 'video', 'model'] as const;
/** Mirrors `DECISION_ACTIONS` in `src/lib/game-status/writes.ts`. */
export const DECISION_ACTIONS = ['ask', 'propose', 'confirm', 'change', 'lock', 'na', 'evidence', 'block', 'reopen'] as const;
export { GAME_ID_PATTERN } from './shared.js';
/** Mirrors the thought id of `ThoughtSchema` (`dispatch.ts`). */
export const THOUGHT_ID = /^t-[0-9a-f]{8}$/;
/** Mirrors `DimensionId` in `@pof-std/contracts` (`<area>.<camelCaseKey>`). */
export const DIMENSION_ID = /^[a-z][a-z0-9]{1,31}\.[a-z][A-Za-z0-9]{1,47}$/;
export const ACK_STATES = ['applied', 'failed'] as const;
/** The eight areas of `DEFAULT_DIMENSIONS` (`@pof-std/contracts` `dimensions.ts`), in display order. */
export const AREA_IDS = ['vision', 'play', 'story', 'systems', 'look', 'tech', 'ship', 'rights'] as const;
/** The block types of `ViewBlockSchema` (`@pof-std/contracts` `status.ts`) and the limits per view. */
export const VIEW_BLOCK_TYPES = ['figure', 'text', 'facts', 'chips', 'steps', 'checklist', 'images', 'cards', 'bars', 'swatches', 'progress', 'tally', 'trend', 'asks'] as const;
/** The Floor Plan's rooms (`PLAN_ROOM_IDS`, `@pof-std/contracts` `production.ts`) and the work states. */
export const PLAN_ROOM_IDS = ['vision', 'story', 'characters', 'run', 'art', 'sound', 'tech'] as const;
export const WORK_STATES = ['planned', 'running', 'paused', 'done', 'failed'] as const;
/** Mirrors `THOUGHT_ENDED` in `dispatch.ts`: a thought in one of these states is finished. */
export const THOUGHT_ENDED = ['done', 'failed', 'cancelled'] as const;
/** Mirrors `ART_KINDS`, `SOUND_KINDS` and `METRIC_KINDS` in `production.ts`. */
export const ART_KINDS = ['environments', 'props', 'weapons', 'hud', 'marketing', 'effects', 'other'] as const;
export const SOUND_KINDS = ['music', 'sfx', 'ambience', 'voice', 'other'] as const;
export const METRIC_KINDS = ['stack', 'perf', 'size', 'quality'] as const;
export const VIEW_ROOM_MAX = 3;
export const VIEW_HALL_MAX = 12;

export const statusPaths = {
  snapshot: (g: string) => `/api/games/${g}/status`,
  write: (g: string) => `/api/games/${g}/status/write`,
  thought: (g: string, id: string) => `/api/games/${g}/thoughts/${id}`,
  inbox: (g: string) => `/api/games/${g}/status/inbox${qs({ state: 'pending' })}`,
  ack: (g: string) => `/api/games/${g}/status/inbox/ack`,
  register: () => '/api/games',
  where: (g: string) => `/api/games/${g}/where`,
  records: (g: string, q: Record<string, string | undefined>) => `/api/games/${g}/records${qs(q)}`,
} as const;

/** The most entries any one list in a bounded read carries; the rest are counted, never silently dropped. */
export const LIST_CAP = 40;

// ── argument helpers ────────────────────────────────────────────────────────────────────────────────────────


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
    // Stored data that can not be read: what it is, and the write that repairs it.
    ...(arr(s.unreadable).length ? { unreadable: capped(arr(s.unreadable)) } : {}),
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
    production: productionSummary(s.production),
    work: arr(s.work).filter(isObj).filter((w) => w.state === 'running' || w.state === 'paused')
      .map((w) => ({ id: w.id, title: w.title, by: w.by, state: w.state, updatedAt: w.updatedAt })),
    thoughts: thoughtsSummary(s.thoughts),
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
 * `snap` is optional: with it, decisions are named by label and problems by title. A note the owner typed beside the
 * click (`payload.note`) is part of what they said.
 */
export function phraseInboxItem(item: Rec, snap?: unknown): Rec {
  const out = phraseClick(item, snap);
  const note = isObj(item.payload) ? str(item.payload.note) : undefined;
  return note ? { ...out, ownerNote: note, said: `${String(out.said)} The owner's note: "${note}"` } : out;
}

function phraseClick(item: Rec, snap?: unknown): Rec {
  const s = isObj(snap) ? snap : {};
  const dims = isObj(s.dimensions) ? s.dimensions : {};
  const id = String(item.id ?? '');
  const ack = ackHint(str(item.gameId) ?? str(s.gameId), id);
  const p = isObj(item.payload) ? item.payload : {};
  const dimension = str(item.dimension);
  const problemId = str(item.problemId);
  const base = { id, kind: item.kind, createdAt: item.createdAt, expiresAt: item.expiresAt };

  if (p.unreadable === true) {
    return {
      ...base, target: { ...(dimension ? { dimension } : {}), ...(problemId ? { problemId } : {}) },
      said: `The owner made a click${dimension ? ` on ${dimension}` : problemId ? ` on problem ${problemId}` : ''}, but its stored details could not be read.`,
      todo: `Do not guess what it said: call poof_inbox_ack { id: "${id}", state: "failed", note: "the click could not be read; please answer again" } with the same gameId.`,
    };
  }

  if (item.kind === 'thought') return phraseThought(base, p, str(item.gameId) ?? str(s.gameId), id);

  if (item.kind === 'recheck' || item.kind === 'reviewed') {
    const catalog = str(p.catalog);
    const check = catalog ? `the judge review of catalog "${catalog}"` : `the check "${String(p.check ?? p.gate ?? '')}"${dimension ? ` (${dimension})` : ''}`;
    const target = { gate: p.gate, ...(dimension ? { dimension } : {}), ...(catalog ? { catalog } : {}) };
    if (item.kind === 'reviewed') {
      return {
        ...base, target,
        said: `The owner read ${check}, which failed, and leaves the result on record.`,
        todo: `Do not raise this result again; a new failing result is a new matter. ${ack}`,
      };
    }
    return {
      ...base, target,
      said: `The owner asked for a fresh result of ${check}, which failed.`,
      todo: (catalog
        ? 'Fix what the findings name if you can, then judge the failed steps again so new verdicts are stored; '
        : `Run that check again and record what it says now with poof_status_write { op: "addEvidence", dimension: "${dimension ?? ''}", name, passed, runRef }, also when it still fails; `) + ack,
    };
  }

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
    if (item.kind === 'answer' && p.value) {
      return {
        ...base, target,
        said: `The owner answered ${name}: "${String(p.value)}".`,
        todo: `Treat that as the owner's answer; do not re-ask it. When the problem is resolved, close it with poof_status_write { op: "fixProblem", id: "${problemId}", note }. ${ALIGN}; ${ack}`,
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

  const pick = item.kind === 'answer' ? phrasePick(p.pick, str(item.gameId) ?? str(s.gameId) ?? '') : null;
  if (pick) {
    return { ...base, target, ...pick.fields, said: pick.said, todo: `That is the owner's pick and it is written as the answer; do not re-ask it. Open its files before you build from it. ${ALIGN}; ${ack}` };
  }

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

/** A move on a thought the owner gave this session. `applied` is Poof's own sentence about it. */
function phraseThought(base: Rec, p: Rec, gameId: string | undefined, id: string): Rec {
  const thought = str(p.thoughtId) ?? '';
  const g = gameId ? `gameId: "${gameId}", ` : '';
  const read = `call poof_status_get { ${g}thought: "${thought}" }`;
  const ack = `Then poof_inbox_ack { ${g}id: "${id}", state: "applied", note } (this only says you read it); use state "failed" with the reason if you cannot work it, and the thought stops and asks the owner.`;
  const todo = p.event === 'cancelled'
    ? `Stop working on thought ${thought}: change nothing more for it. ${ack}`
    : p.event === 'finish'
      ? `The owner approved every part: ${read}, run the checks it lists, commit, and report with poof_status_write { op: "finishThought", thoughtId: "${thought}", commit, checks }. ${ack}`
      : `This is work for you, in the game's own folder: ${read} for the full brief (the owner's words, the current part, how to hand it in) and do what it says. ${ack}`;
  return { ...base, target: { thought }, event: p.event, said: `Thought ${thought}: ${String(p.applied ?? '')}.`, todo };
}

// ── the guide ────────────────────────────────────────────────────────────────────────────────────────────────

export const STATUS_GUIDE = `# Poof project status: onboarding and upkeep

You keep a game's project status in Poof: its decisions, problems, evidence and assets. The owner sees it on the Floor Plan and clicks there; every click waits for you in an inbox. Work in this order.

## (a0) A game that does not exist yet
With only an idea, the chat is your source. Before (a):
1. Agree the idea, genre and platforms with the user; genre playbooks are in Poof's \`docs/knowledge/genres/\`, mechanic cards in \`docs/knowledge/mechanics/\`.
2. Choose \`engine.kind\`: \`web\` (Poof's own browser engine, phones and browsers, marketplace-ready), \`godot\`, \`unity\`, \`ue5\`, \`story\`, or \`other\` with its \`name\`.
3. Only on Poof's own engine choose \`framework\`: \`web-action\` (action, cRPG, jRPG, tactics) or \`decision-story\`.
4. Create an empty folder outside the Poof repo, \`git init\`, and propose \`pof.game.json\` as in (a). The repo holds the game and everything it uses; what only helps to make it lives in Poof (f).
5. Register, \`setMeta\`, write the user's chat answers as \`confirm\` with \`source: "chat"\` and your drafts as \`propose\`.
6. Send decisions worth comparing (art, animation, combat feel) to the Decision Studio (h). On \`web\`, the first playable runs with \`npm run play -- <game folder>\` from Poof (it needs a \`game.poof.json\`).

## (a) Register the game
1. Make sure the game's root folder has a \`pof.game.json\` (format \`pof.game/1\`): \`{ "format": "pof.game/1", "id": "<slug>", "title": "...", "engine": { "kind": "ue5|unity|godot|web|story|other", "name"?: "<for other>", "version"?: "..." }, "framework"?: "<slug>", "designDir"?: "<relative path>", "evidenceDir"?: "<relative path>" }\`. If it is missing, propose its full contents to the user and write it only after they agree.
2. Register the folder with \`poof_game_register { root: "<absolute path>" }\`.
3. \`poof_status_get { gameId }\` answers "no project status yet" until your first write. \`poof_status_write { op: "setMeta", pitch?, genre?, engine?, phase?, launchAt?, launchLabel?, milestones? }\` onboards it.

The status has eight areas: vision, play, story, systems, look, tech, ship, rights. Old ids still work and mean their new one (\`knowhow.tests\` is \`tech.tests\`, \`knowhow.playtest\` is \`play.playtest\`, \`knowhow.certification\` is \`ship.certification\`, every \`production.*\` is \`ship.*\`). \`knowhow.framework\` and \`knowhow.rules\` are gone: they are your settings, not decisions.

## (b) Read before you write
Read the game's files first. Prefer generated sources (status files, evidence JSON, version pins, CI) over narrative docs, which go stale. When two sources disagree, trust the newer generated one and record the disagreement as a problem (d).

## (c) Draft decisions from files
\`poof_status_get { gameId }\` lists each open, asked or proposed decision by id. For each one a file answers, write \`{ op: "writeDecision", dimension, action: "propose", proposal, reason?, source }\`. \`source\` is the repo-relative path plus a line or key (\`docs/pitch.md:12\`). Keep proposals short, in the game's own words.
Never confirm, change or lock a decision on the owner's behalf. Those are the owner's moves; "decide for me" in the inbox is the one exception.

## (d) Flag problems
Stale or contradictory facts become problems: \`{ op: "openProblem", kind, dimension, severity: "blocked"|"attention", title, detail?, cause, action }\`. \`kind\` is a short slug (\`buildfail\`, \`stale-doc\`, ...).
Every problem gets \`action: { who, what, needsHuman, choices }\`. Set \`needsHuman: true\` only when a person must act. When the owner must choose, give 2-3 \`choices: [{ label, then }]\`, where \`then\` says in a few words what happens next. Otherwise use \`choices: []\`. Use \`severity: "blocked"\` only when the decision cannot move until the problem is solved. Close it with \`{ op: "fixProblem", id, note }\` when solved.

## (e) Import evidence
Attach machine-written results (test reports, build logs, evidence JSON) to their decision.
- Settled decision: \`{ op: "writeDecision", dimension, action: "evidence", evidence: { name, passed, runRef?, checked? } }\`.
- Otherwise: \`{ op: "addEvidence", dimension, name, passed, runRef?, checked? }\`.
\`checked\` is when the check ran; older than what it covers: open a problem.
Rerun a check under the same \`name\` (no date or run number in it): while any check's newest result fails, the decision is not proven. \`runRef\` names the report or log: without a file Poof can read, a pass is only reported. Changed file? Rerun.

## (f) Import assets
A file has one of two homes; \`pof_game_where\` names both folders.
- **The game's own folder**: every asset the game uses. You put it there; Poof only reads it.
- **Poof's folder** \`~/.pof/games/<gameId>/\`: what only helps to make the game (concepts, references, captures, derived clips). It never ships, and the game never reads it.
A concept that becomes an asset is saved in the game's folder. Paths are relative to their folder.
Pages play videos (mp4, webm) and turn 3D models (glb, gltf, fbx, obj). For a file only a tool opens (.blend, .uasset, .prefab), keep a preview in Poof's folder at \`previews/<its whole path>.glb\` (or \`.mp4\`, \`.png\`), and renew it when the file changes.
Import both with \`{ op: "importAssets", assets: [{ id, name, category?, stage?, licence?, source?, tool?, model?, path?, media? }] }\`. One record per file, its \`id\` the file's repo-relative path (no \`..\`, at most 256 characters).
A picture, clip, recording or model a record page shows is registered with \`media\`, its facts measured at ingest: \`{ type: image|gif|audio|video|model, basis: real|derived, from, for?: { node, id, stage? }, kind?, frames?, durationMs?, poster?, peaks?, w?, h?, bytes?, timing?, text?, temp?, concept? }\`. \`for\` names the room (\`node\`), its row (\`id\`) and the stage it is evidence of (\`concept\`, \`ingame\`, \`animation\`, \`voice\`); \`peaks\` (0..1) are the waveform of a recording. Derived files (GIF cuts) go in Poof's folder under \`media/\`.

## (g) Mark what does not apply
For a decision that does not fit this game, write \`{ op: "writeDecision", dimension, action: "na", reason }\`.

## (h) Ask in chat, one question at a time
After drafting, ask in chat about decisions no file answers, one question per message, starting with the dominant item \`poof_status_get\` names. Mark the one you are asking with \`action: "ask"\`. When they answer, write \`action: "confirm"\` with \`value\` and \`source: "chat"\`. Never ask what a file already answers; propose it instead.
If the user answers in batches, ask several related questions at once and write every answer they give. A decision worth comparing goes to the Decision Studio instead: the \`decide\` tools (\`pof_decide_open\`, \`pof_decide_add_round\`; \`council\` tools make variants) and the Hall, \`/?g=<gameId>&at=hall\` (one decision: \`&at=hall/decision:<gameId>:<dimension>\`). The owner's pick comes back as an answer in the inbox (i).

## (i) Every turn: the inbox first
Start every turn with \`poof_inbox { gameId }\`: clicks and Hall items. For each:
1. Do what its \`todo\` says: bring the decisions that depend on it, the problems about it and the game's files into line.
2. Settle it with \`poof_inbox_ack { gameId, id, state: "applied", note }\`, where the note says in one line what you changed.
3. If you cannot apply it, use \`state: "failed"\` and give the reason.
An unacked click expires after 7 days. A 409 on ack means it was settled or replaced: read again.

## (j) Tell the user what they will see
After a pass, say briefly what the Floor Plan now shows: readiness, area states, the top problem and its choices, what waits for them, the next question.

## Rooms
The Floor Plan draws one room for each thing that has a source, so fill the source. No page draws a view (\`setView\`): write none.
- Each collection of records is a room, and the imported files make Asset files. Each \`inventory\` group is a room too (weapons in Equipment, environments in Story, the rest in Assets). \`acts\` make Story acts, \`characters\` Characters, \`achievements\` Achievements, indicators (\`recordMetric\`) Tech, lore (\`setLore\`) Codex.
- Poof reads quests, enemies and abilities from the game's files when it knows them: do not write those again.
- A subject decided but not counted has a room too (economy, combat, controls, AI, saving). Vision shows how each group of decisions stands; the Hall shows work runs and what waits for the owner.
Never restate what Poof derives: decisions by state, problems, evidence freshness, recent changes. **Ask, never invent**: every number comes from a file, a count or a check.

## The game's records
What the game is made of (items, enemies, levels, tracks: whatever it has) goes into collections you name in its own words. Poof draws a room for each collection and a page for each record.
\`{ op: "setRecords", collection: "<slug>", label, one?, group?, about?, parts?: ["Concept", "Model", "Prefab"], records: [{ id, name, category?, tags?, summary?, image?, files?, links?, data?, parts?, source? }] }\`
- \`parts\` are the steps every record goes through, in order. A record reports each: \`{ "Model": { state: done|partial|todo|na, note?, proof?, data? } }\`. \`proof\` names the file showing it. A part you do not know stays out: it reads unknown, not missing. No parts: give the record a \`state\`.
- \`data\` is free: the values the game itself uses, under its own names. Short values become columns and filters. \`links: [{ collection, id, why? }]\` join records.
- \`files\` and \`image\` are paths (f). The answer's \`notFound\` names those in neither folder: fix them.
- A field left out stays, \`null\` clears it. At most 500 records a call. \`group\`: equipment, story, assets, gameplay or core.
- Read first with \`poof_records_get\`; update when the game changes. \`{ op: "removeRecords", collection, ids | all: true, reason }\` takes out what the game dropped.

## Production
\`{ op: "setProduction", acts?, characters?, inventory?, metrics?, economy?, achievements? }\`: each part given replaces that part whole, parts left out keep what is stored; Poof counts everything. \`state\` everywhere: done (in the game), partial (TEMP or incomplete), todo, na.
- \`acts\`: the story spine in play order, \`[{ id: "prologue", label, minutes?, summary?, beats: [{ label, state, note? }] }]\`: every quest or story beat of the act. Bosses are characters; static canon stays in the docs.
- \`characters\`: every designed character, \`{ id, name, role?, image?: { path }, acts: [actId], facets: { visual?, animation?, sound? } }\`; a facet is \`{ items: [{ label, state, note? }] }\` (card art, facings; rig, idle, walk, attacks, death; voice, lines, barks). Complete = every item done or na.
- \`inventory\`: things you only count (what has data or files is a record), \`{ id, room: "art"|"sound", kind, label, items: [{ name, state, act?, note?, image?: { path } }] }\`. Art kinds: ${ART_KINDS.join(', ')}; sound kinds: ${SOUND_KINDS.join(', ')}. The Art room is a gallery: give every art item an \`image\` (a sprite, a concept, or an in-game capture).
- \`economy\` (after reading the economy decisions or files): \`[{ id, name, kind: currency|source|sink|converter|flow, state, quote, source, value?, ... }]\`; \`quote\` is the sentence it is read from, \`value\` only when a source states one.
- \`achievements\` (when the game has an achievements file or a decision plans them): \`{ source, basis, planned?, items: [{ id, name, proof?, stages: { icon, conditions, implemented } }] }\`; wired is partial until \`proof\`, a file, shows it unlocks.
When work lands, rewrite the part that changed.

## Tech indicators
Each time you measure, \`{ op: "recordMetric", id, label, kind, value, unit?, target?, better?: "higher"|"lower", device?, note, at? }\` (kind: ${METRIC_KINDS.join(', ')}). Record the engine and toolchain versions (stack), frame rate and frame time or test response times (perf, one indicator per \`device\` when you measure several), the exported build size (size) and test pass counts (quality). Poof keeps the history and derives met or missed; \`note\` names the run, commit or file.

## Daily run
Plan: \`{ op: "logWork", title, state: "planned", room? }\`. Start: \`{ op: "logWork", title, state: "running", room?, note? }\` (or move a planned id to running); it returns the \`id\`. Update with \`{ op: "logWork", id, state, note }\` (a heartbeat; a run silent for 2 hours is drawn as quiet); finish with \`done\` or \`failed\` and a note on what landed. One run per lane or task.

Only when the game's own files give dates (the Vision room shows them), set \`{ op: "setMeta", launchAt, launchLabel: "Steam Next Fest", milestones: [{ label, date: "YYYY-MM-DD", done? }] }\` (1 to 8 milestones).

## Thoughts
Work the owner asks for, in recipe parts, done by YOU in the game's folder; it arrives as a \`thought\` inbox item.
0. \`poof_status_get { gameId, thought }\` is its brief; reread after each item. Ack once read; \`failed\` only if you cannot work it.
1. Current part only; subagents for independent items. A \`pick: n\` item carries n \`variants\`.
2. Heartbeat: \`{ op: "thoughtProgress", thoughtId, note }\`.
3. Part 0 "Fit the recipe": \`{ op: "setRecipe", thoughtId, recipe }\`, then submit it as the \`recipe\` text item.
4. \`{ op: "submitPart", thoughtId, partIndex, items, title? }\`, one item per produced id. A \`review\` part waits; after \`auto\` follow the answer's \`brief\`.
5. After the last approval: run the recipe's checks, commit (no push), \`{ op: "finishThought", thoughtId, commit, checks: [{ command, passed, output? }] }\`.

## Floor Plan structure, lore and maps
Poof derives each game's areas (rooms) from its data. Override them with \`{ op: "setStructure", groups: [{ id, label, order }], areas: [{ id, group, label, state, symbol?, lot?, size?, source?, note? }], reason }\` after onboarding, or when the game gains or drops an area: one write carries the whole structure. \`state\` is the area's honesty: ${FLOOR_AREA_STATES.join(', ')}; an unmeasured area gets no number. Leave \`lot\` out and a new area takes the nearest free lot; nothing else moves unless you move it. \`reason\` says why, in a sentence. \`{ op: "setStructure", clear: true, reason }\` returns to the derived default.
After reading the game's story documents with the lore recipe, write the result whole: \`{ op: "setLore", lore: <pof.lore/1 document> }\` (characters, places, timeline, factions, threads, gaps, counts; \`unknown\` is never \`missing\`, every written facet cites its source).
After capturing top-down maps of zones and arenas, copy the images into the game folder or \`~/.pof/games/<gameId>/\`, then \`{ op: "setSurvey", survey: { items: [{ l1, file, widthM, heightM, pxPerM, boundsM, scene, capturedAt, commit?, name?, note? }] } }\`; each write replaces the list.

## Rules
- Errors from a write come back word for word. Fix the call; do not retry it unchanged. A locked decision refuses every action but \`evidence\` (409).
- Every write lands in the game's history: write only what you can cite.
`;

/** Live thoughts only (not done, failed or cancelled): id, title, state and the current part, never the items. */
function thoughtsSummary(t: unknown) {
  return arr(t).filter(isObj).filter((x) => !(THOUGHT_ENDED as readonly unknown[]).includes(x.state)).map((x) => {
    const part = arr(x.parts).filter(isObj).find((p) => p.index === x.partIndex);
    return {
      id: x.id, kind: x.kind, title: x.title, state: x.state, ...(x.worker ? { worker: x.worker } : {}),
      part: part ? { index: part.index, id: part.id, title: part.title, state: part.state } : { index: x.partIndex },
      ...(x.reason ? { reason: x.reason } : {}),
    };
  });
}

/** Counts only: acts (with beats), characters (complete when every item of every facet is done or na), inventory groups, indicators. */
function productionSummary(p: unknown) {
  if (!isObj(p)) return { written: false };
  const chars = arr(p.characters).filter(isObj);
  const items = (c: Rec) => Object.values(isObj(c.facets) ? c.facets : {}).filter(isObj).flatMap((f) => arr(f.items).filter(isObj));
  const complete = chars.filter((c) => { const it = items(c); return it.length > 0 && it.every((i) => i.state === 'done' || i.state === 'na'); }).length;
  return {
    written: true, updatedAt: p.updatedAt, acts: arr(p.acts).length, characters: chars.length, charactersComplete: complete,
    beats: arr(p.acts).filter(isObj).reduce((n, a) => n + arr(a.beats).length, 0),
    inventory: arr(p.inventory).filter(isObj).map((g) => ({ id: g.id, room: g.room, kind: g.kind, items: arr(g.items).length })),
    metrics: arr(p.metrics).filter(isObj).map((m) => ({ id: m.id, value: m.value, unit: m.unit, at: m.at })),
  };
}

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
  value: { description: 'writeDecision confirm/change/lock: the answer. recordMetric: the measured number, or a version string.', anyOf: [{ type: 'string' }, { type: 'number' }] },
  proposal: { type: 'string', description: 'writeDecision propose (or ask): the drafted answer.' },
  reason: { type: 'string', description: 'writeDecision: why (required for na and block). setStructure: why the structure overrides (or clears) the derived one (required). removeRecords: why they go (required).' },
  source: { type: 'string', description: 'writeDecision: where the answer came from, a repo-relative path plus line or key, or "chat". Kept when omitted.' },
  by: { type: 'string', description: 'Who decided: "Claude Code" (the default), "you" (the owner) or a person\'s name.' },
  evidence: { ...obj({ name: STR, passed: BOOL, runRef: STR, checked: STR }, ['name', 'passed']), description: 'writeDecision evidence: the proof.' },
  id: { type: 'string', description: 'openProblem (optional, default p-<8 hex>) / fixProblem (required): the problem id. logWork: the run id. recordMetric: the indicator id ("fps-low", "build-size").' },
  kind: { type: 'string', description: `openProblem: a lowercase slug (buildfail, desync, fps, stale-doc, ...). recordMetric: ${METRIC_KINDS.join(', ')}.` },
  severity: { type: 'string', enum: ['blocked', 'attention'], description: 'openProblem.' },
  title: { type: 'string', description: 'openProblem: one line. logWork: the run. submitPart: a better title for the thought.' },
  detail: STR,
  cause: { type: 'string', description: 'openProblem: why it is a problem (two files disagree, stale evidence, red CI, ...).' },
  owner: STR,
  note: { type: 'string', description: 'fixProblem: how it was fixed. logWork / thoughtProgress: what is happening now.' },
  name: { type: 'string', description: 'addEvidence: the check\'s name.' },
  passed: { type: 'boolean', description: 'addEvidence: did the check pass.' },
  runRef: { type: 'string', description: 'addEvidence: a run id or report path.' },
  checked: { type: 'string', description: 'addEvidence: when the check ran (ISO instant).' },
  assets: {
    type: 'array',
    description: 'importAssets: one record per file; id = the repo-relative path (1..256 letters, digits, spaces, ".", "_", "-", "/"; no ".."). '
      + '`media`: a media file\'s facts, measured at ingest: { type, basis: real|derived, from, for?: { node, id, stage? }, kind?, cells?, frames?, durationMs?, poster?, peaks? (0..1), w?, h?, bytes?, timing?, text?, temp?, concept?, note?, order? }.',
    items: obj({
      id: STR, name: STR, category: STR, stage: STR, licence: STR, source: STR, tool: STR, model: STR, path: STR,
      home: { type: 'string', enum: ['game', 'poof'], description: 'Leave out: Poof sees which folder the file is in.' },
      // Open on purpose: the optional facts are named in the description above (a list of them here costs every turn),
      // and the app's own strict schema refuses one it does not know.
      media: {
        type: 'object',
        properties: { type: { type: 'string', enum: [...ASSET_MEDIA_TYPES] }, basis: { type: 'string', enum: ['real', 'derived'] }, from: STR, for: obj({ node: STR, id: STR, stage: STR }, ['node', 'id']) },
        required: ['type', 'basis', 'from'],
      },
    }, ['id', 'name']),
  },
  groups: {
    type: 'array', maxItems: 12,
    description: 'setStructure: the plan\'s groups (wings), { id, label, order }.',
    items: obj({ id: STR, label: STR, order: { type: 'integer', minimum: 0, maximum: 99 } }, ['id', 'label', 'order']),
  },
  areas: {
    type: 'array', maxItems: 96,
    description: `setStructure: every area of the plan, { id, group, label, state (${FLOOR_AREA_STATES.join(', ')}), symbol?, lot?: { x, y } (the Hall is 0,0; omit for the nearest free lot), size?: ${FLOOR_AREA_SIZES.join('|')}, source?, note? }.`,
    items: obj({
      id: STR, group: STR, label: STR, state: { type: 'string', enum: [...FLOOR_AREA_STATES] }, symbol: STR,
      lot: obj({ x: { type: 'integer' }, y: { type: 'integer' } }, ['x', 'y']), size: { type: 'string', enum: [...FLOOR_AREA_SIZES] }, source: STR, note: STR,
    }, ['id', 'group', 'label', 'state']),
  },
  lore: { type: 'object', description: 'setLore: the whole pof.lore/1 document (asOf, facetKeys, counts, characters, places, timeline, factions, threads, gaps, sources); sent as the body.' },
  survey: { type: 'object', description: 'setSurvey: the whole pof.survey/1 document, { items: [{ l1, file, widthM, heightM, pxPerM, boundsM: [x0, y0, x1, y1], scene, capturedAt, commit?, name?, note? }] }; sent as the body.' },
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
  target: { description: `setView: an area id (${AREA_IDS.join(', ')}) or a decision id ("story.cast"). recordMetric: the number to meet.`, anyOf: [{ type: 'string' }, { type: 'number' }] },
  label: { type: 'string', description: 'recordMetric: the indicator\'s name ("FPS 1% low"). setRecords: the room\'s name ("Weather presets"). Required the first time.' },
  collection: { type: 'string', description: 'setRecords / removeRecords: the collection id, a slug you choose ("items", "weather-presets").' },
  one: { type: 'string', description: 'setRecords: what one record is called ("Weather preset").' },
  group: { type: 'string', description: 'setRecords: the plan\'s group for the room: equipment, story, assets, gameplay, core, or a group of the stored structure.' },
  about: { type: 'string', description: 'setRecords: what the collection holds, in a sentence.' },
  parts: { type: 'array', maxItems: 24, description: 'setRecords: the steps each record goes through, in order: names, or { label, about? }.', items: { anyOf: [{ type: 'string' }, obj({ label: STR, about: STR }, ['label'])] } },
  records: {
    type: 'array', maxItems: 500,
    description: 'setRecords: { id, name (new ones), category?, tags?, summary?, state? (only without parts), image? (a path, or { asset }), files? ([path | { path, what? }]), links? ([{ collection, id, why? }]), '
      + 'data? (free: the game\'s own values), parts? ({ "<part>": { state: done|partial|todo|na, note?, proof?, data? } }), source? }. A field left out stays, null clears it.',
    items: { type: 'object', properties: { id: STR, name: STR, summary: STR, data: { type: 'object' }, parts: { type: 'object' } }, required: ['id'] },
  },
  ids: { type: 'array', items: STR, maxItems: 500, description: 'removeRecords: the records to take out.' },
  all: { type: 'boolean', description: 'removeRecords: true takes out the whole collection (instead of ids).' },
  unit: { type: 'string', description: 'recordMetric: "fps", "ms", "MB", "%"...' },
  better: { type: 'string', enum: ['higher', 'lower'], description: 'recordMetric: which way is better (with target).' },
  device: { type: 'string', description: 'recordMetric: where it was measured ("Windows desktop", "Steam Deck").' },
  at: { type: 'string', description: 'recordMetric: when it was measured (ISO instant); defaults to now.' },
  room: {
    description: `setView: the room at rest (an area target only), 1..${VIEW_ROOM_MAX} blocks. logWork: the room the work is for (${PLAN_ROOM_IDS.join(', ')}).`,
    anyOf: [VIEW_BLOCKS(VIEW_ROOM_MAX), { type: 'string', enum: [...PLAN_ROOM_IDS] }],
  },
  hall: { ...VIEW_BLOCKS(VIEW_HALL_MAX), description: `setView: the hall when the room or decision is open, 1..${VIEW_HALL_MAX} blocks.` },
  clear: { type: 'boolean', description: 'setView: true deletes the target\'s view (give it alone). setStructure: true (with reason) returns to the derived structure.' },
  acts: {
    type: 'array', maxItems: 12, description: 'setProduction: the acts in play order (replaces the stored acts).',
    items: { type: 'object', properties: { id: { type: 'string', description: 'lowercase id: "prologue", "act1"' }, label: STR, minutes: { type: 'number' }, summary: STR, beats: { type: 'array', items: { type: 'object' } } }, required: ['id', 'label'] },
  },
  characters: {
    type: 'array', maxItems: 80,
    description: 'setProduction: every character (replaces the stored list): { id, name, role?, image?: { path } | { asset }, acts: [actId], facets: { visual?, animation?, sound? } }, each facet { items: [{ label, state: done|partial|todo|na, note? }] }.',
    items: { type: 'object', properties: { id: STR, name: STR, role: STR, acts: { type: 'array', items: STR }, facets: { type: 'object' }, image: { type: 'object' } }, required: ['id', 'name', 'acts', 'facets'] },
  },
  inventory: {
    type: 'array', maxItems: 24,
    description: 'setProduction: what else is made, grouped (replaces the stored groups): { id, room: "art"|"sound", kind, label, items: [{ name, state: done|partial|todo|na, act?, note?, image? }] }.',
    items: { type: 'object', properties: { id: STR, room: { type: 'string', enum: ['art', 'sound'] }, kind: { type: 'string', enum: [...new Set([...ART_KINDS, ...SOUND_KINDS])] }, label: STR, items: { type: 'array', items: { type: 'object' } } }, required: ['id', 'room', 'label', 'items'] },
  },
  metrics: {
    type: 'array', maxItems: 40,
    description: 'setProduction: every tech indicator at once (replaces them; prefer recordMetric per measure).',
    items: { type: 'object' },
  },
  economy: {
    type: 'array', maxItems: 60,
    description: 'setProduction: the economy\'s items beside its decision cards (replaces the stored list), written when you read the economy decisions or files: '
      + '{ id, name, kind: currency|source|sink|converter|flow, state: done|partial|proposed|todo|na, mode?, into?, from? (a currency id of this list), decision?, value? (only when a source states one), valueNote?, valueSource?, stateNote?, rungs?, quote (the sentence it is read from), source (where that sentence lives) }.',
    items: { type: 'object', properties: { id: STR, name: STR, kind: { type: 'string', enum: ['currency', 'source', 'sink', 'converter', 'flow'] }, state: { type: 'string', enum: ['done', 'partial', 'proposed', 'todo', 'na'] }, quote: STR, source: STR }, required: ['id', 'name', 'kind', 'state', 'quote', 'source'] },
  },
  achievements: {
    type: 'object',
    description: 'setProduction: the game\'s achievements (replaces the stored part), written when the game has an achievements file or a decision plans them: '
      + '{ source, basis: { icon, conditions, implemented, difficulty? } (one sentence per stage: how it was judged), planned?: { value, decision?, quote?, source }, '
      + 'items: [{ id, name, description?, block?, hidden?, missable?, trigger?, stat?: { id, goal }, iconBrief?, image?, proof?, stages: { icon, conditions, implemented, difficulty? } (done|partial|todo|na) }] }. '
      + 'proof: the file (in the game\'s folder or Poof\'s) that shows it unlocks; implemented done without a readable one reads as reported, not proven.',
    properties: { source: STR, basis: { type: 'object' }, planned: { type: 'object' }, items: { type: 'array', maxItems: 200, items: { type: 'object' } } },
    required: ['source', 'basis', 'items'],
  },
  state: { type: 'string', enum: [...WORK_STATES], description: 'logWork: the run\'s state.' },
  thoughtId: { type: 'string', description: 'submitPart / thoughtProgress / setRecipe / finishThought: the thought (t-<8 hex>) you work. logWork: links a run to a thought.' },
  commit: { type: 'string', description: 'finishThought: the commit that holds the finished work (git rev-parse HEAD in the game folder); leave out only when the folder is not a git repository.' },
  checks: {
    type: 'array', maxItems: 16,
    description: 'finishThought: every check of the recipe as you ran it, { command (as the brief writes it), passed, output? (its last lines) }.',
    items: obj({ command: STR, passed: BOOL, output: STR }, ['command', 'passed']),
  },
  partIndex: { type: 'integer', minimum: 0, maximum: 8, description: 'submitPart: the thought\'s current part index.' },
  items: {
    type: 'array', minItems: 1, maxItems: 12,
    description: 'submitPart: one item per id the recipe part produces, exactly those ids: { id, label, type: text|image|audio|file|production, text? (markdown), image?: { path } | { asset }, audio?, files?, variants? (a pick item: [{ id, label, text?, image? }], 2-6) }.',
    items: { type: 'object', properties: { id: STR, label: STR, type: { type: 'string', enum: ['text', 'image', 'audio', 'file', 'production'] }, text: STR, variants: { type: 'array', items: { type: 'object' } } }, required: ['id', 'label', 'type'] },
  },
  recipe: {
    type: 'object',
    description: 'setRecipe: the recipe fitted to this game (pof.recipe/1): { format: "pof.recipe/1", kind, title, room, summary?, parts: [{ id, title, gate: review|auto, budgetTurns?, produces: [{ id, label, type, pick?, brief? }] }], apply: { gates: [shell commands] } }; the last part must be gate review.',
    properties: { format: { type: 'string', enum: ['pof.recipe/1'] }, kind: STR, title: STR, room: STR, parts: { type: 'array', items: { type: 'object' } }, apply: { type: 'object' } },
    required: ['format', 'kind', 'title', 'room', 'parts', 'apply'],
  },
};

// ── tools ───────────────────────────────────────────────────────────────────────────────────────────────────

export const STATUS_TOOLS: ToolDef[] = [
  {
    name: 'poof_status_guide',
    annotations: readOnly('Poof status: guide'),
    description:
      'The procedure for onboarding a game into Poof\'s project status and keeping it current: register, read before writing, draft decisions from files with sources, flag problems, import evidence and assets, mark not-needed, ask one question at a time, record what the game is made of, process the inbox every turn, and fill the Floor Plan\'s rooms. Read it once before the first status write of a session.',
    inputSchema: obj({}),
    example: { args: {}, note: 'Read-only; returns the guide text from this server.' },
    handler: async () => STATUS_GUIDE,
  },
  {
    name: 'poof_status_get',
    annotations: readOnly('Poof status: read'),
    description:
      'A bounded summary of a game\'s project status: readiness, the eight areas with counts, the dominant item, the decisions that are asked, proposed or open (by id), the ranked open problems, the pending inbox count, which view targets are set (and which areas still show no room), and the owner\'s live thoughts (id, title, state, current part). '
      + 'Never lists every decision in full; pass `dimension` to read one decision in full (answer, proposal, reason, provenance, its problems and its history). '
      + 'Pass `thought` to read one thought in full instead: the owner\'s words, its parts and the brief to work it by. '
      + 'A game with nothing written yet answers an error "<id> has no project status yet".',
    inputSchema: obj({ gameId: GAME_ID, dimension: DIMENSION, thought: { type: 'string', description: 'A thought id (t-<8 hex>), from the inbox or the summary.' } }, ['gameId']),
    handler: async (args, pof) => {
      const gameId = gameIdArg(args);
      const thought = optStr(args, 'thought');
      if (thought !== undefined) {
        if (!THOUGHT_ID.test(thought)) throw new Error(`"thought" must be a thought id like "t-0123abcd"; got "${thought}"`);
        return pof.get(statusPaths.thought(gameId, thought));
      }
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
      + 'setMeta { pitch?, genre?, engine?, phase?, launchAt?, launchLabel?, milestones? }; setView { target, room?, hall?, clear? }; '
      + 'setProduction { acts?, characters?, inventory?, metrics?, economy?, achievements? } (each part replaces that part); logWork { id?, title?, state, room?, note? } (no id plans or starts a run and returns its id); '
      + 'recordMetric { id, label?, kind?, value, unit?, target?, better?, device?, note?, at? } (one tech indicator as measured); '
      + 'for a thought: submitPart { thoughtId, partIndex, items, title? }, thoughtProgress { thoughtId, note } (a heartbeat), setRecipe { thoughtId, recipe } (part 0 of a fit), finishThought { thoughtId, commit?, checks? } (its end, after the last approval); '
      + 'the Floor Plan: setStructure { groups, areas, reason } or { clear: true, reason } (the area structure), setLore { lore } (the pof.lore/1 document), setSurvey { survey } (the pof.survey/1 map captures); '
      + 'the game\'s own records: setRecords { collection, label?, one?, group?, about?, parts?, records? }, removeRecords { collection, ids | all, reason }. '
      + 'A refusal comes back as an error with the app\'s message word for word: fix the call, do not retry it unchanged. Read poof_status_guide first.',
    inputSchema: obj({ gameId: GAME_ID, op: { type: 'string', enum: [...STATUS_WRITE_OPS], description: 'Which write.' }, ...WRITE_FIELDS }, ['gameId', 'op']),
    handler: async (args, pof) => {
      const gameId = gameIdArg(args);
      const op = oneOf(args, 'op', STATUS_WRITE_OPS);
      const body: Rec = { op };
      const docField = (FLOOR_DOC_FIELDS as Record<string, string>)[op];
      if (docField !== undefined) {
        // A whole document op: the document is the body (its keys would collide with other ops' fields in the schema).
        const doc = args[docField];
        if (!isObj(doc)) throw new Error(`"${docField}" must be the ${op === 'setLore' ? 'pof.lore/1' : 'pof.survey/1'} document (an object)`);
        Object.assign(body, doc);
        if (typeof args.by === 'string') body.by = args.by;
        return pof.post(statusPaths.write(gameId), body);
      }
      for (const [k, v] of Object.entries(args)) {
        if (k === 'gameId' || k === 'op' || v === undefined || v === null) continue;
        body[k] = v;
      }
      return pof.post(statusPaths.write(gameId), body);
    },
  },
  {
    name: 'poof_records_get',
    annotations: readOnly('Poof status: read the game\'s records'),
    description:
      'The game\'s own records as stored. With no collection: every collection with its parts and count. With `collection`: its records by id and name with the state of each part, 200 at a time (`next` is the `from` of the following page). With `collection` and `id`: one record in full. '
      + 'Read before you change records with poof_status_write setRecords.',
    example: { args: { gameId: EXAMPLE_GAME }, note: 'Read-only; a game without records answers an empty list.' },
    inputSchema: obj({ gameId: GAME_ID, collection: { type: 'string', description: 'A collection id from the list.' }, id: { type: 'string', description: 'A record id of that collection.' }, from: { type: 'integer', minimum: 0, description: 'Where the page starts.' } }, ['gameId']),
    handler: async (args, pof) => {
      const gameId = gameIdArg(args), from = args.from;
      return pof.get(statusPaths.records(gameId, { collection: optStr(args, 'collection'), id: optStr(args, 'id'), from: typeof from === 'number' ? String(from) : undefined }));
    },
  },
  {
    name: 'poof_inbox',
    annotations: readOnly('Poof status: inbox'),
    description:
      'Everything the owner did that waits for you, oldest first: clicks on the Floor Plan, thoughts, and from the Hall new-round requests, notes, the production hand-off, a question set aside or taken up again, and saved marks. '
      + 'Each item says what the owner did (`said`), their own words, and what to do next (`todo`), which names the call that settles it (poof_inbox_ack). Reading never acks or settles anything.',
    inputSchema: obj({ gameId: GAME_ID }, ['gameId']),
    example: { args: { gameId: EXAMPLE_GAME }, note: 'Read-only; an empty inbox answers pending: 0.' },
    handler: async (args, pof) => {
      const gameId = gameIdArg(args);
      const inbox = ownerInbox(await pof.get(statusPaths.inbox(gameId)));
      // Names only: a snapshot that cannot be read leaves the clicks phrased by id.
      let snap: unknown;
      if (inbox.clicks.length) { try { snap = await pof.get(statusPaths.snapshot(gameId)); } catch { snap = undefined; } }
      const items = [
        ...inbox.clicks.map((it) => phraseInboxItem({ ...it, gameId }, snap)),
        ...inbox.studio.map((it) => phraseStudioItem(it, gameId)),
      ].sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
      const note = inbox.missing
        ?? (items.length ? 'Do each todo, then settle it with poof_inbox_ack { gameId, id, state, note }. Nothing is settled until you do.' : emptyNote(gameId, inbox.hasStatus));
      return { gameId, pending: items.length, items, note };
    },
  },
  {
    name: 'poof_inbox_ack',
    annotations: writes('Poof status: settle an inbox item', { idempotent: false }),
    description:
      'Settle one item of poof_inbox (a click, a thought message, a Studio request or notice): `applied` when you did what its todo says, `failed` with the reason when you could not. '
      + 'On a `thought` item, `applied` means only "I read it" and never changes the thought; `failed` stops the thought and shows the owner your note. '
      + 'The note is one line the owner can read. A 409 means the item was already settled or replaced by a newer one: read poof_inbox again.',
    inputSchema: obj({
      gameId: GAME_ID,
      id: { type: 'string', description: 'The item id from poof_inbox.' },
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
  {
    name: 'pof_game_where',
    annotations: readOnly('Game: where it stands'),
    description:
      'Where a game stands right now: its two folders (`folders.game` for what the game uses, `folders.poof` for what only helps to make it), the game repo\'s main tip, the newest night with a page, open decisions and unjudged art, each counted by its own reader. '
      + 'A reader that failed is named in `problems` and its figure is OMITTED (absent = unknown, never 0).',
    inputSchema: obj({ game: GAME_ID }, ['game']),
    example: { args: { game: EXAMPLE_GAME }, note: 'Read-only; a reader that cannot reach the game repo names itself in `problems` instead of failing.' },
    handler: async (args, pof) => pof.get(statusPaths.where(gameIdArg(args, 'game'))),
  },
];
