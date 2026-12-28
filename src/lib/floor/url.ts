/**
 * The Floor Plan's ONE URL encoder/decoder (port WP0; Q0 section 5: the prototype's hash grammar drifted from its
 * notes, the Desk stack disagreed with history, Hall and L1 state never reached the URL).
 *
 *   /?g=<gameId>                                            the plan (until 2026-12-23 `/layout?v=cockpit&g=<gameId>`, which redirects here)
 *   ...&at=<roomId>                                         a room (L1)
 *   ...&at=<roomId>/<kind>:<key>                            a record in that room (L2, or a lore selection)
 *   ...&at=<roomId>/<kind>:<key>&step=<step>                one production step of that record (`stepSlug` of its name)
 *   ...&at=<roomId>/<kind>:<key>&part=<type>:<id>           one part of that record: a box, a rule, a check (`parts.ts`)
 *   ...&at=hall                                             the Hall
 *   ...&at=hall/<kind>:<id>                                 a Hall section or item
 *
 * `/` and `:` stay readable in `at` (both are legal in a query, RFC 3986 section 3.4); everything else is
 * percent-encoded per component. A key may itself contain `/` or `:` (`enemies/swat`, `quest:collect-call`): the
 * room ends at the first `/`, the kind at the first `:` after it, and the rest is the key.
 *
 * `step` and `part` belong to the record in `at`: every move to another place drops them (`shell/route.ts`), one the
 * record does not have shows the record itself.
 */
import { err, ok, type Result } from '@/types/result';
import { isWellFormedGameId } from '@/lib/games/types';
import { L2_KINDS } from './model/l2Kinds';
import { RULE_KIND, RULES_ROOM } from '@/lib/game-status/ruleRoom';
import { COMBAT_KINDS } from './combat/room';

export const FLOOR_PATH = '/';
/** The parameter that names the game. */
export const GAME_PARAM = 'g';
/** What the old lab wrote beside the game; no page reads it any more. */
const OLD_VIEW = 'v';
/** Lore Stripboard selections (the prototype's in-memory `cast:`/`place:`/... links; `ev:<index>` became `event:<id>`). */
export const LORE_SELECTION_KINDS = ['cast', 'place', 'thread', 'faction', 'event', 'hole', 'act'] as const;
/** The Combat lab's chosen pair is a selection too (`combat/room.ts`; `weapon` and `enemy` are record kinds already). */
export const ITEM_KINDS: readonly string[] = [...L2_KINDS, ...LORE_SELECTION_KINDS, COMBAT_KINDS[0]];
export const HALL_KINDS = ['section', 'decision', 'exploration', 'voice', 'operation'] as const;
export type HallKind = (typeof HALL_KINDS)[number];

export type FloorAt =
  | { layer: 'plan' }
  | { layer: 'room'; room: string }
  | { layer: 'item'; room: string; kind: string; key: string }
  | { layer: 'hall'; item?: { kind: HallKind; id: string } };

export interface FloorAddress {
  gameId: string;
  at: FloorAt;
}

const ROOM = /^[a-z][a-z0-9-]{0,47}$/;
const enc = (s: string) => encodeURIComponent(s).replace(/%2F/gi, '/').replace(/%3A/gi, ':');

/** The `at` value for a place, or null for the plan (no `at`). */
export function encodeAt(at: FloorAt): string | null {
  switch (at.layer) {
    case 'plan': return null;
    case 'room': return enc(at.room);
    case 'item': return `${enc(at.room)}/${enc(at.kind)}:${enc(at.key)}`;
    case 'hall': return at.item ? `hall/${at.item.kind}:${enc(at.item.id)}` : 'hall';
  }
}

/** Parses a (decoded) `at` value. */
export function decodeAt(raw: string | null): Result<FloorAt> {
  if (raw === null || raw === '') return ok({ layer: 'plan' });
  const slash = raw.indexOf('/');
  const head = slash < 0 ? raw : raw.slice(0, slash);
  const rest = slash < 0 ? null : raw.slice(slash + 1);
  if (!ROOM.test(head)) return err(`at: "${head}" is not a room id`);
  const colon = rest === null ? -1 : rest.indexOf(':');
  if (rest !== null && colon <= 0) return err(`at: "${rest}" must be <kind>:<key>`);
  const kind = rest === null ? '' : rest.slice(0, colon);
  const key = rest === null ? '' : rest.slice(colon + 1);
  if (rest !== null && key === '') return err(`at: "${rest}" has no key`);
  if (head === 'hall') {
    if (rest === null) return ok({ layer: 'hall' });
    if (!(HALL_KINDS as readonly string[]).includes(kind)) return err(`at: "${kind}" is not a Hall kind (${HALL_KINDS.join(', ')})`);
    return ok({ layer: 'hall', item: { kind: kind as HallKind, id: key } });
  }
  if (rest === null) return ok({ layer: 'room', room: head });
  if (head === RULES_ROOM && kind === RULE_KIND) return ok({ layer: 'item', room: head, kind, key });
  if (!ITEM_KINDS.includes(kind)) return err(`at: "${kind}" is not a record kind (${ITEM_KINDS.join(', ')})`);
  return ok({ layer: 'item', room: head, kind, key });
}

/** The parameter that opens a record at one of its production steps. */
export const STEP_PARAM = 'step';

/** `Facial / Lipsync` -> `facial-lipsync`: a step's name as the address spells it. */
export const stepSlug = (name: string): string => name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** The parameter that names the one part of the record the owner chose. */
export const PART_PARAM = 'part';
/** `<type>:<id>` as the address spells it. */
export const partQuery = (value: string): string => `${PART_PARAM}=${enc(value)}`;

/** The address with one of the record's own parameters set, or removed (null). Every other one stays as it was written. */
function withOwn(search: string, name: string, written: string | null): string {
  const kept = search.replace(/^\?/, '').split('&').filter((x) => x && x.split('=')[0] !== name);
  return `?${[...kept, ...(written === null ? [] : [written])].join('&')}`;
}

/** The address with its record opened at a step, or at the record itself (null). */
export function withStep(search: string, step: string | null): string {
  return withOwn(search, STEP_PARAM, step === null ? null : `${STEP_PARAM}=${stepSlug(step)}`);
}

/** The address with one part of its record chosen, or none (null). */
export function withPart(search: string, value: string | null): string {
  return withOwn(search, PART_PARAM, value === null ? null : partQuery(value));
}

/** The address with its game named (first, so a copied link starts with it). Every other parameter stays as it was written. */
export function withGame(search: string, gameId: string): string {
  const kept = search.replace(/^\?/, '').split('&').filter((x) => x && ![GAME_PARAM, OLD_VIEW].includes(x.split('=')[0]));
  return `?${[`${GAME_PARAM}=${encodeURIComponent(gameId)}`, ...kept].join('&')}`;
}

/** The game an address names, or null for none or for one that is no game id. */
export function gameInAddress(search: string): string | null {
  const g = new URLSearchParams(search).get(GAME_PARAM);
  return isWellFormedGameId(g) ? g : null;
}

/** The address of a place in a game's Floor Plan. */
export function floorHref(addr: FloorAddress): string {
  const at = encodeAt(addr.at);
  return `${FLOOR_PATH}?${GAME_PARAM}=${encodeURIComponent(addr.gameId)}${at === null ? '' : `&at=${at}`}`;
}

/** Reads a Floor Plan address from a query string (other parameters are ignored). */
export function parseFloorAddress(search: string | URLSearchParams): Result<FloorAddress> {
  const q = typeof search === 'string' ? new URLSearchParams(search.startsWith('?') ? search.slice(1) : search) : search;
  const gameId = q.get(GAME_PARAM);
  if (!isWellFormedGameId(gameId)) return err('g: missing or not a game id');
  const at = decodeAt(q.get('at'));
  if (!at.ok) return at;
  return ok({ gameId, at: at.data });
}
