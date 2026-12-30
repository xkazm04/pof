#!/usr/bin/env node
/**
 * poof-inbox-hook: a Claude Code `UserPromptSubmit` hook that adds what the owner did in Poof (Floor Plan clicks, Hall
 * requests, notes and feedback) to the user's next message, so the agent processes it before anything else. Plain Node ESM, no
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
 *  - GET `<origin>/api/games/<gameId>/status/inbox?state=pending`, using the same origin as the tool client.
 *    Sends `x-operator-token: $POF_OPERATOR_TOKEN` when set (what `requireOperator` reads).
 *  - That one read holds the clicks and the Hall's requests and notices, each once. It gives up after 1.5 s.
 *  - Nothing pending: prints nothing. Otherwise it lists each item in a line and names the calls that read and settle
 *    them. Poof unreachable or answering an error: one line saying nothing was checked.
 *  - It never acks or settles anything.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const FETCH_TIMEOUT_MS = 1500;
export const DEFAULT_ORIGIN = 'http://127.0.0.1:3001';
const GAME_ID = /^[a-z0-9][a-z0-9-]{1,62}$/;
const MAX_ITEMS = 20;
const MAX_STUDIO = 10;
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

/** The session's origin takes precedence over the shell's origin. Used by the hook and tool client. */
export function originOf(env = process.env) {
  const stated = env.POF_APP_ORIGIN || env.POOF_APP_ORIGIN;
  if (stated) return stated.replace(/\/+$/, '');
  if (env.PORT) return `http://127.0.0.1:${env.PORT}`;
  return DEFAULT_ORIGIN;
}

function oneLine(v, max = 160) {
  const s = String(v ?? '').replace(/\s+/g, ' ').trim();
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

function describe(item) {
  const p = item.payload && typeof item.payload === 'object' ? item.payload : {};
  const target = item.kind === 'thought' ? `thought ${oneLine(p.thoughtId, 20)}`
    : item.kind === 'voice' ? (p.quest ? `takes of quest ${oneLine(p.quest, 40)}` : `the voice of ${oneLine(p.character, 40)}`)
    : item.problemId ? `problem ${item.problemId}` : item.dimension ? `decision ${item.dimension}` : 'the game';
  // Several kept: name every one; the answer's own words would be cut after the first.
  const kept = Array.isArray(p.pick?.kept) && p.pick.kept.length > 1 ? p.pick.kept : null;
  const what = kept
    ? `kept ${kept.length} options: ${kept.slice(0, 16).map((k) => `round ${k.round} ${k.label}`).join(', ')}${kept.length > 16 ? ` and ${kept.length - 16} more` : ''}`
    : p.applied ?? (p.choice ? `Chose: ${p.choice}` : p.value ? `Answered: ${p.value}` : item.kind);
  const note = p.note ? ` · owner's note: ${oneLine(p.note)}` : '';
  return `- id ${item.id} · ${item.kind} on ${target} · ${oneLine(what, kept ? 400 : 160)}${note} · at ${item.createdAt}`;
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

const STUDIO_WHAT = {
  'new-round': 'new round asked',
  note: 'note',
  handoff: 'moved to production',
  'set-aside': 'question set aside',
  'taken-up': 'question taken up again',
  feedback: 'marks or notes saved',
};

/** One Studio item (a request or a notice) in one line. */
function describeStudio(item) {
  const on = item.dimension ? ` on decision ${oneLine(item.dimension, 80)}` : '';
  const words = Array.isArray(item.words) && item.words.length ? ` · ${oneLine(item.words.join(' | '))}` : '';
  const marks = Array.isArray(item.marks) && item.marks.length ? ` · ${item.marks.length} option(s) marked or noted` : '';
  return `- id ${oneLine(item.id, 40)} · ${STUDIO_WHAT[item.kind] ?? oneLine(item.kind, 30)}${on}${words}${marks}`;
}

/** The context text for the pending Studio items (empty string when there are none). */
export function studioFor(gameId, items) {
  if (!items.length) return '';
  const lines = [
    `Poof: ${items.length} item(s) from the owner in the Hall for game "${gameId}" wait for you. `
    + `Call poof_inbox { gameId: "${gameId}" } for each one in full and what it asks of you, then settle it with poof_inbox_ack { gameId: "${gameId}", id, state, note }.`,
    'Waiting in the Hall, oldest first:',
  ];
  for (const it of items.slice(0, MAX_STUDIO)) lines.push(describeStudio(it));
  if (items.length > MAX_STUDIO) lines.push(`- …and ${items.length - MAX_STUDIO} more (poof_inbox lists them all).`);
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

/** One line for a read that failed: nothing was checked, so nothing may be taken as "nothing waits". */
function failureLine(gameId, origin, { kind, why }) {
  const unchecked = "the owner's clicks and Hall requests";
  const call = `poof_inbox { gameId: "${gameId}" }`;
  if (kind === 'refused') return `Poof at ${origin} refused the inbox read for "${gameId}" (${why}), so ${unchecked} were not checked this turn.`;
  if (kind === 'no-json') return `Poof at ${origin} answered ${why} without JSON, so ${unchecked} for "${gameId}" were not checked this turn; call ${call} when it is back.`;
  return `Poof is not reachable at ${origin} (${why}), so ${unchecked} for "${gameId}" were not checked this turn; call ${call} once Poof is running.`;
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
  const headers = { accept: 'application/json', ...(env.POF_OPERATOR_TOKEN ? { 'x-operator-token': env.POF_OPERATOR_TOKEN } : {}) };
  const inbox = await read(`${origin}/api/games/${gameId}/status/inbox?state=pending`, headers, fetchImpl);
  if (inbox.failure) return failureLine(gameId, origin, inbox.failure);
  const data = inbox.data || {};
  const asked = studioFor(gameId, listOf(data.studio));
  const clicked = contextFor(gameId, listOf(data.items), origin, MAX_CHARS - asked.length);
  const older = Array.isArray(data.studio) ? ''
    : `The running Poof is older than this hook: restart or update Poof. New-round requests, notes and saved feedback for "${gameId}" were not checked.`;
  return [clicked, asked, older].filter(Boolean).join('\n\n');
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
