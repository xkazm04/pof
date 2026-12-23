'use client';

/** The stage of a record: one thing large, the others a press away below it, and the way to see two side by side. */
import { useState } from 'react';
import type { Block, Shown } from '@/lib/floor/model/l2/pipelineBlocks';
import { Icon } from '../../media/Icon';
import type { DeskContext } from '../L2Page';
import { fileSize } from '../media';
import { openShown } from './ShowDialog';
import { KIND_WORD, ShownThumb, ShownView } from './view';
import s from './show.module.css';

/** Everything the page can show, of the record and of its parts, once each: what the dialog lets the owner compare. */
export function shownOn(ctx: DeskContext, first: readonly Shown[]): Shown[] {
  const item = ctx.page.item as { overview?: readonly Block[]; steps?: readonly { blocks?: readonly Block[] }[] };
  const blocks = [...(item.overview ?? []), ...(item.steps ?? []).flatMap((x) => x.blocks ?? [])];
  const all = [...first, ...blocks.flatMap((b) => (b.t === 'show' ? b.items : b.t === 'files' ? b.items.flatMap((f) => (f.shown ? [f.shown] : [])) : []))];
  return [...new Map(all.map((x) => [x.path, x])).values()];
}

export function Show({ ctx, items }: { ctx: DeskContext; items: readonly Shown[] }) {
  const [at, setAt] = useState(0);
  const [said, setSaid] = useState<Readonly<Record<string, string>>>({});
  const x = items[at] ?? items[0], all = shownOn(ctx, items);
  const facts = [KIND_WORD[x.kind], said[x.path], x.bytes ? fileSize(x.bytes) : undefined].filter(Boolean).join(' \u00B7 ');
  return (
    <figure className={s.show} data-kind={x.kind} data-many={items.length > 1 || undefined} data-role="show">
      <div className={s.stage}><ShownView key={x.path} ctx={ctx} x={x} onSaid={(w) => setSaid((o) => ({ ...o, [x.path]: w }))} /></div>
      <figcaption>
        <div><b>{x.name}</b> <span>{facts}</span><p>{x.caption}</p></div>
        <div className={s.acts}>
          <button type="button" onClick={() => openShown(ctx, all, x.path)}><Icon name="expand" size={14} />Open large</button>
          {all.length > 1 ? <button type="button" onClick={() => openShown(ctx, all, x.path, true)}><Icon name="sides" size={14} />Side by side</button> : null}
        </div>
      </figcaption>
      {items.length > 1 ? (
        <ul className={s.strip} aria-label="What there is to look at">
          {items.map((y, i) => <li key={y.path}><button type="button" aria-pressed={i === at} onClick={() => setAt(i)} aria-label={`${y.name}, ${KIND_WORD[y.kind]}`}><ShownThumb ctx={ctx} x={y} /><span>{y.name}</span></button></li>)}
        </ul>
      ) : null}
    </figure>
  );
}
