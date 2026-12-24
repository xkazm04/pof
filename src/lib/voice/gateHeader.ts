/**
 * The ONE name of the voice gate's header, and how long its token lives (client-safe: no `node:crypto` here, unlike
 * `./gate`). The server check (`./gate`), the Voice and Art pages (`components/workroom/gate`) and the Hall
 * (`lib/floor/hallWrites`) all import them from here, so the sender and the check cannot drift apart.
 */
export const VOICE_GATE_HEADER = 'x-voice-gate';
/** A page token lives 10 minutes; a page that holds one refreshes it at half-life. */
export const VOICE_GATE_TTL_MS = 10 * 60 * 1000;
/** After a renewal fails while the page still holds a good token, how soon it asks again. */
export const VOICE_GATE_RETRY_MS = 15_000;
/**
 * The two refusals that mean "your page token is no good" and nothing else: the gate's (403), and the operator guard's
 * (401, `api-auth.ts`; a test pins the words). Both come before anything is taken, so a page may send that write once more.
 */
export const GATE_TOKEN_REFUSED = 'Human gate: the page token is missing or expired. Nothing was changed. Reload this page and click again.';
export const OPERATOR_TOKEN_REFUSED = 'Unauthorized: a valid operator token is required for this endpoint';
