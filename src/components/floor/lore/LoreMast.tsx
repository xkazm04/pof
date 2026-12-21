/**
 * The Stripboard's slim mast: the room's identity and three gauges (cast, places, timeline). A facet gauge stacks
 * written / started / missing inside an inked frame and draws unknown apart, dotted: unknown is never missing.
 */
import { useState } from 'react';
import type { Board, Tally } from './model';
import { Icon } from './Icon';
import { cx } from './select';
import s from './LoreBoard.module.css';

interface GaugeProps { label: string; sub: string; t: Tally; jump: string; onJump: (sec: string) => void; onMissing: (sec: string) => void }

function Gauge({ label, sub, t, jump, onJump, onMissing }: GaugeProps) {
  const measured = t.done + t.partial + t.missing;
  return (
    <div className={s['lx-g']} data-gauge={jump}>
      <button type="button" className={s['lx-gt']} onClick={() => onJump(jump)}><b>{label}</b><span>{sub}</span></button>
      <div className={s['lx-gb']} role="img" aria-label={`${label}: ${t.done} written, ${t.partial} started, ${t.missing} missing, ${t.unknown} unknown`}>
        <span className={s['lx-gm']} style={{ flex: measured }}>
          <i className={s['g-done']} style={{ flex: t.done }} />
          <i className={s['g-partial']} style={{ flex: t.partial }} />
          <i className={s['g-missing']} style={{ flex: t.missing }} />
        </span>
        {t.unknown > 0 && <span className={s['lx-gu']} style={{ flex: t.unknown }} data-unknown={t.unknown} />}
      </div>
      <div className={s['lx-gn']}>
        <span><b>{t.done}</b> written</span>
        <span><b>{t.partial}</b> started</span>
        <button type="button" onClick={() => onMissing(jump)}><b className={s.m}>{t.missing}</b> missing</button>
        <span className={s.u}><b>{t.unknown}</b> unknown</span>
      </div>
    </div>
  );
}

function TimelineGauge({ b, onJump }: { b: Board; onJump: (sec: string) => void }) {
  const t = b.tally.tl;
  return (
    <div className={s['lx-g']} data-gauge="timeline">
      <button type="button" className={s['lx-gt']} onClick={() => onJump('top')}><b>Timeline</b><span>{b.ev.length} events · {b.runs.length} stretches</span></button>
      <div className={s['lx-gb']} role="img" aria-label={`Timeline: ${t.written} events with scene text, ${t.outlined} outline only, ${t.missing} missing`}>
        <span className={s['lx-gm']} style={{ flex: 1 }}>
          {b.ev.map((x) => <i key={x.id} className={s[`g-${x.state}`]} style={{ flex: 1 }} />)}
        </span>
      </div>
      <div className={s['lx-gn']}>
        <span><b>{t.written}</b> scene</span>
        <span><b>{t.outlined}</b> outline</span>
        <span><b className={s.m}>{t.missing}</b> missing</span>
        {b.ink >= 0 && <span>ink stops at #{b.ev[b.ink].order}</span>}
      </div>
    </div>
  );
}

export interface LoreMastProps { b: Board; heroSrc: string; onJump: (sec: string) => void; onMissing: (sec: string) => void; onSources: () => void }

export function LoreMast({ b, heroSrc, onJump, onMissing, onSources }: LoreMastProps) {
  const [noArt, setNoArt] = useState(false);
  const ch = b.lore.counts.characters, pl = b.lore.counts.places;
  return (
    <header className={s['lx-mast']}>
      <div className={s['lx-id']}>
        <div className={s['lx-hero']}>
          {!noArt && (
            // A theme's drawn symbol, served as-is (the art sets are webp files; next/image would re-encode them).
            // eslint-disable-next-line @next/next/no-img-element
            <img src={heroSrc} alt="" onError={() => setNoArt(true)} />
          )}
        </div>
        <div className={s['lx-idt']}>
          <div className={s['lx-eye']}><i />Story wing · measured from the game’s documents</div>
          <h1 tabIndex={-1}>Codex / lore</h1>
          <button type="button" className={s['lx-src']} onClick={onSources}><Icon name="info" size={14} />{b.lore.sources.length} source files · how it is measured</button>
        </div>
      </div>
      <div className={s['lx-gauges']} data-role="lore-gauges">
        <Gauge label="Cast" sub={`${ch.total} characters · ${ch.documentOnly} only in documents`} t={b.tally.cast} jump="cast" onJump={onJump} onMissing={onMissing} />
        <Gauge label="Places" sub={`${pl.total} places · ${pl.documentOnly} only in documents`} t={b.tally.places} jump="places" onJump={onJump} onMissing={onMissing} />
        <TimelineGauge b={b} onJump={onJump} />
      </div>
    </header>
  );
}

export function LoreLegend() {
  const k = (...n: string[]) => cx(s, 'k', ...n);
  return (
    <div className={s['lx-legend']} aria-label="Key">
      <b>Facets</b>
      <span><i className={k('f-done')} />written</span>
      <span><i className={k('f-partial')} />started</span>
      <span><i className={k('f-missing')} />missing</span>
      <span><i className={k('f-unknown')} />unknown, no slot</span>
      <span><i className={k('f-done', 'f-prop')} />from a proposal</span>
      <b>Names</b>
      <span><i className={cx(s, 'lx-dm', 'dm-ok')}>✓</i>approved</span>
      <span><i className={cx(s, 'lx-dm', 'dm-prop')}>P</i>proposal</span>
      <span><i className={cx(s, 'lx-dm', 'dm-draft')}>D</i>draft</span>
      <span><em>italic</em>&nbsp;documents only</span>
      <b>Story</b>
      <span><i className={k('s-written')} />written scene</span>
      <span><i className={k('s-outlined')} />outline</span>
      <span><i className={k('pay')} />payoff</span>
    </div>
  );
}
