/**
 * The lab's address codec — the lab half of `shellRoute.ts`. Legacy modules already had
 * addresses (`/?legacy=1&module=<id>`); no lab location did, so a surface that knows exactly
 * which entity step it is talking about (the /status evidence ledger, a report, a toast) could
 * only link to "wherever the lab was last left".
 *
 * A lab address is `/?legacy=0&c=<catalog>&e=<entity>&s=<step LABEL>&v=<view>&t=<tab>`:
 *  - the step travels by LABEL, never by index — an index means a different step per canon
 *    profile (a profile-scoped pipeline), a label is resolved against the target entity's own
 *    list on arrival (`entityStepList`);
 *  - `v` is one of the three views (`cockpit|studio|production`); `t` names the Production sub-tab
 *    (`catalogs|matrix|canon`) and is written only with `v=production`, so Back/Forward between
 *    Catalogs and Matrix and a shared Matrix link keep working;
 *  - links minted before the three-view shell still PARSE: `v=catalogs|matrix|canon` reads as
 *    Production on that sub-tab and `v=game` as the Cockpit (spark game-cockpit, 2026-12-13), so a
 *    `/status` evidence link or a `?v=game&room=voice` bookmark lands where it did;
 *  - `room=cast` can name a group, character and sheet. `cast=` belongs to Voice alone;
 *  - `legacy=0` is always named, so the root gate renders the lab whatever shell preference is
 *    stored (the same rule `parseShellRoute` gives every entry);
 *  - every param is validated against a closed vocabulary: an unknown catalog refuses the whole
 *    address (an entity id means nothing without its catalog), an unknown view or tab is dropped.
 *    Never trusted — an unparseable address degrades to the persisted location.
 *
 * The location travels in the URL, not in `history.state` (see `shellRoute.ts`: Next's router
 * copies its own internals into plain pushState/replaceState calls).
 */
import { CATALOG_SECTIONS } from '@/lib/catalog/sections';
import { isRoomId, type RoomId } from '@/lib/games/rooms';
import { isLabView, isProductionTab, legacyView, type LabView, type ProductionTab } from '@/lib/shell/labViews';

export interface SheetAddress {
  group?: string;
  character?: string;
  sheet?: 'lore' | 'visual' | 'voice' | 'connections';
}

interface RoomAddress extends SheetAddress {
  /** null explicitly opens Overview. Omission keeps the current room during shell reconciliation. */
  room?: RoomId | null;
  /** Voice's casting picker uses the empty string. */
  cast?: string;
}

/** A lab location as an address carries it. Only `catalogId` is required. */
export interface LabRoute extends RoomAddress {
  catalogId: string;
  entityId?: string;
  /** The pipeline step's LABEL (e.g. `Economy`), resolved per entity on arrival. */
  step?: string;
  view?: LabView;
  /** The Production sub-tab; meaningful only with `view: 'production'`. */
  tab?: ProductionTab;
}

const ROOM_PARAMS = ['room', 'cast', 'group', 'character', 'sheet'] as const;
const LAB_PARAMS = ['c', 'e', 's', 'v', 't', ...ROOM_PARAMS] as const;

/** Is `id` a catalog the lab can open? (The address allow-list.) */
export function isLabCatalog(id: string | null | undefined): id is string {
  return !!id && CATALOG_SECTIONS.some((section) => section.catalogId === id);
}

/** Each room owns only its own fields, even if a link mixes parameters from different rooms. */
export function parseRoomAddress(p: URLSearchParams): RoomAddress {
  const room = p.get('room');
  if (!isRoomId(room)) return {};
  const cast = p.get('cast');
  if (room === 'voice' && cast !== null) return { room, cast };
  if (room !== 'cast') return { room };
  const group = p.get('group');
  const character = p.get('character');
  const sheet = p.get('sheet');
  return {
    room, ...(group ? { group } : {}), ...(character ? { character } : {}),
    ...(character && (sheet === 'lore' || sheet === 'visual' || sheet === 'voice' || sheet === 'connections')
      ? { sheet } : {}),
  };
}

/** `v` (+ `t`) as a view and sub-tab: current names, then legacy ones; unknown -> nothing. */
function viewOf(v: string | null, t: string | null): Pick<LabRoute, 'view' | 'tab'> {
  const legacy = legacyView(v);
  if (legacy) return legacy.tab ? { view: legacy.view, tab: legacy.tab } : { view: legacy.view };
  if (!isLabView(v)) return {};
  return v === 'production' && isProductionTab(t) ? { view: v, tab: t } : { view: v };
}

/** The lab location `search` names, or `null` when it names none (or an unknown catalog). */
export function parseLabRoute(search: string, currentCatalog = 'items'): LabRoute | null {
  const p = new URLSearchParams(search);
  const view = viewOf(p.get('v'), p.get('t'));
  const address = parseRoomAddress(p);
  // A link that names a view or a room needs no catalog: it opens on the one the lab holds.
  // An explicitly unknown catalog still refuses the address.
  if (!view.view && address.room) view.view = 'cockpit';
  const catalogId = p.get('c') ?? (view.view ? currentCatalog : null);
  if (!isLabCatalog(catalogId)) return null;
  const entityId = p.get('e');
  const step = p.get('s');
  return {
    catalogId,
    ...(entityId ? { entityId } : {}),
    ...(step ? { step } : {}),
    ...view,
    ...(view.view === 'cockpit' ? address : {}),
  };
}

/**
 * `href` rewritten to name lab location `route`: the pathname, the hash and every param the
 * lab does not own are KEPT (so `/layout` stays `/layout`), `legacy=0` is set, and the lab's
 * own params are set or removed. Returns path + query + hash, ready for pushState/replaceState.
 */
export function labUrl(href: string, route: LabRoute | (RoomAddress & { view: 'cockpit' })): string {
  const url = new URL(href);
  const params = url.searchParams;
  const address = route.room === undefined ? parseRoomAddress(params) : route;
  params.set('legacy', '0');
  // A Cockpit tab move preserves the selected catalog, entity and step.
  if ('catalogId' in route) {
    params.set('c', route.catalogId);
    if (route.entityId) params.set('e', route.entityId);
    else params.delete('e');
    if (route.step) params.set('s', route.step);
    else params.delete('s');
  }
  for (const k of ['v', 't', ...ROOM_PARAMS]) params.delete(k);
  if (route.view) params.set('v', route.view);
  if (route.view === 'production' && route.tab) params.set('t', route.tab);
  if (route.view === 'cockpit' && address.room) {
    params.set('room', address.room);
    if (address.room === 'voice' && address.cast !== undefined) params.set('cast', address.cast);
    if (address.room === 'cast') {
      if (address.group) params.set('group', address.group);
      if (address.character) params.set('character', address.character);
      if (address.character && address.sheet) params.set('sheet', address.sheet);
    }
  }
  return `${url.pathname}${url.search}${url.hash}`;
}

/** The address that opens `route` in the lab from anywhere in the app. */
export function labHref(route: LabRoute): string {
  return labUrl('http://pof.local/', route);
}

/** `href` with the lab's own params removed (the lab left the page); `null` when it names none. */
export function withoutLabParams(href: string): string | null {
  const url = new URL(href);
  if (!LAB_PARAMS.some((k) => url.searchParams.has(k))) return null;
  for (const k of LAB_PARAMS) url.searchParams.delete(k);
  return `${url.pathname}${url.search}${url.hash}`;
}

/** One comparable key per location (field order fixed), so equal locations compare equal. */
export function labRouteKey(route: LabRoute): string {
  return labHref(route);
}
