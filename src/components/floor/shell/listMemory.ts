/**
 * The last list state of each room, for the session. A room keeps its list (search, filters, order, page) in the
 * address of its own entry; this carries it over when the owner leaves the room and comes back by another way than
 * Back: the side list, the mini plan, the footer, `[` and `]`, or the plan. Which parameters are the list's is asked of
 * the module that writes them.
 */
import { dropList } from '../rooms/model/listUrl';

const kept = new Map<string, [string, string][]>();
const keyOf = (p: URLSearchParams, room: string) => `${p.get('g') ?? ''}/${room}`;

/** Remembers the list state in `search` as the room's last. */
export function keepList(search: string, room: string): void {
  const p = new URLSearchParams(search), rest = new URLSearchParams(dropList(search));
  kept.set(keyOf(p, room), [...p].filter(([k]) => !rest.has(k)));
}

/** `search` with the room's last list state in place of any other room's (none, when it was never open). */
export function withList(search: string, room: string | null): string {
  const p = new URLSearchParams(dropList(search));
  for (const [k, v] of (room && kept.get(keyOf(p, room))) || []) p.append(k, v);
  return p.toString();
}
