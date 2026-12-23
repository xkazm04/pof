/**
 * The room's mast (the prototype's `room.js` `mast`): the symbol, the wing eyebrow with the room's honesty word, the
 * title, the headline figures in the room's own words, the Source link, and on the right either the coverage strip
 * (a measured collection) or the room's summary figures (economy KPIs, a decision marker, card states, facts).
 */
import { Fragment, type ReactNode } from 'react';
import { ArtImg } from '../parts/ArtImg';
import { Icon } from '../parts/Icon';
import s from './mast.module.css';

export interface Figure { n: string; of?: string; label: string }

export function Figures({ items }: { items: readonly Figure[] | string }) {
  if (typeof items === 'string') return <div className={s.figures}>{items}</div>;
  return (
    <div className={s.figures}>
      {items.map((f, i) => (
        <Fragment key={`${f.label}-${i}`}>
          {i > 0 && <i aria-hidden="true" />}
          <b>{f.n}{f.of && <em>{f.of}</em>}</b>{` ${f.label}`}
        </Fragment>
      ))}
    </div>
  );
}

export interface RoomMastProps {
  group: string | null;
  eyebrow: string;
  title: string;
  symbol: { src: string; fallback?: string } | null;
  figures: ReactNode;
  sourceLabel: string;
  onSource: () => void;
  /** The strip, or the summary of a room without a measured collection. */
  side: ReactNode;
  /** No measured collection: the mast reads as a report head. */
  report?: boolean;
}

export function RoomMast({ group, eyebrow, title, symbol, figures, sourceLabel, onSource, side, report }: RoomMastProps) {
  return (
    <header className={s.mast} data-wing={group ?? undefined} data-report={report ? '' : undefined} data-role="l1-mast">
      <div className={s.identity}>
        <div className={s.hero} data-room-hero="">
          {symbol && <ArtImg src={symbol.src} fallback={symbol.fallback} />}
        </div>
        <div className={s.idtext}>
          <div className={s.eyebrow}><i />{eyebrow}</div>
          <h1 className={title.length > 17 ? `${s.title} ${s.long}` : s.title} tabIndex={-1}>{title}</h1>
          <div className={s.standing}>
            {figures}
            <button type="button" className={s.dataLink} onClick={onSource}>
              <Icon name="info" size={14} />
              {sourceLabel}
            </button>
          </div>
        </div>
      </div>
      {side}
    </header>
  );
}

/** The right side of a mast without a strip: KPI buttons, or plain figures (the prototype's `kpis`, `eco-kpis`). */
export function MastKpis({ items, picked, onPick }: { items: readonly { key: string; n: string; of?: string; label: ReactNode }[]; picked?: string; onPick?: (key: string) => void }) {
  return (
    <div className={s.kpis}>
      {items.map((k) => onPick ? (
        <button key={k.key} type="button" aria-pressed={k.key === picked} onClick={() => onPick(k.key)}><b>{k.n}{k.of && <em>{k.of}</em>}</b>{k.label}</button>
      ) : (
        <div key={k.key}><b>{k.n}{k.of && <em>{k.of}</em>}</b><span>{k.label}</span></div>
      ))}
    </div>
  );
}

/** An unmeasured room's mast side: it holds a design record, not a count. */
export function DecisionMarker({ text }: { text: string }) {
  return (
    <div className={s.marker}>
      <Icon name="book" size={26} />
      <div><b>Design record</b><span>{text}</span></div>
    </div>
  );
}
