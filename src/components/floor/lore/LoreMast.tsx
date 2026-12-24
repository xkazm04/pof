/**
 * The Stripboard's slim mast: what the room measures and three gauges (cast, places, story line). A gauge stacks
 * written / started / missing inside an inked frame and draws unknown apart, dotted: unknown is never missing. The
 * key under the board says what every mark means.
 */
import { memo, useState } from 'react';
import type { Board, Tally } from '@/lib/floor/lore/model';
import { Icon } from './Icon';
import { plural } from '@/lib/floor/lore/words';
import { cx } from './select';
import s from './LoreBoard.module.css';

/** The day documents were last read for this lore: `changeLore` moves it for the entries it sends, so it is never the day all of them were read. */
const readOn = (asOf: string): string => new Date(asOf).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

interface GaugeProps { label: string; sub: string; t: Tally; jump: string; onJump: (sec: string) => void; onMissing: (sec: string) => void }

function Gauge({ label, sub, t, jump, onJump, onMissing }: GaugeProps) {
  const measured = t.done + t.partial + t.missing;
  return (
    <div className={s['lx-g']} data-gauge={jump}>
      <button type="button" className={s['lx-gt']} onClick={() => onJump(jump)}><b>{label}</b><span>{sub}</span></button>
      <div className={s['lx-gb']} role="img" aria-label={`${label}: ${t.done} of ${t.cells} details written, ${t.partial} started, ${t.missing} missing, ${t.unknown} unknown`}>
        <span className={s['lx-gm']} style={{ flex: measured }}>
          <i className={s['g-done']} style={{ flex: t.done }} />
          <i className={s['g-partial']} style={{ flex: t.partial }} />
          <i className={s['g-missing']} style={{ flex: t.missing }} />
        </span>
        {t.unknown > 0 && <span className={s['lx-gu']} style={{ flex: t.unknown }} data-unknown={t.unknown} />}
      </div>
      <div className={s['lx-gn']}>
        <span className={s.unit}>Details</span>
        <span><b>{t.done}</b> written</span>
        <span><b>{t.partial}</b> started</span>
        <button type="button" aria-label={`${plural(t.missing, 'detail')} missing: show only rows with a missing detail`} onClick={() => onMissing(jump)}><b className={s.m}>{t.missing}</b> missing</button>
        <span className={s.u}><b>{t.unknown}</b> unknown</span>
      </div>
    </div>
  );
}

function TimelineGauge({ b, onJump }: { b: Board; onJump: (sec: string) => void }) {
  const t = b.tally.tl;
  return (
    <div className={s['lx-g']} data-gauge="timeline">
      <button type="button" className={s['lx-gt']} onClick={() => onJump('top')}><b>Story line</b><span>{plural(b.ev.length, 'event')} in {plural(b.runs.length, 'part')}</span></button>
      <div className={s['lx-gb']} role="img" aria-label={`Story line: ${t.written} events written, ${t.outlined} only outlined, ${t.missing} missing`}>
        <span className={s['lx-gm']} style={{ flex: 1 }}>
          {b.ev.map((x) => <i key={x.id} className={s[`g-${x.state}`]} style={{ flex: 1 }} />)}
        </span>
      </div>
      <div className={s['lx-gn']}>
        <span className={s.unit}>Events</span>
        <span><b>{t.written}</b> written</span>
        <span><b>{t.outlined}</b> outlined</span>
        <span><b className={s.m}>{t.missing}</b> missing</span>
      </div>
    </div>
  );
}

export function Symbol({ src, className }: { src: string; className: string }) {
  const [noArt, setNoArt] = useState(false);
  return (
    <div className={className} aria-hidden="true">
      {!noArt && (
        // A theme's drawn symbol, served as-is (the art sets are webp files; next/image would re-encode them).
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" onError={() => setNoArt(true)} />
      )}
    </div>
  );
}

export interface LoreMastProps { b: Board; heroSrc: string; onJump: (sec: string) => void; onMissing: (sec: string) => void; onSources: () => void }

export const LoreMast = memo(function LoreMast({ b, heroSrc, onJump, onMissing, onSources }: LoreMastProps) {
  const ch = b.lore.counts.characters, pl = b.lore.counts.places;
  return (
    <header className={s['lx-mast']}>
      <div className={s['lx-id']}>
        <Symbol src={heroSrc} className={s['lx-hero']} />
        <div className={s['lx-idt']}>
          <div className={s['lx-eye']}><i />How much of the story is written</div>
          <h1 tabIndex={-1}>Lore</h1>
          <button type="button" className={s['lx-src']} onClick={onSources}><Icon name="info" size={14} />Read from {plural(b.lore.sources.length, 'document')}, last on {readOn(b.lore.asOf)}</button>
        </div>
      </div>
      <div className={s['lx-gauges']} data-role="lore-gauges">
        <Gauge label="Cast" sub={plural(ch.total, 'character')} t={b.tally.cast} jump="cast" onJump={onJump} onMissing={onMissing} />
        <Gauge label="Places" sub={plural(pl.total, 'place')} t={b.tally.places} jump="places" onJump={onJump} onMissing={onMissing} />
        <TimelineGauge b={b} onJump={onJump} />
      </div>
    </header>
  );
});

export const LoreLegend = memo(function LoreLegend() {
  const k = (...n: string[]) => cx(s, 'k', ...n);
  return (
    <div className={s['lx-legend']} aria-label="Key">
      <div><b>Details</b>
      <span><i className={k('f-done')} />written</span>
      <span><i className={k('f-partial')} />started</span>
      <span><i className={k('f-missing')} />missing</span>
      <span><i className={k('f-unknown')} />unknown</span>
      <span><i className={k('f-done', 'f-prop')} />only proposed</span>
      </div>
      <div><b>Events</b>
      <span><i className={s['fg-open']}>◆</i>open question</span>
      <span><i className={s['fg-prop']}>+</i>only proposed</span>
      </div>
      <div><b>Names</b>
      <span><i className={cx(s, 'lx-dm', 'dm-ok')}>✓</i>says approved</span>
      <span><i className={cx(s, 'lx-dm', 'dm-design')}>◦</i>design only</span>
      <span><i className={cx(s, 'lx-dm', 'dm-draft')}>D</i>draft</span>
      <span><i className={cx(s, 'lx-dm', 'dm-prop')}>P</i>proposal</span>
      <span><i className={cx(s, 'lx-dm', 'dm-other')}>?</i>other status</span>
      <span><em>italic</em>not in the game data</span>
      </div>
      <div><b>Lines</b>
      <span><i className={k('s-written')} />in the event</span>
      <span><i className={cx(s, 'k', 'ln', 'w')} />first to last event; no square, not in it</span>
      <span><i className={cx(s, 'k', 'ln', 'o')} />after the writing stops</span>
      </div>
    </div>
  );
});
