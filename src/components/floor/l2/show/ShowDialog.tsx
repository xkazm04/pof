'use client';

/**
 * Everything of a record that can be looked at, large: one alone, or any two side by side. Two models turn together and
 * can be drawn to one scale; two videos play on one clock; a picture stands beside a model it was made from.
 */
import { useState, type ReactNode } from 'react';
import type { Shown } from '@/lib/floor/model/l2/pipelineBlocks';
import { ViewLink } from '../../media/model/link';
import type { ModelViewerProps } from '../../media/model';
import type { VideoPeers } from '../../media/VideoPlayer';
import type { DeskContext } from '../L2Page';
import { recordTitle } from '../recordTitle';
import { KIND_WORD, ShownView } from './view';
import s from './show.module.css';

type Frame = NonNullable<ModelViewerProps['frame']>;
/** What stands beside it at first: another one of its kind, else the next one. */
export function partnerOf(items: readonly Shown[], at: number): number {
  const like = items.findIndex((x, i) => i !== at && x.kind === items[at]?.kind);
  return like >= 0 ? like : at === 0 ? 1 : 0;
}

export function ShowDialog({ ctx, items, at: first, beside }: { ctx: DeskContext; items: readonly Shown[]; at: number; beside?: number }) {
  const [at, setAt] = useState(first);
  const [other, setOther] = useState<number | undefined>(beside);
  const [link] = useState(() => new ViewLink());
  const [peers] = useState<VideoPeers>(() => new Set());
  const [frames, setFrames] = useState<Readonly<Record<string, Frame | undefined>>>({});
  const [oneScale, setOneScale] = useState(false);
  const pair = other !== undefined, a = items[at], b = pair ? items[other] : undefined;
  const fa = frames[a.path], fb = b && frames[b.path], both = pair && a.kind === 'model' && b?.kind === 'model';
  const frame = both && oneScale && fa && fb ? { radius: Math.max(fa.radius, fb.radius), height: Math.max(fa.height, fb.height) } : undefined;

  const choose = (label: string, value: number, set: (i: number) => void): ReactNode => (
    <select aria-label={label} value={value} onChange={(e) => set(Number(e.target.value))}>
      {items.map((x, i) => <option key={x.path} value={i}>{`${x.name} \u00B7 ${KIND_WORD[x.kind]}`}</option>)}
    </select>
  );
  const pane = (x: Shown, second: boolean): ReactNode => (
    <figure key={`${second}${x.path}`} className={s.pane}>
      <div className={s.paneBox}>
        <ShownView
          ctx={ctx} x={x} roomy asked quiet={second} link={link} peers={pair ? peers : undefined} frame={frame}
          onReady={(own, facts) => setFrames((f) => ({ ...f, [x.path]: facts.metres ? own : undefined }))}
        />
      </div>
      <figcaption>{x.caption} <code>{x.of ?? x.path}</code></figcaption>
    </figure>
  );
  return (
    <div className={s.dialog} data-role="show-dialog">
      {items.length > 1 ? (
        <div className={s.bar}>
          {choose(pair ? 'On the left' : 'Shown', at, setAt)}
          <button type="button" aria-pressed={pair} onClick={() => setOther(pair ? undefined : partnerOf(items, at))}>Side by side</button>
          {pair ? choose('On the right', other, setOther) : null}
          {both ? <button type="button" aria-pressed={oneScale} disabled={!fa || !fb} onClick={() => setOneScale(!oneScale)}>One scale</button> : null}
        </div>
      ) : null}
      <div className={s.panes} data-pair={pair || undefined}>{pane(a, false)}{b ? pane(b, true) : null}</div>
    </div>
  );
}

/** Opens the dialog on one thing of a page (`beside`: with another one next to it). */
export function openShown(ctx: DeskContext, items: readonly Shown[], path: string, beside?: boolean): void {
  const at = Math.max(0, items.findIndex((x) => x.path === path));
  ctx.dialog(recordTitle(ctx.page), <ShowDialog ctx={ctx} items={items} at={at} beside={beside ? partnerOf(items, at) : undefined} />, 'loupe');
}
