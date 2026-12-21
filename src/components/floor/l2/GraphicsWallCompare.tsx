'use client';

/** Two pictures against each other: side by side, or, when both show the same frame, one laid over the other. */
import { useState } from 'react';
import type { MediaItem } from '@/lib/floor/types';
import type { DeskContext } from './L2Page';
import { Player, Still } from './MediaView';
import { isGif } from './media';
import type { Idea, Shot } from './GraphicsWallSets';
import s from './GraphicsWall.module.css';
import d from './L2Page.module.css';

/** `b` with `a` over it, uncovered from the left (`wipe`) or faded (`onion`) by one slider over the whole picture. */
function Overlay({ ctx, a, b, mode }: { ctx: DeskContext; a: Shot; b: Shot; mode: 'wipe' | 'onion' }) {
  const [split, setSplit] = useState(50);
  return (
    <div className={s.wipe}>
      <div className={mode === 'onion' ? s.onion : undefined} style={{ ['--ar' as string]: `${a.m.w ?? 16} / ${a.m.h ?? 9}`, ['--rw' as string]: String((a.m.w ?? 16) / (a.m.h ?? 9)), ['--split' as string]: `${split}%`, ['--mix' as string]: String(split / 100) }}>
        <Still ctx={ctx} m={b.m} first /><Still ctx={ctx} m={a.m} first />
        {mode === 'wipe' ? <i /> : null}
        <input type="range" min={0} max={100} value={split} aria-label={`${mode === 'wipe' ? 'Wipe' : 'Blend'} between ${a.caption} and ${b.caption}`} onChange={(e) => setSplit(Number(e.currentTarget.value))} />
      </div>
    </div>
  );
}

const over = (a: MediaItem, b: MediaItem) => !!(a.w && a.h && b.w && b.h) && a.w * b.h === b.w * a.h && !isGif(a) && !isGif(b);

/** Any two pictures (dialog body). */
export function Compare({ ctx, a, b }: { ctx: DeskContext; a: Shot; b: Shot }) {
  const [mode, setMode] = useState<'pair' | 'wipe' | 'onion'>('pair');
  return (
    <div className={s.dual}>
      {mode === 'pair' ? <div className={s.paired}>{[a, b].map((x) => <div key={x.m.path}><div className={s.pairName}>{x.caption}</div><Player ctx={ctx} m={x.m} /></div>)}</div> : <><div className={s.names}><b>{a.caption}</b><b>{b.caption}</b></div><Overlay ctx={ctx} a={a} b={b} mode={mode} /></>}
      {over(a.m, b.m) ? (
        <div className={d.btnLine}>
          {(['pair', 'wipe', 'onion'] as const).map((k) => <button key={k} type="button" className={d.action} aria-pressed={mode === k} onClick={() => setMode(k)}>{k === 'pair' ? 'Side by side' : k === 'wipe' ? 'Wipe' : 'Blend'}</button>)}
        </div>
      ) : null}
    </div>
  );
}

/** One frame through several looks: pick the left and the right one, drag to uncover. */
export function Bench({ ctx, looks }: { ctx: DeskContext; looks: readonly Idea[] }) {
  const [pick, setPick] = useState<[number, number]>([0, Math.min(1, looks.length - 1)]);
  const [mode, setMode] = useState<'wipe' | 'onion'>('wipe');
  const row = (side: 0 | 1, label: string) => (
    <div className={s.pickRow} role="group" aria-label={label}>
      <small>{label}</small>
      {looks.map((x, i) => <button key={x.id} type="button" className={d.action} aria-pressed={pick[side] === i} onClick={() => setPick(side ? [pick[0], i] : [i, pick[1]])}>{x.name}</button>)}
    </div>
  );
  const [a, b] = [looks[pick[0]], looks[pick[1]]];
  return (
    <div className={s.bench}>
      <div className={s.picks}>
        {row(0, 'Left')}{row(1, 'Right')}
        <div className={s.pickRow} role="group" aria-label="How to compare"><button type="button" className={d.action} aria-pressed={mode === 'wipe'} onClick={() => setMode('wipe')}>Wipe</button><button type="button" className={d.action} aria-pressed={mode === 'onion'} onClick={() => setMode('onion')}>Blend</button></div>
      </div>
      {a && b ? <Overlay ctx={ctx} a={a.shots[0]} b={b.shots[0]} mode={mode} /> : null}
    </div>
  );
}
