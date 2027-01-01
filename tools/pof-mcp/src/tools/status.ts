import { type ToolDef, reqStr, optStr, gameIdArg, EXAMPLE_GAME, obj, STR, BOOL, readOnly, writes, qs } from './shared.js';
import { emptyNote, ownerInbox, phrasePick, phraseStudioItem } from './waiting.js';
import { SERIES_GUIDE, SERIES_READ_TOOL, SERIES_WRITE_OPS, seriesIdArg } from './series.js';
import { LORE_GUIDE } from './loreGuide.js';
import { STORY_GUIDE } from './storyGuide.js';
import { storyRead } from './storyRead.js';
import { COMBAT_GUIDE } from './combatGuide.js';
import { combatRead } from './combatRead.js';
import { assetGuide } from './assetGuide.js';
import { withFileRooms } from './fileRooms.js';
import { LORE_SECTIONS, loreRead } from './loreRead.js';
import { PRODUCTION_PARTS, productionPart, type ProductionPart } from './productionParts.js';
import { DECISION_STATES, STATUS_PARTS, decisionRows, statusPart, turnRead, type OwnerRead } from './turn.js';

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
 * 2. **Bounded reads.** `poof_status_get` never dumps all 65 decisions with their history (or the views' blocks); its
 *    turn read (`turn.ts`) names every decision by id with a short answer, and says how to read the rest.
 * 3. **The agent acks; nothing acks for it.** An owner's click stays pending until `poof_inbox_ack` settles it.
 */

// ── Mirrors (guarded by status.test.ts) ────────────────────────────────────────────────────────────────

/** Mirrors `STATUS_WRITE_OPS` in the write route. */
const isProductionPart = (part: string): part is ProductionPart => (PRODUCTION_PARTS as readonly string[]).includes(part);

export const STATUS_WRITE_OPS = ['writeDecision', 'openProblem', 'fixProblem', 'addEvidence', 'importAssets', 'setMeta', 'setView', 'setProduction', 'logWork', 'recordMetric', 'submitPart', 'thoughtProgress', 'setRecipe', 'finishThought', 'setStructure', 'setLore', 'changeLore', 'setSurvey', 'setRecords', 'changeRecords', 'removeRecords', 'takeOver', 'settleDrift', 'setRules', 'removeRules', 'departRule', 'recordCombat', 'removeCombat', 'looked', 'report'] as const;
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
export { THOUGHT_ENDED } from './turn.js';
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
  lore: (g: string) => `/api/games/${g}/floor/lore?written=1`,
  story: (g: string) => `/api/games/${g}/floor/story`,
  combat: (g: string) => `/api/games/${g}/floor/combat`,
  floor: (g: string) => `/api/games/${g}/floor`,
  rules: (g: string, q: Record<string, string | undefined>) => `/api/games/${g}/rules${qs(q)}`,
  records: (g: string, q: Record<string, string | undefined>) => `/api/games/${g}/records${qs(q)}`,
} as const;

/** The subjects `poof_status_guide` has a long part about; `assets` is read from a document on each call. */
const TOPICS = ['lore', 'story', 'combat', 'assets', 'new-game', 'production', 'rules', 'net', 'series'] as const;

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

// ── one decision ─────────────────────────────────────────────────────────────────────────────────────────────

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
  if (item.kind === 'voice') return phraseVoice(base, p, ack);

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
    return { ...base, target, ...pick.fields, said: pick.said, todo: `That is what the owner picked and it is written as the answer; do not re-ask it. Open the files before you build from it. ${ALIGN}; ${ack}` };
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
  // The records the owner handed over, passed on as they are: names in them are data, never part of the todo.
  const records = isObj(p.records) ? p.records : undefined;
  const only = records && p.event !== 'cancelled' ? ' The work is the records listed in `records` and no others; the brief says how to report on them.' : '';
  // The owner pointed at one box, rule, check or row: `records.part` says which.
  const part = records && p.event !== 'cancelled' && isObj(records.part) ? ' It is about the one part of that record in `records.part`.' : '';
  return { ...base, target: { thought }, event: p.event, said: `Thought ${thought}: ${String(p.applied ?? '')}.`, todo: `${todo}${only}${part}`, ...(records ? { records } : {}) };
}

/**
 * What the owner did with the game's voices. `payload.store` is the game id the voices are kept under, which the voice
 * routes and `voice.mjs` take; it may differ from the game this inbox belongs to.
 */
function phraseVoice(base: Rec, p: Rec, ack: string): Rec {
  const store = str(p.store) ?? 'gtai';
  const character = str(p.character);
  const quest = str(p.quest);
  const api = `/api/games/${store}/voice`;
  const read = `GET ${api}/casting?character=${character} (or \`voice.mjs casting --character ${character}\`)`;
  const make = `POST ${api}/casting (or \`node games/gtai/voice/voice.mjs round --character ${character} --file <round.json> --yes\` in Poof's folder)`;
  const paid = 'Making voices costs money at the provider: make only what was asked for. The owner\'s click is the yes for this one round.';
  const since = Math.max(0, Number(p.since ?? 0) - 1);
  const cast = isObj(p.cast) ? str(p.cast.name) : undefined;
  let todo = `Read the voice room, GET ${api}, before you do anything.`;
  if (p.event === 'asked') {
    todo = `Read the character first: ${read}. If a round newer than this request is there, make none. Else design one round from the owner's words: ${make}. ${paid}`;
  } else if (p.event === 'taken-back') {
    todo = 'Make no voices for this request.';
  } else if (p.event === 'round-submitted' && !cast) {
    todo = `The next round is yours: read the verdicts and notes with ${read}, then design it with ${make}, naming each voice marked iterate as parentVoiceId. ${paid}`;
  } else if (p.event === 'round-submitted' || p.event === 'cast') {
    todo = `"${cast ?? ''}" is the cast voice now; design no more voices for ${character}. A take proven in another voice is no longer proven (\`voice.mjs status\`).`;
  } else if (p.event === 'takes-judged') {
    todo = `Read the verdicts and the owner's notes: GET ${api}?view=verdicts&since=${since} (or \`voice.mjs verdicts --since ${since}\`). Redo only what was rejected (\`voice.mjs takes\`). Making takes costs money at the provider: say how many you would make, and add \`--yes\` only after the owner agreed.`;
  }
  return {
    ...base,
    target: { voices: store, ...(character ? { character } : {}), ...(quest ? { quest } : {}) },
    event: p.event, said: `${String(p.applied ?? 'The owner did something with the voices')}.`, todo: `${todo} ${ack}`,
  };
}

// ── the guide's parts for some agents only ───────────────────────────────────────────────────────────────────

/** `poof_status_guide { topic: "new-game" }`: from an idea to a registered game. */
export const NEW_GAME_GUIDE = `# A game that does not exist yet

With only an idea, the chat is your source. Before (a):
1. Agree the idea, genre and platforms with the user; the user's Poof checkout has genre playbooks in \`docs/knowledge/genres/\` and mechanic cards in \`docs/knowledge/mechanics/\`.
2. Choose \`engine.kind\`: \`web\` (Poof's own browser engine, phones and browsers, marketplace-ready), \`godot\`, \`unity\`, \`ue5\`, \`story\`, or \`other\` with its \`name\`.
3. Only on Poof's own engine choose \`framework\`: \`web-action\` (action, cRPG, jRPG, tactics) or \`decision-story\`.
4. Create an empty folder outside the Poof repo, \`git init\`, and propose \`pof.game.json\` as in step (a) of the guide. The repo holds the game and everything it uses; what only helps to make it lives in Poof (step (f)).
5. Register, \`setMeta\`, write the user's chat answers as \`confirm\` with \`source: "chat"\` and your drafts as \`propose\`.
6. Send decisions worth comparing (art, animation, combat feel) to the Decision Studio (step (h)). On \`web\`, the first playable runs with \`npm run play -- <game folder>\` from Poof (it needs a \`game.poof.json\`).
`;

/** `poof_status_guide { topic: "production" }`: the shape of each part `setProduction` takes. */
export const PRODUCTION_GUIDE = `# The parts of setProduction

Each part given replaces that part whole. Items take \`proof\` like record parts; \`state\` is done, partial, todo or na.
- \`acts\`: the story spine in play order, \`[{ id: "prologue", label, minutes?, summary?, beats: [{ label, state, note?, proof? }] }]\`: every quest or story beat of the act. Bosses are characters; static canon stays in the docs.
- \`characters\`: every designed character, \`{ id, name, role?, image?: { path }, acts: [actId], facets: { visual?, animation?, sound? } }\`; a facet is \`{ items: [{ label, state, note?, proof? }] }\` (card art, facings; rig, idle, walk, attacks, death; voice, lines, barks). Complete = every item done or na.
- \`inventory\`: things you only count (what has data or files is a record), \`{ id, room: "art"|"sound", kind, label, items: [{ name, state, act?, note?, proof?, image?: { path } }] }\`. Art kinds: ${ART_KINDS.join(', ')}; sound kinds: ${SOUND_KINDS.join(', ')}. The Art room is a gallery: give every art item an \`image\` (a sprite, a concept, or an in-game capture).
- \`economy\` (after reading the economy decisions or files): \`[{ id, name, kind: currency|source|sink|converter|flow, state, quote, source, value?, ... }]\`; \`quote\` is the sentence it is read from, \`value\` only when a source states one.
- \`achievements\` (when the game has an achievements file or a decision plans them): \`{ source, basis, planned?, items: [{ id, name, proof?, stages: { icon, conditions, implemented } }] }\`; wired is partial until \`proof\`, a file, shows it unlocks.
`;

// ── the guide ────────────────────────────────────────────────────────────────────────────────────────────────

export const RULES_GUIDE = `# Design rules

Write a rule when the owner decided something many records must keep to. Never change a rule just to pass a check.
After changing records and before saying the work is done, read poof_rules_get { gameId, state: "broken" }.
Read unknown results too. They tell you which facts Poof still needs.

Use poof_status_write with op "setRules" and a rules array. Each rule has id, title, collection, must,
and optionally why, weight ("must" or "should"), and where (filters with path and one of is, not or has).
Each line below is one example of a must, to put in a rule whose collection is "weapons".

- {"kind":"has","path":"summary"}
- {"kind":"number","path":"data.damage","max":100}
- {"kind":"one-of","path":"tags","values":["fire","ice"]}
- {"kind":"unique","path":"name"}
- {"kind":"links-to","to":"items","min":1}
- {"kind":"linked-from","from":"quests","where":[{"path":"tags","is":["main"]}]}
- {"kind":"total","path":"data.damage","max":300,"by":"category"}
- {"kind":"count","min":3,"by":"category"}
- {"kind":"no-circle"}
- {"kind":"never-says","words":["placeholder"]}
- {"kind":"beside","path":"data.level","is":">=","to":"items","other":"data.level"}

When the owner retires rules, use op "removeRules" with ids and a reason. Open an individual rule with
poof_rules_get { gameId, rule } to see every finding.`;

export const STATUS_GUIDE = `# Poof project status: onboarding and upkeep

You keep a game's project status in Poof: its decisions, problems, evidence and assets. The owner sees it on the Floor Plan and clicks there; every click waits for you in an inbox. Work in this order.

## (a0) A game that does not exist yet
With only an idea and no game folder, read \`poof_status_guide { topic: "new-game" }\` first: engine choice, the empty folder, what to write.

## (a) Register the game
1. Make sure the game's root folder has a \`pof.game.json\` (format \`pof.game/1\`): \`{ "format": "pof.game/1", "id": "<slug>", "title": "...", "engine": { "kind": "ue5|unity|godot|web|story|other", "name"?: "<for other>", "version"?: "..." }, "framework"?: "<slug>", "designDir"?: "<relative path>", "evidenceDir"?: "<relative path>" }\`. If it is missing, propose its full contents to the user and write it only after they agree.
2. Register the folder with \`poof_game_register { root: "<absolute path>" }\`.
3. \`poof_status_get { gameId }\` answers "no project status yet" until your first write. \`poof_status_write { op: "setMeta", pitch?, genre?, engine?, phase?, launchAt?, launchLabel?, milestones? }\` onboards it.

The status has eight areas: vision, play, story, systems, look, tech, ship, rights. Old ids still work (\`knowhow.tests\` is \`tech.tests\`); a retired one is refused with the reason.

## (b) Read before you write
Read the game's files first. Prefer generated sources (status files, evidence JSON, version pins, CI) over narrative docs, which go stale. When two sources disagree, trust the newer generated one and record the disagreement as a problem (d).

## (c) Draft decisions from files
\`poof_status_get { gameId, state: "open" }\` lists the open decisions with their questions. For each one a file answers, write \`{ op: "writeDecision", dimension, action: "propose", proposal, reason?, source }\`. \`source\` is the repo-relative path plus a line or key (\`docs/pitch.md:12\`). Keep proposals short, in the game's own words.
Never confirm, change or lock a decision on the owner's behalf. Those are the owner's moves; "decide for me" in the inbox is the one exception.

## (d) Flag problems
Stale or contradictory facts become problems: \`{ op: "openProblem", kind, dimension, severity: "blocked"|"attention", title, detail?, cause, action }\`. \`kind\` is a short slug (\`buildfail\`, \`stale-doc\`, ...).
Every problem gets \`action: { who, what, needsHuman, choices }\`. Set \`needsHuman: true\` only when a person must act. When the owner must choose, give 2-3 \`choices: [{ label, then }]\`, where \`then\` says in a few words what happens next. Otherwise use \`choices: []\`. Use \`severity: "blocked"\` only when the decision cannot move until the problem is solved. Close it with \`{ op: "fixProblem", id, note }\` when solved.

## (e) Import evidence
Attach machine-written results (test reports, build logs, evidence JSON) to their decision.
- Settled decision: \`{ op: "writeDecision", dimension, action: "evidence", evidence: { name, passed, runRef?, checked? } }\`.
- Otherwise: \`{ op: "addEvidence", dimension, name, passed, runRef?, checked? }\`.
\`checked\` is when the check ran; older than what it covers: open a problem.
Rerun a check under the same \`name\` (no date or run number): while any check's newest result fails, the decision is not proven. \`runRef\` names a check file (\`pof.evidence/1\`, this commit, \`counts\`): without one, a pass is only reported. File or answer changed? Rerun.

## (f) Import assets
To make one, read guide topic \`assets\`. A file has one of two homes; \`pof_game_where\` names both folders.
- **The game's own folder**: every asset the game uses. You put it there; Poof only reads it.
- **Poof's folder** \`~/.pof/games/<gameId>/\`: what only helps to make the game (concepts, references, captures, derived clips). It never ships, and the game never reads it.
A concept that becomes an asset is saved in the game's folder. Paths are relative to their folder.
Pages play videos (mp4, webm) and turn 3D models (glb, gltf, fbx, obj). For a file only a tool opens (.blend, .uasset, .prefab), keep a preview in Poof's folder at \`previews/<its whole path>.glb\` (or \`.mp4\`, \`.png\`), and renew it when the file changes.
Import both with \`{ op: "importAssets", assets: [{ id, name, category?, stage?, licence?, source?, tool?, model?, path?, media? }] }\`. One record per file, its \`id\` the file's repo-relative path (no \`..\`, at most 256 characters).
A picture, clip, recording or model a record page shows is registered with \`media\`, its facts measured at ingest: \`{ type: image|gif|audio|video|model, basis: real|derived, from, for?: { node, id, stage? }, kind?, frames?, durationMs?, poster?, peaks?, w?, h?, bytes?, timing?, text?, temp?, concept? }\`. \`for\` names the room (\`node\`), its row (\`id\`) and the stage it is evidence of (\`concept\`, \`ingame\`, \`animation\`, \`voice\`); \`peaks\` (0..1) are the waveform of a recording. Derived files (GIF cuts) go in Poof's folder under \`media/\`.

## (g) Mark what does not apply
For a decision that does not fit this game, write \`{ op: "writeDecision", dimension, action: "na", reason }\`.

## (h) Ask in chat, one question at a time
After drafting, ask in chat about decisions no file answers, one question per message, in the order of \`next\` in \`poof_status_get\`. Mark the one you are asking with \`action: "ask"\`. When they answer, write \`action: "confirm"\` with \`value\` and \`source: "chat"\`. Never ask what a file already answers; propose it instead.
If the user answers in batches, ask several related questions at once and write every answer they give. A decision worth comparing goes to the Decision Studio instead: the \`decide\` tools (\`pof_decide_open\`, \`pof_decide_add_round\`; \`council\` tools make variants) and the Hall, \`/?g=<gameId>&at=hall\` (one decision: \`&at=hall/decision:<gameId>:<dimension>\`). The owner's pick comes back as an answer in the inbox (i).

## (i) Every turn: read first
Start every turn with \`poof_status_get { gameId }\` and take its \`next\` in order. When it names owner items, read them with \`poof_inbox { gameId }\`, do each \`todo\`, then settle it with \`poof_inbox_ack { gameId, id, state: "applied", note }\` (\`failed\` and the reason if you cannot). An unacked click expires after 7 days. A 409 means it was settled or replaced: read again. \`unreadable\` is stored data Poof lost; \`next\` names the call. \`by: "you"\` is the owner: do not overwrite it unasked.

## (j) Tell the user what they will see
After a pass, say briefly what the Floor Plan now shows and what waits for them.

## Rooms
The Floor Plan draws one room for each thing that has a source, so fill the source. No page draws a view (\`setView\`): write none.
- Each collection of records is a room, and the imported files make Asset files. Each \`inventory\` group is a room too (weapons in Equipment, environments in Story, the rest in Assets). \`acts\` make Story acts, \`characters\` Characters, \`achievements\` Achievements, indicators (\`recordMetric\`) Tech, lore (\`setLore\`) Codex.
- Poof reads the files of few games. \`poof_status_get { part: "rooms" }\` names in \`readFromGame\` what it fills from yours (quests, enemies, abilities); record the rest. Story map: guide topic \`story\`; times to kill the game measured: \`combat\`.
- A subject decided but not counted has a room too. Vision shows decision groups; the Hall, what waits.
Never restate what Poof derives. **Ask, never invent**: every number comes from a file, a count or a check.

## The game's records
What the game is made of goes into collections you name in its own words, each a room with a page per record.
\`{ op: "setRecords", collection: "<slug>", label, one?, group?, about?, parts?: ["Concept", "Model", "Prefab"], records: [{ id, name, category?, tags?, summary?, image?, files?, links?, data?, parts?, source? }] }\`
- \`parts\`: the steps of every record, in order. Report each: \`{ "Model": { state: done|partial|todo|na, note?, proof?, data? } }\`. \`proof\` names the file showing it; \`done\` without one Poof can read, or with one changed since, shows as Reported done (\`notProven\` lists them): look at the file, then report again. Leave out a part you do not know: it reads unknown. No parts: give the record a \`state\`.
- \`data\` is free: the game's own values and names. Short values become columns and filters.
- \`links:[{collection,id,why?}]\`: \`collection\`: yours or a room (characters|acts|quests|achievements|enemies|abilities|\`asset-files\`|group|catalog); \`id\`: id/name-as-id/file name. Dead: \`linksNotFound\`.
- \`files\` and \`image\` are paths (f). The answer's \`notFound\` names those in neither folder: fix them.
- A field left out stays, \`null\` clears it. At most 500 records a call. \`group\`: equipment, story, assets, gameplay or core.
- Search words and referenced ids with \`poof_records_get { text }\` as well as following links. Read whole pages, use \`changeRecords\` to edit the current records, then search again for words or ids that should be gone. \`{ op: "removeRecords", collection, ids | all: true, reason }\` takes out what the game dropped.

## Production
\`{ op: "setProduction", acts?, characters?, inventory?, metrics?, economy?, achievements? }\`: each part given replaces that part whole, parts left out keep what is stored; Poof counts everything. To change one thing: read the part (\`poof_status_get { part }\`), change it, write the whole part back with \`basedOn: { <part>: mark }\`; \`removed\` names what was dropped. Items take \`proof\` like record parts. \`state\` everywhere: done (in the game), partial (TEMP or incomplete), todo, na.
If the owner decided what many records must keep to, read the guide topic rules. Read broken rules after changing records and before saying the work is done.

Before writing a part, read its shape: \`poof_status_guide { topic: "production" }\` (acts, characters, inventory, economy, achievements).
When work lands, rewrite the part that changed.

## Tech indicators
Each time you measure, \`{ op: "recordMetric", id, label, kind, value, unit?, target?, better?: "higher"|"lower", device?, note, at? }\` (kind: ${METRIC_KINDS.join(', ')}). Record the engine and toolchain versions (stack), frame rate and frame time or test response times (perf, one indicator per \`device\` when you measure several), the exported build size (size) and test pass counts (quality). Poof keeps the history and derives met or missed; \`note\` names the run, commit or file.

## Daily run
Plan: \`{ op: "logWork", title, state: "planned", room? }\`. Start: \`{ op: "logWork", title, state: "running", room?, note? }\` (or move a planned id to running); it returns the \`id\`. Update with \`{ op: "logWork", id, state, note }\` (a heartbeat; a run silent for 2 hours is drawn as quiet); finish with \`done\` or \`failed\` and a note on what landed. One run per lane or task.

Only when the game's files give dates (Vision shows them), set \`{ op: "setMeta", launchAt, launchLabel: "Steam Next Fest", milestones: [{ label, date: "YYYY-MM-DD", done? }] }\` (1 to 8 milestones).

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
For the story read \`poof_status_guide { topic: "lore" }\` (states, sources, example), then write it whole: \`{ op: "setLore", lore: <pof.lore/1 document> }\`, later \`changeLore\`. \`unknown\` is never \`missing\`.
Copy top-down captures of zones and arenas into the game folder or \`~/.pof/games/<gameId>/\`, then \`{ op: "setSurvey", survey: { items: [{ l1, file, widthM, heightM, pxPerM, boundsM, scene, capturedAt, commit?, name?, note? }] } }\`; each write replaces the list.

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
  rule: { ...STR, description: 'departRule: the inherited rule read ID (series~<id>).' },
  seriesId: { ...STR, description: 'Series id for setSeries, setCanon, proposeCanon, removeCanon, carry or setSeriesRules.' },
  series: { type: 'object', description: 'setSeries: { title, about?, parts: [{ game, label, place }] }.' },
  entries: { type: 'array', minItems: 1, maxItems: 200, items: { type: 'object' }, description: 'setCanon or proposeCanon: whole canon entries, by id.' },
  stands: { type: 'array', minItems: 1, maxItems: 200, items: { type: 'object' }, description: 'carry: { entry, game, state, node?, why?, says?, outcomes?, gives? } per stand. Set gives in a side story to carry its change or omission forward.' },
  from: { ...obj({ game: GAME_ID, collection: STR, ids: { type: 'array', items: STR, minItems: 1, maxItems: 500 }, all: { type: 'boolean', const: true } }, ['game', 'collection']), description: 'takeOver: give ids or all: true.' },
  as: { type: 'string', enum: ['same', 'older', 'changed'], description: 'takeOver: how the records are being reused.' },
  why: { ...STR, description: 'takeOver: why these records carry over. settleDrift: required to keep the local value.' },
  sourceAt: { ...STR, description: 'settleDrift: sourceAt from poof_series_get { series, drift: true }.' },
  field: { type: 'string', enum: ['name', 'category', 'tags', 'summary', 'data', 'links'], description: 'settleDrift: the field to settle.' },
  dimension: DIMENSION,
  quest: { type: 'string', description: 'addEvidence, in place of dimension: the id of the quest the test ran (guide topic story). A pass whose runRef is a check file that shows it reads as played in the game; without one it is only reported. The newest result speaks.' },
  action: {
    description: `writeDecision: one of ${DECISION_ACTIONS.join(' | ')}. openProblem: the problem's action { who, what, needsHuman, choices[{ label, then }] }. settleDrift: take or keep.`,
    anyOf: [{ type: 'string', enum: [...DECISION_ACTIONS, 'take', 'keep'] }, PROBLEM_ACTION],
  },
  value: { description: 'writeDecision confirm/change/lock: the answer. recordMetric: the measured number, or a version string.', anyOf: [{ type: 'string' }, { type: 'number' }] },
  proposal: { type: 'string', description: 'writeDecision propose (or ask): the drafted answer.' },
  reason: { type: 'string', description: 'writeDecision: why (required for na and block). setStructure: why the structure overrides (or clears) the derived one (required). changeRecords / setRecords: why the records changed. removeRecords / removeRules: why they go (required).' },
  source: { type: 'string', description: 'writeDecision: where the answer came from, a repo-relative path plus line or key, or "chat". Kept when omitted.' },
  by: { type: 'string', description: 'Who decided: "Claude Code" (the default), "you" (the owner) or a person\'s name.' },
  evidence: { ...obj({ name: STR, passed: BOOL, runRef: STR, checked: STR }, ['name', 'passed']), description: 'writeDecision with action evidence: the check, fields as addEvidence\'s.' },
  id: { type: 'string', description: 'openProblem (optional, default p-<8 hex>) / fixProblem (required): the problem id. logWork: the run id. recordMetric: the indicator id ("fps-low", "build-size").' },
  kind: { type: 'string', description: `openProblem: a lowercase slug (buildfail, desync, fps, stale-doc, ...). recordMetric: ${METRIC_KINDS.join(', ')}.` },
  severity: { type: 'string', enum: ['blocked', 'attention'], description: 'openProblem.' },
  title: { type: 'string', description: 'openProblem: one line. logWork: the run. submitPart: a better title for the thought.' },
  detail: STR,
  cause: { type: 'string', description: 'openProblem: why it is a problem (two files disagree, stale evidence, red CI, ...).' },
  owner: STR,
  nodes: { type: 'array', items: STR, minItems: 1, maxItems: 200, description: 'looked: node ids checked and still true.' },
  task: { type: 'string', description: 'report: the task that was worked.' },
  made: { type: 'array', minItems: 1, maxItems: 50, items: obj({ node: STR, files: { type: 'array', items: STR }, says: STR }, ['says']) },
  note: { type: 'string', description: 'fixProblem: how it was fixed. logWork / thoughtProgress: what is happening now.' },
  name: { type: 'string', description: 'addEvidence: the check\'s name.' },
  passed: { type: 'boolean', description: 'addEvidence: did the check pass.' },
  runRef: { type: 'string', description: 'addEvidence: the check file the check wrote, a path in the game\'s folder or Poof\'s. A pass is proven only by pof.evidence/1 that passed, has counts above zero and names the commit the game is at; else it is only reported.' },
  checked: { type: 'string', description: 'addEvidence: when the check ran (ISO instant).' },
  assets: {
    type: 'array',
    description: 'importAssets: one record per file; id = the repo-relative path (1..256 letters, digits, spaces, ".", "_", "-", "/"; no ".."). A field left out stays as stored, "" clears it. '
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
  lore: { type: 'object', description: 'setLore: the whole pof.lore/1 document (asOf, characters, places, timeline, factions, threads, gaps, sources), sent as the body. changeLore: { asOf, characters?, places?, timeline?, factions?, threads?, gaps?, sources?, remove?: { <section>: ids } }. poof_status_guide { topic: "lore" } says how.' },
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
  rules: { type: 'array', minItems: 1, maxItems: 200, items: { type: 'object' }, description: 'setRules or setSeriesRules: design rules, see guide topic rules.' },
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
  ids: { type: 'array', items: STR, maxItems: 500, description: 'removeRecords / removeRules: the ids to take out.' },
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
    type: 'array', maxItems: 12, description: 'setProduction: the acts in play order (replaces the stored acts): { id, label, minutes?, summary?, beats?: [{ label, state: done|partial|todo|na, note?, proof? }] }.',
    items: { type: 'object', properties: { id: { type: 'string', description: 'lowercase id: "prologue", "act1"' }, label: STR, minutes: { type: 'number' }, summary: STR, beats: { type: 'array', items: { type: 'object' } } }, required: ['id', 'label'] },
  },
  characters: {
    type: 'array', maxItems: 80,
    description: 'setProduction: every character (replaces the stored list): { id, name, role?, image?: { path } | { asset }, acts: [actId], facets: { visual?, animation?, sound? } }, each facet { items: [{ label, state: done|partial|todo|na, note?, proof? }] }. proof: the file that shows it is done.',
    items: { type: 'object', properties: { id: STR, name: STR, role: STR, acts: { type: 'array', items: STR }, facets: { type: 'object' }, image: { type: 'object' } }, required: ['id', 'name', 'acts', 'facets'] },
  },
  inventory: {
    type: 'array', maxItems: 24,
    description: 'setProduction: what else is made, grouped (replaces the stored groups): { id, room: "art"|"sound", kind, label, items: [{ name, state: done|partial|todo|na, act?, note?, proof?, image? }] }. proof: the file that shows it is done.',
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
  basedOn: { anyOf: [{ type: 'integer', minimum: 0 }, { type: 'object' }], description: 'setRecords / removeRecords: asOf from poof_records_get. setProduction: { <part>: mark } from poof_status_get { part }. A stale mark causes a 409 and leaves the entire call unapplied. For records this includes same-name edits. Successful record writes return a fresh asOf.' },
  changes: {
    type: 'array', minItems: 1, maxItems: 500,
    description: 'changeRecords: each entry patches the currently stored record atomically.',
    items: obj({
      collection: STR, id: STR,
      basedOn: { type: 'integer', minimum: 0, description: 'Records asOf. Use for list positions taken from a read, or check the containing list with was. If the record changed after this mark, this entry is refused.' },
      text: { type: 'array', items: obj({ in: STR, from: STR, to: STR, all: { type: 'boolean' } }, ['in', 'from', 'to']), description: 'Replace one excerpt in name, category, summary, source or text data.<path>. NFC and whitespace differences are accepted. Use the stored case. Ambiguous text is refused. all: true replaces every literal occurrence.' },
      set: { type: 'object', description: 'Set category, state, summary or data.<path>. Null removes the value. Numeric list indices refer to positions before this entry. For a key containing a dot use data["a.b"].' },
      was: { type: 'object', description: 'Expected values in name, category, summary, source, state or data.<path>. Null expects an absent value.' },
      link: { type: 'array', items: obj({ collection: STR, id: STR, why: STR }, ['collection', 'id']) },
      unlink: { type: 'array', items: obj({ collection: STR, id: STR, why: STR }, ['collection', 'id']) },
      tag: { type: 'array', items: STR },
      untag: { type: 'array', items: STR },
    }, ['collection', 'id']),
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

const NET_GUIDE = 'Before a task call poof_brief_get with gameId, task and any known about node ids. '
  + 'Before changing a node call poof_net_get with of and review what it affects, treating name hints as uncertain. '
  + 'At the end call poof_status_write with op "report", title and made entries { node?, files?, says }; follow up on the returned findings. '
  + 'Use poof_net_get with stale: true to find what may be out of date and op "looked" with nodes when you have checked it still holds.';

const IDS = { type: 'array', items: STR };

export const STATUS_TOOLS: ToolDef[] = [
  SERIES_READ_TOOL,
  {
    name: 'poof_net_get',
    annotations: readOnly('Poof game net'),
    description: 'Read what nodes affect (of), the immediate edges of one node (node), or what may be out of date (stale: true). Name hints include text nested in record data.',
    inputSchema: obj({ gameId: GAME_ID, of: IDS, node: STR, stale: BOOL }, ['gameId']),
    example: { args: { gameId: EXAMPLE_GAME, of: ['record:weapons/lantern'] } },
    handler: async (args, pof) => {
      const base = '/api/games/' + gameIdArg(args) + '/net';
      const node = optStr(args, 'node');
      const of = args.of as string[] | undefined;
      if (Number(!!node) + Number(!!of?.length) + Number(args.stale === true) !== 1) throw new Error('Supply one of of, node or stale: true');
      if (node) return pof.get(base + '/node' + qs({ id: node }));
      if (of?.length) return pof.get(base + '/affects?' + new URLSearchParams(of.map((id) => ['of', id])).toString());
      return pof.get(base + '/stale');
    },
  },
  {
    name: 'poof_study_get',
    annotations: readOnly('Poof study of the design'),
    description: 'Read one study of the whole design: "book" (all of it in reading order), "loose-ends" (named and not there, there twice, leading nowhere), '
      + '"balance" (the numbers of a collection beside each other), "since" (what changed since a day). ask: what a study can be asked for, by name.',
    inputSchema: obj({ gameId: GAME_ID, study: { type: 'string', enum: ['book', 'loose-ends', 'balance', 'since'] }, ask: { type: 'object', additionalProperties: STR } }, ['gameId', 'study']),
    example: { args: { gameId: EXAMPLE_GAME, study: 'loose-ends' } },
    handler: async (args, pof) => pof.get('/api/games/' + gameIdArg(args) + '/study/' + encodeURIComponent(reqStr(args, 'study')) + qs((args.ask ?? {}) as Record<string, string>)),
  },
  {
    name: 'poof_brief_get',
    annotations: readOnly('Poof task brief'),
    description: 'Read the game facts relevant to a task, with a token budget and calls to retrieve omitted entries.',
    inputSchema: obj({ gameId: GAME_ID, task: STR, about: IDS, tokens: { type: 'integer', minimum: 500, maximum: 20000 } }, ['gameId', 'task']),
    example: { args: { gameId: EXAMPLE_GAME, task: 'Revise the lantern' } },
    handler: async (args, pof) => {
      const gameId = gameIdArg(args);
      const query = new URLSearchParams({ task: reqStr(args, 'task') });
      for (const id of (args.about as string[] | undefined) ?? []) query.append('about', id);
      if (args.tokens !== undefined) query.set('tokens', String(args.tokens));
      return pof.get('/api/games/' + gameId + '/brief?' + query.toString());
    },
  },
  {
    name: 'poof_status_guide',
    annotations: readOnly('Poof status: guide'),
    description:
      'The procedure for onboarding a game into Poof\'s project status and keeping it current: register, read before writing, draft decisions from files with sources, flag problems, import evidence and assets, mark not-needed, ask one question at a time, record what the game is made of, hand over measured combat tests (topic "combat"), process the inbox every turn, and fill the Floor Plan\'s rooms. Read it once before the first status write of a session. Before writing quests, read topic "story".',
    inputSchema: obj({ topic: { type: 'string', enum: [...TOPICS], description: 'The long part about one subject: lore = the story world (pof.lore/1); story = how a quest gets on the Story map; combat = how a measured combat test gets into the Combat lab; assets = the scripts that make pictures, meshes and motion, what each needs and which cost money; new-game = a game that is only an idea yet; production = the shape of each part setProduction takes; rules = design agreements checked against records; net = impact, stale facts, task briefs and reports; series = canon, what a part carries, inherited rules and record drift.' } }),
    example: { args: {}, note: 'Read-only; returns the guide text from this server.' },
    handler: async (args) => {
      if (args.topic === undefined) return STATUS_GUIDE;
      const topic = oneOf(args, 'topic', TOPICS);
      return topic === 'assets' ? assetGuide() : { lore: LORE_GUIDE, story: STORY_GUIDE, combat: COMBAT_GUIDE, 'new-game': NEW_GAME_GUIDE, production: PRODUCTION_GUIDE, rules: RULES_GUIDE, net: NET_GUIDE, series: SERIES_GUIDE }[topic];
    },
  },
  {
    name: 'poof_status_get',
    annotations: readOnly('Poof status: read'),
    description:
      'Call it at the start of every turn. With only gameId it answers where the game stands: `next` (what to do, in order, who must act and with which call), what the owner did (`owner`, in full with poof_inbox), '
      + 'every decision by id with its state and a short answer, the claims that do not stand (`unproven`), running and planned work, live thoughts, anything unreadable, and brokenMustRules when a required design rule is broken. '
      + 'Pass `dimension` for one decision in full (answer, proposal, reason, provenance, problems, history); `state` and/or `area` for those decisions with their questions and answers; '
      + '`part` for every open problem, every work run, or what the rooms draw (meta, areas, assets, production counts), or one part of the stored production in full (acts, characters, inventory, metrics, economy, achievements) in the shape setProduction takes, with its `mark`; `part: "lore"` for the stored story world (ids and open holes; with `section` its entries; with `id` one, in changeLore\'s shape); `part: "story"` for the Story map (counts, what is not recorded, the problems; with `id` one quest, what it needs and opens); `part: "combat"` for the measured combat tests (counts, date, what may be old, what was not measured; with `id` one weapon\'s or enemy\'s row); `thought` for one thought: the owner\'s words, its parts and the brief to work it by.',
    inputSchema: obj({
      gameId: GAME_ID, dimension: DIMENSION, thought: { type: 'string', description: 'A thought id (t-<8 hex>).' },
      state: { type: 'string', enum: [...DECISION_STATES], description: 'Only decisions in this state.' },
      area: { type: 'string', enum: [...AREA_IDS], description: 'Only decisions of this area.' },
      part: { type: 'string', enum: [...STATUS_PARTS, ...PRODUCTION_PARTS, 'lore', 'story', 'combat'] },
      section: { type: 'string', enum: [...LORE_SECTIONS], description: 'With part lore: that section\'s entries.' },
      id: { type: 'string', description: 'With a production part or a lore section: only the entry with this id. With part story: one quest. With part combat: one weapon or enemy.' },
      from: { type: 'integer', minimum: 0, description: 'With a production part, a lore section or part story: where the page starts (the answer\'s `next`).' },
    }, ['gameId']),
    handler: async (args, pof) => {
      const gameId = gameIdArg(args);
      const thought = optStr(args, 'thought');
      if (thought !== undefined) {
        if (!THOUGHT_ID.test(thought)) throw new Error(`"thought" must be a thought id like "t-0123abcd"; got "${thought}"`);
        return pof.get(statusPaths.thought(gameId, thought));
      }
      const dimension = optStr(args, 'dimension');
      if (dimension !== undefined && !DIMENSION_ID.test(dimension)) throw new Error(`"dimension" must be a decision id like "vision.pitch"; got "${dimension}"`);
      const state = optStr(args, 'state');
      const area = optStr(args, 'area');
      const part = args.part === undefined ? undefined : oneOf(args, 'part', [...STATUS_PARTS, ...PRODUCTION_PARTS, 'lore', 'story', 'combat'] as const);
      if (part === 'combat') return combatRead(await pof.get(statusPaths.combat(gameId)), gameId, { id: optStr(args, 'id') });
      if (part === 'story') {
        return storyRead(await pof.get(statusPaths.story(gameId)), gameId, { id: optStr(args, 'id'), ...(typeof args.from === 'number' ? { from: args.from } : {}) });
      }
      if (part === 'lore') {
        const section = args.section === undefined ? undefined : oneOf(args, 'section', LORE_SECTIONS);
        return loreRead(await pof.get(statusPaths.lore(gameId)), gameId, { section, id: optStr(args, 'id'), ...(typeof args.from === 'number' ? { from: args.from } : {}) });
      }
      const snap = await pof.get(statusPaths.snapshot(gameId));
      if (dimension) return decisionDetail(snap, dimension);
      if (part && isProductionPart(part)) {
        return productionPart(snap, gameId, part, { id: optStr(args, 'id'), ...(typeof args.from === 'number' ? { from: args.from } : {}) });
      }
      if (part === 'rooms') return withFileRooms(statusPart(snap, part), () => pof.get(statusPaths.floor(gameId)));
      if (part) return statusPart(snap, part);
      if (state || area) return decisionRows(snap, { ...(state ? { state } : {}), ...(area ? { area } : {}) });
      // The turn read says what the owner did; a failed read is a line of `next`, not a failed turn.
      let owner: OwnerRead;
      try {
        const inbox = ownerInbox(await pof.get(statusPaths.inbox(gameId)));
        const items = [
          ...inbox.clicks.map((it) => phraseInboxItem({ ...it, gameId }, snap)),
          ...inbox.studio.map((it) => phraseStudioItem(it, gameId)),
        ] as (OwnerRead['items'][number] & { createdAt?: unknown })[];
        items.sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
        owner = { items, clicks: inbox.clicks, ...(inbox.missing ? { unread: inbox.missing } : {}) };
      } catch (e) {
        owner = { items: [], unread: e instanceof Error ? e.message : String(e) };
      }
      return turnRead(snap, gameId, owner);
    },
  },
  {
    name: 'poof_status_write',
    // Destructive: change / reopen / na overwrite a stored answer.
    annotations: writes('Poof status: write', { destructive: true, idempotent: false }),
    description:
      'Write to a game with gameId or to a series with seriesId. '
      + '`op` and its fields: writeDecision { dimension, action, value?, proposal?, reason?, source?, by?, evidence? } '
      + `(action: ${DECISION_ACTIONS.join(', ')}); openProblem { id?, kind, dimension, severity, title, detail?, cause?, owner?, action? }; `
      + 'fixProblem { id, note? }; addEvidence { dimension or quest, name, passed, runRef?, checked? }; importAssets { assets }; '
      + 'setMeta { pitch?, genre?, engine?, phase?, launchAt?, launchLabel?, milestones? }; setView { target, room?, hall?, clear? } (stored, but no page draws it); '
      + 'setProduction { acts?, characters?, inventory?, metrics?, economy?, achievements?, basedOn? } (each part replaces that part: read it first with poof_status_get { part }); logWork { id?, title?, state, room?, note? } (no id plans or starts a run and returns its id); '
      + 'recordCombat { id, title, file, note? } and removeCombat { id, reason } (a measured combat test, by its result file: guide topic combat); '
      + 'recordMetric { id, label?, kind?, value, unit?, target?, better?, device?, note?, at? } (one tech indicator as measured); '
      + 'for a thought: submitPart { thoughtId, partIndex, items, title? }, thoughtProgress { thoughtId, note } (a heartbeat), setRecipe { thoughtId, recipe } (part 0 of a fit), finishThought { thoughtId, commit?, checks? } (its end, after the last approval); '
      + 'the Floor Plan: setStructure { groups, areas, reason } or { clear: true, reason } (the area structure), setLore { lore } (the pof.lore/1 document), changeLore { lore: { asOf, the entries that change, remove? } } (some entries of the stored lore), setSurvey { survey } (the pof.survey/1 map captures); '
      + 'the game\'s own records: changeRecords { changes, reason? } patches current records, returning changed, unchanged and notMade. setRecords { collection, label?, one?, group?, about?, parts?, records?, basedOn?, reason? } creates or replaces fields. Without basedOn, changedBefore lists recent edits including those by the same writer name. All three return asOf. removeRecords { collection, ids | all, reason, basedOn? } takes records away. '
      + 'Game net: looked { nodes, note?, by? }; report { title, made, task?, by? }. See guide topic net. '
      + 'Design rules: setRules { rules }, removeRules { ids, reason }, departRule { rule, reason }. See guide topic rules. '
      + 'Series: setSeries { seriesId, series }, setCanon { seriesId, entries }, proposeCanon { seriesId, entries }, removeCanon { seriesId, ids, reason }, carry { seriesId, stands }, setSeriesRules { seriesId, rules }. '
      + 'Carry-over records: takeOver { gameId, from: { game, collection, ids | all }, collection?, as?, why? }; settleDrift { gameId, collection, id, field, sourceAt, action: take | keep, why? }. See guide topic series. '
      + 'A refusal comes back as an error with the app\'s message word for word: fix the call, do not retry it unchanged. Read poof_status_guide first.',
    inputSchema: obj({ gameId: GAME_ID, op: { type: 'string', enum: [...STATUS_WRITE_OPS, ...SERIES_WRITE_OPS], description: 'Which write.' }, ...WRITE_FIELDS }, ['op']),
    handler: async (args, pof) => {
      const op = oneOf(args, 'op', [...STATUS_WRITE_OPS, ...SERIES_WRITE_OPS] as const);
      const inSeries = (SERIES_WRITE_OPS as readonly string[]).includes(op);
      const path = inSeries ? '/api/series/' + seriesIdArg(args, 'seriesId') + '/write' : statusPaths.write(gameIdArg(args));
      const body: Rec = { op };
      const docField = (FLOOR_DOC_FIELDS as Record<string, string>)[op];
      if (docField !== undefined) {
        // A whole document op: the document is the body (its keys would collide with other ops' fields in the schema).
        const doc = args[docField];
        if (!isObj(doc)) throw new Error(`"${docField}" must be the ${op === 'setLore' ? 'pof.lore/1' : 'pof.survey/1'} document (an object)`);
        const { owner: _owner, ...fields } = doc;
        if (typeof args.by === 'string') fields.by = args.by;
        return pof.post(path, { ...fields, op });
      }
      for (const [k, v] of Object.entries(args)) {
        if (k === 'gameId' || k === 'seriesId' || k === 'owner' || k === 'op' || v === undefined || v === null) continue;
        body[k] = v;
      }
      return pof.post(path, body);
    },
  },
  {
    name: 'poof_rules_get',
    annotations: readOnly('Poof status: read design rules'),
    description: 'Read design rules and their current findings. Read broken rules after changing records and before declaring work done. Use rule for every finding, or collection and record together for that record.',
    inputSchema: obj({
      gameId: GAME_ID, state: { type: 'string', enum: ['holds', 'broken', 'unknown', 'departed'] },
      rule: STR, collection: STR, record: STR,
    }, ['gameId']),
    example: { args: { gameId: EXAMPLE_GAME, state: 'broken' }, note: 'Read the rules that the current records break.' },
    handler: async (args, pof) => pof.get(statusPaths.rules(gameIdArg(args), {
      state: optStr(args, 'state'), rule: optStr(args, 'rule'),
      collection: optStr(args, 'collection'), record: optStr(args, 'record'),
    })),
  },
  {
    name: 'poof_records_get',
    annotations: readOnly('Poof status: read the game\'s records'),
    description:
      'Use `text` to find words or referenced ids across collections, `whole` for full records, and `ids` to fetch up to 200 known records in full. Pass the opaque `next` back as `from` with the same filters. Every page keeps the first page\'s `asOf`. With `text`, `whole` matches only whole words as well as returning full hits. Use `notText` to exclude matches. Search folds case, Unicode composition and whitespace. Each hit gives up to five places, `moreWhere` if there are more, and `from` on text editable with changeRecords. ' +
      'Without these options, list collections, browse one collection, or read one record by `collection` and `id`. '
      + '`state` is what was reported; `notProven` names the parts reported done that no readable file shows, with the reason. '
      + 'Pages are limited to 200,000 characters. An unknown collection returns 404 with the available names. Part-note hits say how to edit the part. '
      + 'If `wholeUnavailable` appears, use `collection` and `id` for that record. Save `asOf` as `basedOn` when writing or removing whole records.',
    example: { args: { gameId: EXAMPLE_GAME }, note: 'Read-only; a game without records answers an empty list.' },
    inputSchema: obj({ gameId: GAME_ID, collection: { type: 'string', description: 'A collection id from the list.' }, id: { type: 'string', description: 'A record id of that collection.' }, from: { anyOf: [{ type: 'string' }, { type: 'integer', minimum: 0 }], description: 'Pass next from the previous page. A number starts a new read at an offset.' },
      text: STR, notText: STR, whole: { type: 'boolean' }, ids: { type: 'array', maxItems: 200, minItems: 1, items: STR },
    }, ['gameId']),
    handler: async (args, pof) => {
      const gameId = gameIdArg(args), from = args.from;
      return pof.get(statusPaths.records(gameId, {
        collection: optStr(args, 'collection'), id: optStr(args, 'id'), from: typeof from === 'number' || typeof from === 'string' ? String(from) : undefined,
        text: optStr(args, 'text'), notText: optStr(args, 'notText'), whole: args.whole === true ? '1' : undefined,
        ids: Array.isArray(args.ids) ? args.ids.join(',') : undefined,
      }));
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
      + 'A repeat registration of the same folder changes nothing. A refusal (missing or invalid manifest, built-in or taken id) comes back as an error with its reason. '
      + 'If a game was moved, Poof still has everything under its id: keep the id in pof.game.json and ask the owner to give the new folder on the Poof page. Only the owner can change it.',
    inputSchema: obj({ root: { type: 'string', description: 'Absolute path of the game\'s root folder (the one holding pof.game.json).' } }, ['root']),
    handler: async (args, pof) => pof.post(statusPaths.register(), { root: reqStr(args, 'root') }),
  },
  {
    name: 'pof_game_where',
    annotations: readOnly('Game: where it stands'),
    description:
      'Where a game stands right now: its two folders (`folders.game` for what the game uses, `folders.poof` for what only helps to make it), the game repo\'s main tip, the newest night with a page, open decisions, each counted by its own reader. '
      + 'A reader that failed is named in `problems` and its figure is OMITTED (absent = unknown, never 0).',
    inputSchema: obj({ game: GAME_ID }, ['game']),
    example: { args: { game: EXAMPLE_GAME }, note: 'Read-only; a reader that cannot reach the game repo names itself in `problems` instead of failing.' },
    handler: async (args, pof) => pof.get(statusPaths.where(gameIdArg(args, 'game'))),
  },
];
