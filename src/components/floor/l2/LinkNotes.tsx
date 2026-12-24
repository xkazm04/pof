'use client';

/**
 * Under a record page: what its links can not say in the page itself. The links that lead nowhere, by name; how many are
 * not listed; and, on the kinds of page that have no "Connected" row of their own, the linked records.
 */
import type { LinkFields } from '@/lib/floor/model/l2Base';
import type { FloorL2Item } from '@/lib/floor/types';
import type { z } from 'zod';
import type { DeskContext } from './L2Page';
import { connections } from './connections';
import { LinksRow, asRec } from './parts';
import s from './LinkNotes.module.css';

type L2Item = { linksLost?: z.infer<typeof LinkFields.linksLost>; linksCut?: z.infer<typeof LinkFields.linksCut> };

const NO_ROW = new Set<string>(['quest', 'beat', 'achievement', 'economy']);

export function LinkNotes({ ctx, item }: { ctx: DeskContext; item: FloorL2Item }) {
  // Some kinds keep fields of their own open, so the two are read by the shape the schema gives every record.
  const said = item as Pick<L2Item, 'linksLost' | 'linksCut'>;
  const lost = said.linksLost ?? [], cut = said.linksCut ?? 0;
  // A beat draws its own places.
  const links = NO_ROW.has(item.kind) ? connections(ctx.dir, asRec(item), ctx.page.key).filter((l) => item.kind !== 'beat' || l.entry.kind !== 'zone') : [];
  if (!lost.length && !cut && !links.length) return null;
  return (
    <aside className={s.notes} aria-label="Linked records" data-role="l2-links">
      {links.length ? <LinksRow links={links} onOpen={ctx.open} /> : null}
      {cut ? <p>{`${cut} more ${cut === 1 ? 'link is' : 'links are'} not listed here.`}</p> : null}
      {lost.length ? <><p>{lost.length === 1 ? 'It names a record Poof can not find:' : 'It names records Poof can not find:'}</p><ul>{lost.map((l) => <li key={l.name}><b>{l.name}</b> <span>not found</span>{l.why ? <small>{l.why}</small> : null}</li>)}</ul></> : null}
    </aside>
  );
}
