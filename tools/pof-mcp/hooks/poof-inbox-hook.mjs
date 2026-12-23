#!/usr/bin/env node
/**
 * poof-inbox-hook: a Claude Code `UserPromptSubmit` hook that adds the owner's pending Floor Plan clicks and Studio
 * requests to the user's next message, so the agent processes them before anything else. Plain Node ESM, no
 * dependencies.
 *
 * Contract (Claude Code hooks reference, https://code.claude.com/docs/en/hooks):
 *  - stdin: JSON with `session_id`, `transcript_path`, `cwd`, `permission_mode`, `hook_event_name`, `prompt`.
 *  - stdout on exit 0: `{"hookSpecificOutput":{"hookEventName":"UserPromptSubmit","additionalContext":"..."}}` adds
 *    the text to Claude's context beside the prompt. Context is capped at 10,000 characters; this hook stays under.
 *  - exit 2 would BLOCK the prompt, so this hook never uses it: it exits 0 on every path.
 *
 * Behaviour:
 *  - gameId: `POOF_GAME_ID`, else the `id` of the nearest `pof.game.json` searching upward from stdin `cwd`
 *    (then `CLAUDE_PROJECT_DIR`, then the process cwd). No game found: prints nothing.
 *  - GET `<origin>/api/games/<gameId>/status/inbox?state=pending`, origin `POOF_APP_ORIGIN`, else `POF_APP_ORIGIN`,
 *    else `http://127.0.0.1:3001`; `x-operator-token: $POF_OPERATOR_TOKEN` when set (what `requireOperator` reads).
 *  - At the same time, GET `<origin>/api/games/<gameId>/studio/requests` (the pending "more" requests). Each read
 *    gives up after 1.5 s, so both together take no longer than that.
 *  - Nothing pending: prints nothing. Clicks: lists them and tells the agent to process and ack them. Requests: names
 *    the count, each direction in one line, and the tools that serve them.
 *    Poof unreachable or answering an error: one line of context saying which read was not made; the other still shows.
 *  - It never acks or settles anything.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const FETCH_TIMEOUT_MS = 1500;
export const DEFAULT_ORIGIN = 'http://127.0.0.1:3001';
const GAME_ID = /^[a-z0-9][a-z0-9-]{1,62}$/;
const MAX_ITEMS = 20;
const MAX_REQUESTS = 10;
const MAX_CHARS = 9000;

/** The nearest `pof.game.json` id at or above `start`, or null. Never throws. */
export function findGameId(start) {
  if (typeof start !== 'string' || !start) return null;
  let dir = path.resolve(start);
  for (;;) {
    try {
      const raw = JSON.parse(fs.readFileSync(path.join(dir, 'pof.game.json'), 'utf8'));
      if (raw && typeof raw.id === 'string' && GAME_ID.test(raw.id)) return raw.id;
    } catch {
      /* absent or unreadable here: keep climbing */
    }
    const up = path.dirname(dir);
    if (up === dir) return null;
    dir = up;
  }
}

export function resolveGameId(input, env) {
  if (env.POOF_GAME_ID && GAME_ID.test(env.POOF_GAME_ID)) return env.POOF_GAME_ID;
  for (const start of [input && input.cwd, env.CLAUDE_PROJECT_DIR, process.cwd()]) {
    const id = findGameId(start);
    if (id) return id;
  }
  return null;
}

export function originOf(env) {
  return (env.POOF_APP_ORIGIN || env.POF_APP_ORIGIN || DEFAULT_ORIGIN).replace(/\/+$/, '');
}

function oneLine(v, max = 160) {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function describe(item) {
  const p = item.payload && typeof item.payload === 'object' ? item.payload : {};
  const target = item.kind === 'thought' ? `thought ${oneLine(p.thoughtId, 20)}`
    : item.problemId ? `problem ${item.problemId}` : item.dimension ? `decision ${item.dimension}` : 'the game';
  const what = p.applied ?? (p.choice ? `Chose: ${p.choice}` : p.value ? `Answered: ${p.value}` : item.kind);
  const note = p.note ? ` · owner's note: ${oneLine(p.note)}` : '';
  return `- id ${item.id} · ${item.kind} on ${target} · ${oneLine(what)}${note} · at ${item.createdAt}`;
}

/** The context text for a list of pending items (empty string when there are none). */
export function contextFor(gameId, items, origin = DEFAULT_ORIGIN, maxChars = MAX_CHARS) {
  if (!items.length) return '';
  const base = `${origin}/api/games/${gameId}/status/inbox`;
  const head =
    `Poof: the owner made ${items.length} click(s) on the Floor Plan for game "${gameId}" that you have not processed yet. `
    + `Before anything else this turn, call poof_inbox { gameId: "${gameId}" } to read what each click asks of you, `
    + 'bring the dependent decisions, problems and files into line, then settle each one with '
    + `poof_inbox_ack { gameId: "${gameId}", id, state: "applied" | "failed", note }. `
    + `Without the poof_* tools, use HTTP: GET ${base}?state=pending, then POST ${base}/ack with JSON { id, state, note }. `
    + 'This hook never acks anything.';
  // A thought is work handed to this session, not an answer to apply: say where its brief is.
  const thoughts = items.some((i) => i.kind === 'thought')
    ? `A "thought" click is work the owner gave you: read it in full with poof_status_get { gameId: "${gameId}", thought: "<thought id>" } `
      + `(HTTP: GET ${origin}/api/games/${gameId}/thoughts/<thought id>) and do what its brief says.`
    : '';
  const lines = [head, ...(thoughts ? [thoughts] : []), 'Pending clicks, oldest first:'];
  const fixed = lines.length;
  let len = lines.join('\n').length;
  const shown = items.slice(0, MAX_ITEMS);
  for (const it of shown) {
    const l = describe(it);
    if (len + l.length > maxChars) break;
    lines.push(l);
    len += l.length + 1;
  }
  const left = items.length - (lines.length - fixed);
  if (left > 0) lines.push(`- …and ${left} more (poof_inbox lists them all).`);
  return lines.join('\n');
}

/** The context text for the pending Studio requests (empty string when there are none). */
export function requestsFor(gameId, requests, origin = DEFAULT_ORIGIN) {
  if (!requests.length) return '';
  const url = `${origin}/api/games/${gameId}/studio/requests`;
  const lines = [
    `Poof: ${requests.length} Studio request(s) from the owner for game "${gameId}" wait for you. `
    + `Call pof_decide_requests { gameId: "${gameId}" } for each one in full, read its question with pof_decide_list { gameId: "${gameId}", explorationId }, `
    + 'answer it (a new round with pof_decide_add_round), then settle it with '
    + `pof_decide_request_done { gameId: "${gameId}", id, state: "done" | "failed", note }. `
    + `Without the pof_decide_* tools, use HTTP: GET ${url}, then POST ${url} with JSON { id, state, note }.`,
    'Waiting requests, oldest first:',
  ];
  for (const r of requests.slice(0, MAX_REQUESTS)) {
    const on = r.explorationId ? ` · question ${oneLine(r.explorationId, 40)}` : '';
    lines.push(`- request ${oneLine(r.id, 40)}${on} · ${oneLine(r.direction)}`);
  }
  if (requests.length > MAX_REQUESTS) lines.push(`- …and ${requests.length - MAX_REQUESTS} more (pof_decide_requests lists them all).`);
  return lines.join('\n');
}

/** One read of Poof: `{ data }`, or `{ failure }` saying why there is none. Never throws. */
async function read(url, headers, fetchImpl) {
  try {
    const res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    let json;
    try {
      json = await res.json();
    } catch {
      return { failure: { kind: 'no-json', why: `HTTP ${res.status}` } };
    }
    if (!json || json.success !== true) return { failure: { kind: 'refused', why: `HTTP ${res.status}: ${oneLine(json && json.error)}` } };
    return { data: json.data };
  } catch (e) {
    const why = e && e.name === 'TimeoutError' ? `no answer in ${FETCH_TIMEOUT_MS} ms` : oneLine(e && e.cause && e.cause.code ? e.cause.code : e && e.message);
    return { failure: { kind: 'unreachable', why } };
  }
}

const WHAT = {
  inbox: { read: 'inbox', unchecked: "the owner's Floor Plan clicks", call: 'poof_inbox' },
  requests: { read: 'Studio requests', unchecked: "the owner's Studio requests", call: 'pof_decide_requests' },
};

/** One line for reads that failed the same way. */
function failureLine(gameId, origin, { kind, why }, whats) {
  const unchecked = whats.map((w) => w.unchecked).join(' and ');
  const calls = whats.map((w) => `${w.call} { gameId: "${gameId}" }`).join(' and ');
  if (kind === 'refused') return `Poof at ${origin} refused the ${whats.map((w) => w.read).join(' and ')} read for "${gameId}" (${why}), so ${unchecked} were not checked this turn.`;
  if (kind === 'no-json') return `Poof at ${origin} answered ${why} without JSON, so ${unchecked} for "${gameId}" were not checked this turn; call ${calls} when it is back.`;
  return `Poof is not reachable at ${origin} (${why}), so ${unchecked} for "${gameId}" were not checked this turn; call ${calls} once Poof is running.`;
}

const listOf = (v) => (Array.isArray(v) ? v.filter((i) => i && typeof i === 'object') : []);

/**
 * Run the hook once. Returns the additionalContext text, or '' to print nothing. Never throws.
 * `fetchImpl` and `env` are injectable for tests.
 */
export async function runHook(input, env = process.env, fetchImpl = globalThis.fetch) {
  const gameId = resolveGameId(input, env);
  if (!gameId) return '';
  const origin = originOf(env);
  const base = `${origin}/api/games/${gameId}`;
  const headers = { accept: 'application/json', ...(env.POF_OPERATOR_TOKEN ? { 'x-operator-token': env.POF_OPERATOR_TOKEN } : {}) };
  const [inbox, studio] = await Promise.all([
    read(`${base}/status/inbox?state=pending`, headers, fetchImpl),
    read(`${base}/studio/requests`, headers, fetchImpl),
  ]);
  const asked = studio.failure ? '' : requestsFor(gameId, listOf(studio.data && studio.data.requests), origin);
  const clicked = inbox.failure ? '' : contextFor(gameId, listOf(inbox.data && inbox.data.items), origin, MAX_CHARS - asked.length);
  const failed = [];
  if (inbox.failure && studio.failure && inbox.failure.kind === studio.failure.kind && inbox.failure.why === studio.failure.why) {
    failed.push(failureLine(gameId, origin, inbox.failure, [WHAT.inbox, WHAT.requests]));
  } else {
    if (inbox.failure) failed.push(failureLine(gameId, origin, inbox.failure, [WHAT.inbox]));
    if (studio.failure) failed.push(failureLine(gameId, origin, studio.failure, [WHAT.requests]));
  }
  return [clicked, asked, ...failed].filter(Boolean).join('\n\n');
}

function readStdin(timeoutMs = 1000) {
  return new Promise((resolve) => {
    if (process.stdin.isTTY) return resolve('');
    let buf = '';
    const done = () => { clearTimeout(timer); resolve(buf); };
    const timer = setTimeout(done, timeoutMs);
    process.stdin.setEncoding('utf8');
    process.stdin.on('data', (c) => { buf += c; });
    process.stdin.on('end', done);
    process.stdin.on('error', done);
  });
}

async function main() {
  try {
    let input = {};
    try { input = JSON.parse((await readStdin()) || '{}'); } catch { input = {}; }
    const context = await runHook(input);
    if (context) {
      process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: context } }));
    }
  } catch {
    /* never block the prompt */
  }
  process.exit(0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
