/**
 * The ONE name of the voice gate's header, and how long its token lives (client-safe: no `node:crypto` here, unlike
 * `./gate`). The server check (`./gate`), the Voice and Art pages (`components/workroom/gate`) and the Hall
 * (`lib/floor/hallWrites`) all import them from here, so the sender and the check cannot drift apart.
 */
export const VOICE_GATE_HEADER = 'x-voice-gate';
/** A page token lives 10 minutes; a page that holds one refreshes it at half-life. */
export const VOICE_GATE_TTL_MS = 10 * 60 * 1000;
