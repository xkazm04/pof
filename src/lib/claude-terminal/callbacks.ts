/**
 * The structured answer of a Claude run: a `@@CALLBACK:<id>` line, a JSON body and a closing `@@END_CALLBACK` line. This
 * file is the one source of truth for that format, for how a body is merged with its descriptor and for the POST that
 * delivers it. `run-callbacks.ts` settles the callbacks a run declared; `run-settle.ts` reads the first one.
 */

/** Where a marker's body goes: the JSON is validated, merged with `staticFields` and POSTed to `url`. */
export interface TaskCallback {
  /** The id the run repeats on its marker line. */
  id: string;
  /** API endpoint to POST results to */
  url: string;
  /** HTTP method (default POST) */
  method: 'POST' | 'PATCH';
  /** Static fields merged into the payload before submission (e.g. moduleId) */
  staticFields: Record<string, unknown>;
  /** Human-readable description of the expected JSON shape for the prompt */
  schemaHint: string;
}

/**
 * One marker. `<id>` is any non-whitespace run (`cb-…`, `step-…`), so its prefix is unconstrained on purpose; the body is
 * everything up to the closing line, with the whitespace around it trimmed off.
 */
const CALLBACK_MARKER_SRC = String.raw`@@CALLBACK:(\S+)\s*\n([\s\S]*?)\s*@@END_CALLBACK`;

/**
 * The confirmation status of a run's structured callback(s), threaded into the
 * task-completion signal as ADDITIVE truth (it never blocks or delays completion):
 * - `confirmed` — every emitted marker resolved (its API POST succeeded);
 * - `failed`    — at least one marker was emitted but its POST failed / was rejected;
 * - `missing`   — no marker was emitted at all (Claude never reported its result).
 */
export type CallbackStatus = 'confirmed' | 'failed' | 'missing';

/** A parsed `@@CALLBACK…@@END_CALLBACK` marker. */
export interface ParsedCallbackMarker {
  /** The callback id from the marker line (e.g. `cb-…`, `step-…`). */
  callbackId: string;
  /** The raw JSON text between the markers, trimmed. */
  payload: string;
  /** The parsed JSON body, or `null` if `payload` was not valid JSON. */
  data: unknown;
}

/** A model often wraps the body in a Markdown code fence; the fence is not part of the JSON. */
function unfence(body: string): string {
  const trimmed = body.trim();
  const fenced = /^```[a-z0-9]*[ \t]*\r?\n([\s\S]*)\n[ \t]*```$/i.exec(trimmed);
  return fenced ? fenced[1].trim() : trimmed;
}

/** One regex match as a marker; `data` is null when the body is not JSON. */
function readMarker(match: RegExpMatchArray): ParsedCallbackMarker {
  const payload = unfence(match[2]);
  let data: unknown = null;
  try {
    data = JSON.parse(payload);
  } catch {
    data = null;
  }
  return { callbackId: match[1], payload, data };
}

/**
 * Parse a `@@CALLBACK…@@END_CALLBACK` marker out of assistant output text.
 *
 * Returns the first marker whose body is valid JSON, so a corrected block after a
 * malformed one counts. With none valid it returns the first marker with `data: null`
 * (its raw `payload` is kept for a retry), and `null` when no marker is present.
 */
export function parseCallbackMarker(text: string): ParsedCallbackMarker | null {
  const markers = parseAllCallbackMarkers(text);
  return markers.find((m) => m.data !== null) ?? markers[0] ?? null;
}

/**
 * Parse EVERY `@@CALLBACK…@@END_CALLBACK` marker out of assistant output.
 *
 * A single run can legitimately emit more than one marker; the single-match
 * {@link parseCallbackMarker} sees only the first, so a reader that resolves just
 * that one silently drops the rest. This iterates all of them (global regex), in
 * document order. Returns `[]` when none are present.
 */
export function parseAllCallbackMarkers(text: string): ParsedCallbackMarker[] {
  return [...text.matchAll(new RegExp(CALLBACK_MARKER_SRC, 'g'))].map(readMarker);
}

/** Outcome of one callback POST. */
export type CallbackPostResult = { success: boolean; error?: string; data?: unknown };

/**
 * Parse a marker's raw payload and merge the descriptor's static fields over it
 * (they take precedence — prevents prompt injection overriding moduleId etc.).
 * The one merge rule, shared by the client Resubmit path and the server settlement.
 */
export function mergeCallbackBody(
  staticFields: Record<string, unknown>,
  rawPayload: string,
): { ok: true; body: Record<string, unknown> } | { ok: false; error: string } {
  let parsed: unknown;
  try {
    parsed = JSON.parse(unfence(rawPayload));
  } catch {
    return { ok: false, error: 'Invalid JSON in callback payload' };
  }
  // The contract is a JSON OBJECT: null / an array / a primitive would spread into
  // the static fields alone (or index keys) and post as if Claude had reported.
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Callback payload must be a JSON object' };
  }
  return { ok: true, body: { ...(parsed as Record<string, unknown>), ...staticFields } };
}

/**
 * Headers for a callback POST. The server-side settlement (run-callbacks.ts) is a header-less
 * caller of the operator-guarded write routes, so when `POF_OPERATOR_TOKEN` is configured it
 * presents the same token; a browser (no `process.env` secret) sends none and stays same-origin.
 */
function callbackHeaders(): Record<string, string> {
  const token = typeof window === 'undefined' ? process.env.POF_OPERATOR_TOKEN : undefined;
  return { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) };
}

/** POST (or PATCH) one merged callback body and read the `{ success }` API envelope. */
export async function postCallbackBody(
  req: { url: string; method: TaskCallback['method']; body: Record<string, unknown> },
  signal?: AbortSignal,
): Promise<CallbackPostResult> {
  try {
    const res = await fetch(req.url, {
      method: req.method,
      headers: callbackHeaders(),
      body: JSON.stringify(req.body),
      ...(signal ? { signal } : {}),
    });
    const json = await res.json();
    if (json.success) return { success: true, data: json.data };
    return { success: false, error: json.error || 'API returned failure' };
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : 'Network error' };
  }
}
