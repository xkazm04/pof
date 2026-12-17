#!/usr/bin/env node
/**
 * poof-inbox-hook: a Claude Code `UserPromptSubmit` hook that adds the owner's pending Floor Plan clicks to the
 * user's next message, so the agent processes them before anything else. Plain Node ESM, no dependencies.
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
 *    The fetch gives up after 1.5 s.
 *  - No pending items: prints nothing. Items: lists them and tells the agent to process and ack them.
 *    Poof unreachable or answering an error: one line of context saying so.
 *  - It never acks anything.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const FETCH_TIMEOUT_MS = 1500;
export const DEFAULT_ORIGIN = 'http://127.0.0.1:3001';
const GAME_ID = /^[a-z0-9][a-z0-9-]{1,62}$/;
const MAX_ITEMS = 20;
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
  const target = item.problemId ? `problem ${item.problemId}` : item.dimension ? `decision ${item.dimension}` : 'the game';
  const p = item.payload && typeof item.payload === 'object' ? item.payload : {};
  const what = p.applied ?? (p.choice ? `Chose: ${p.choice}` : p.value ? `Answered: ${p.value}` : item.kind);
  return `- id ${item.id} · ${item.kind} on ${target} · ${oneLine(what)} · at ${item.createdAt}`;
}

/** The context text for a list of pending items (empty string when there are none). */
export function contextFor(gameId, items, origin = DEFAULT_ORIGIN) {
  if (!items.length) return '';
  const base = `${origin}/api/games/${gameId}/status/inbox`;
  const head =
    `Poof: the owner made ${items.length} click(s) on the Floor Plan for game "${gameId}" that you have not processed yet. `
    + `Before anything else this turn, call poof_inbox { gameId: "${gameId}" } to read what each click asks of you, `
    + 'bring the dependent decisions, problems and files into line, then settle each one with '
    + `poof_inbox_ack { gameId: "${gameId}", id, state: "applied" | "failed", note }. `
    + `Without the poof_* tools, use HTTP: GET ${base}?state=pending, then POST ${base}/ack with JSON { id, state, note }. `
    + 'This hook never acks anything.';
  const lines = [head, 'Pending clicks, oldest first:'];
  let len = head.length;
  const shown = items.slice(0, MAX_ITEMS);
  for (const it of shown) {
    const l = describe(it);
    if (len + l.length > MAX_CHARS) break;
    lines.push(l);
    len += l.length + 1;
  }
  const left = items.length - (lines.length - 2);
  if (left > 0) lines.push(`- …and ${left} more (poof_inbox lists them all).`);
  return lines.join('\n');
}

/**
 * Run the hook once. Returns the additionalContext text, or '' to print nothing. Never throws.
 * `fetchImpl` and `env` are injectable for tests.
 */
export async function runHook(input, env = process.env, fetchImpl = globalThis.fetch) {
  const gameId = resolveGameId(input, env);
  if (!gameId) return '';
  const origin = originOf(env);
  const url = `${origin}/api/games/${gameId}/status/inbox?state=pending`;
  const headers = { accept: 'application/json', ...(env.POF_OPERATOR_TOKEN ? { 'x-operator-token': env.POF_OPERATOR_TOKEN } : {}) };
  let json;
  try {
    const res = await fetchImpl(url, { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
    try {
      json = await res.json();
    } catch {
      return `Poof at ${origin} answered HTTP ${res.status} without JSON, so the owner's Floor Plan clicks for "${gameId}" were not checked this turn; call poof_inbox { gameId: "${gameId}" } when it is back.`;
    }
    if (!json || json.success !== true) {
      return `Poof at ${origin} refused the inbox read for "${gameId}" (HTTP ${res.status}: ${oneLine(json && json.error)}), so the owner's Floor Plan clicks were not checked this turn.`;
    }
  } catch (e) {
    const why = e && e.name === 'TimeoutError' ? `no answer in ${FETCH_TIMEOUT_MS} ms` : oneLine(e && e.cause && e.cause.code ? e.cause.code : e && e.message);
    return `Poof is not reachable at ${origin} (${why}), so the owner's Floor Plan clicks for "${gameId}" were not checked this turn; call poof_inbox { gameId: "${gameId}" } once Poof is running.`;
  }
  const items = Array.isArray(json.data && json.data.items) ? json.data.items.filter((i) => i && typeof i === 'object') : [];
  return contextFor(gameId, items, origin);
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
