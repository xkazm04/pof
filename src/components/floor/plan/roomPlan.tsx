/**
 * Draws a room at the Plan zoom from its fitted spec (`planFit.ts`): every line is drawn as it was measured, one element
 * per line, so the browser neither wraps nor cuts a word.
 */
import type { ReactNode } from 'react';
import r from './Room.module.css';
import { Meter, Pips } from './bars';
import { GameImg } from './pictures';
import { PLAN, NEEDS, type Body, type Note, type PlanSpec } from './planFit';
import type { RoomSummary } from './summary';

/** One element per measured line; the space at a line's end keeps the words apart for copy, find and screen readers. */
export const Lines = ({ t }: { t: readonly string[] }) => <>{t.map((l, i) => <span key={i} className={r.ln}>{i < t.length - 1 ? `${l} ` : l}</span>)}</>;

export function NoteView({ n, glyph }: { n: Note; glyph: string }) {
  if (n.kind === 'needs') return <span className={r.you}><i aria-hidden="true">!</i>{NEEDS}</span>;
  if (n.kind === 'partial') return <span className={r.isnot}><i aria-hidden="true">{glyph}</i><span><Lines t={n.lines} /></span></span>;
  if (n.kind === 'state') return <span className={r.word}><i aria-hidden="true">{glyph}</i>{n.lines[0]}</span>;
  if (n.kind === 'blocked') return <span className={r.word}><i className={r.x} aria-hidden="true">{'\u00D7'}</i>{n.lines[0]}</span>;
  return <span className={r.sub}><Lines t={n.lines} /></span>;
}

export function Figure({ f }: { f: NonNullable<PlanSpec['fig']> }) {
  return (
    <span className={r.fig} data-stack={f.stacked || undefined} style={{ height: f.px + (f.stacked ? 18 : 2) }}>
      <b style={{ fontSize: f.px }}>{f.num}</b>{f.unit && <em>{f.unit}</em>}
    </span>
  );
}

export function ActBars({ s, labels, counts }: { s: RoomSummary; labels: readonly string[] | null; counts?: boolean }) {
  const acts = s.perAct ?? [], max = Math.max(...acts.map((x) => x.beats)) || 1;
  return (
    <span className={r.acts}>
      {acts.map((a, i) => {
        const beats = a.beats || 1, done = a.byState.done ?? 0, part = a.byState.partial ?? 0;
        return (
          <span key={a.id} title={`${a.label}: ${done} built, ${part} in progress, ${a.byState.todo ?? 0} to do`}>
            <span className={r.col}>
              <i style={{ height: `${((100 * a.beats) / max).toFixed(1)}%` }}>
                <b style={{ height: `${((100 * done) / beats).toFixed(1)}%` }} />
                <u style={{ bottom: `${((100 * done) / beats).toFixed(1)}%`, height: `${((100 * part) / beats).toFixed(1)}%` }} />
              </i>
            </span>
            {labels && <small>{labels[i]}</small>}
            {counts && <small><b>{done}</b>/{a.beats}</small>}
          </span>
        );
      })}
    </span>
  );
}

function BodyView({ s, b, width, img }: { s: RoomSummary; b: Body; width: number; img: (p: string) => string }): ReactNode {
  if (b.kind === 'steps') {
    return (
      <span className={r.steps}>
        <span className={r.stepWords}>{b.words.map((w, i) => <span key={w} data-k={i ? (/blocked/.test(w) ? 'b' : 'w') : 'p'}>{w}</span>)}</span>
        <Pips steps={s.steps ?? []} width={width} height={b.h} />
      </span>
    );
  }
  if (b.kind === 'acts') return <span style={{ height: b.h, display: 'block' }}><ActBars s={s} labels={b.labels} /></span>;
  if (b.kind === 'targets') {
    return <span className={r.rows}>{b.rows.map((x) => <span key={x.k}><span>{x.k}</span><em data-s={x.ok ? 'p' : 'b'}>{x.v}</em></span>)}</span>;
  }
  return (
    <>
      {b.head && <span className={r.real}>The game{'\u2019'}s own pictures</span>}
      <span className={r.thumbs} style={{ gridTemplateColumns: `repeat(${b.cols}, ${b.size}px)`, gridAutoRows: b.size }}>
        {s.images.slice(0, b.show).map((im, i) => <span key={`${im.path}-${i}`}><GameImg src={img(im.path)} alt="" vacantClass={r.vacant} /></span>)}
        {b.more > 0 && <span className={r.more}>+{b.more}</span>}
      </span>
    </>
  );
}

/** Everything on the card but the symbol. */
export function PlanContent({ s, spec, W, img }: { s: RoomSummary; spec: PlanSpec; W: number; img: (p: string) => string }) {
  const g = s.honest.glyph;
  return (
    <>
      <span className={r.text}>
        <span className={r.name} data-role="l0-room-name" style={{ fontSize: spec.name.px, lineHeight: `${spec.name.lh}px` }}><Lines t={spec.name.lines} /></span>
        {spec.fig && <Figure f={spec.fig} />}
        {spec.notes.map((n) => <NoteView key={n.kind} n={n} glyph={g} />)}
      </span>
      {spec.body && <span className={r.body}><BodyView s={s} b={spec.body} width={W - 2 * PLAN.padX} img={img} /></span>}
      {spec.bar && <span className={r.bar}><Meter r={s} /></span>}
      {spec.badge && <span className={r.badge}>{spec.badge}</span>}
      {spec.mark ? <span className={r.mark} aria-hidden="true">!</span> : spec.glyph && <span className={r.glyph} aria-hidden="true">{g}</span>}
    </>
  );
}
