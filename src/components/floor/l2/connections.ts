/**
 * The records a record is connected to, read from its own fields only (no list of names kept in code: the prototype's
 * per-game `mentions` table and id special cases, Q0 S10, are not ported). A link is drawn only when the directory has
 * the target, so every link opens a page. Each carries the reason in words.
 */
import type { JsonValue } from '@/lib/floor/types';
import { LORE_SELECTION_KINDS } from '@/lib/floor/url';
import { findEntry, type DirEntry, type Directory } from './directory';
import { arr, obj, str } from './parts';

export interface Link { entry: DirEntry; desc: string; node?: string }

type Rec = Record<string, JsonValue>;

export const LORE_ROOM = 'codex';
export const isLoreKind = (kind: string | undefined): boolean => (LORE_SELECTION_KINDS as readonly string[]).includes(kind ?? '');

export function connections(dir: Directory | null, item: Rec, key: string, node?: Rec): Link[] {
  const out: Link[] = [];
  const add = (kind: string, k: string | undefined, desc: string, n?: string) => {
    if (!k || (kind === item.kind && k === key)) return;
    const e = findEntry(dir, kind, k);
    if (e && !out.some((x) => x.entry.kind === kind && x.entry.key === k)) out.push({ entry: e, desc, ...(n ? { node: n } : {}) });
  };
  /** A record of the lore room: the directory lists rooms' rows only, so the link names itself. */
  const lore = (l: Rec) => {
    const [kind, k, name] = [str(l.kind), str(l.key), str(l.name)];
    if (kind && k && name) out.push({ entry: { room: LORE_ROOM, rowId: k, kind, key: k, name }, desc: str(l.desc) ?? '' });
  };
  const header = obj(item.header);
  const meta = obj(item.meta);
  // Links the read model derived itself (`RecordCore.links`).
  for (const l of arr(item.links)) { const o = obj(l); if (o && isLoreKind(str(o.kind))) lore(o); else if (str(o?.kind)) add(str(o?.kind) as string, str(o?.key), str(o?.desc) ?? ''); }
  switch (item.kind) {
    case 'character':
      for (const a of arr(header?.acts)) add('questmap', `act:${str(a)}`, 'Act');
      if (str(header?.area)) for (const e of dir?.entries ?? []) if (e.kind === 'zone' && e.name === str(header?.area)) add('zone', e.key, 'Area');
      break;
    case 'zone':
      add('character', str(meta?.boss), 'Boss');
      add('questmap', meta?.act ? `act:${str(meta.act)}` : undefined, 'Act');
      for (const z of arr(meta?.connections)) add('zone', str(z), 'Adjacent');
      break;
    case 'weapon': case 'ability': case 'spell':
      add('character', str(item.soul), 'Soul');
      break;
    case 'questmap': {
      const n = node ?? item;
      add('character', str(n.giver ?? item.giver), 'Quest giver');
      if (str(n.parent)) add('questmap', str(n.parent), 'Full questline', str(n.id));
      add('questmap', str(n.id), 'Full questline');
      for (const c of arr(n.characters)) add('character', str(obj(c)?.id) ?? str(c), 'Cast');
      for (const z of arr(item.zones)) add('zone', str(z), 'Quest setting');
      if (n.zone !== undefined) for (const e of dir?.entries ?? []) if (e.kind === 'zone' && str(n.zone) && e.name.toLowerCase().includes(String(n.zone).toLowerCase())) add('zone', e.key, 'Setting');
      break;
    }
  }
  return out;
}
