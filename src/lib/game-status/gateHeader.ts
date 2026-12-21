/**
 * The ONE name of the Floor Plan's human-gate header (client-safe: no `node:crypto` here, unlike `./gate`).
 * The page fetches a token from `GET .../status/gate` and sends it back under this header on every owner write:
 * `POST .../status/actions`, `.../studio/submit`, `.../studio/handoff`. The server check (`./gate`), the old Floor
 * Plan (`useGameStatus`), the Decision Studio page (`components/decide/api`) and the Hall (`lib/floor/hallWrites`)
 * all import it from here, so the name cannot drift between the sender and the check.
 */
export const STATUS_GATE_HEADER = 'x-poof-gate';
