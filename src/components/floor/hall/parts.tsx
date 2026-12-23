/**
 * Small parts every matter shares (prototype `hall.js` `question`, `pickBtn`, `badges`, `related`, `marks`), plus the
 * props each matter receives from `HallApp`.
 */
import type { ReactNode } from 'react';
import type { Docket, Entry, Variant } from './docket';
import type { Draft } from './reply';
import { Icon } from './Icon';
import { VARIANT_VERDICT } from '@/lib/floor/states';
import { Tooltip } from '@/components/ui/Tooltip';
import hall from './HallApp.module.css';
import work from './Work.module.css';
import ui from './ui.module.css';

/** One clock for every clip of a round: the shared scrubber and Play together drive it. */
export interface ClipClock {
  t: number; playing: boolean; seek: (t: number) => void; toggle: (force?: boolean) => void;
  /** The `ClipPlayer` sync group: one object while nothing changes, so playing clips are never re-seeked. */
  group: { t: number; playing: boolean; onSeek: (t: number) => void; onPlay: (playing: boolean) => void };
}

export interface MatterProps {
  e: Entry;
  d: Docket;
  q: Draft;
  /** The session already recorded a write for this matter (its words), so it is read, not answered. */
  recorded?: string;
  /** What did not work beside the last write on this matter. */
  warning?: string;
  update: (patch: Partial<Draft>) => void;
  /** `w` = the CSS width a thumbnail is drawn at; leave it out for the full picture. */
  media: (path: string, w?: number) => string;
  art: (key: string) => string;
  pick: (id: string) => void;
  jump: (id: string) => void;
  openRoom: (room: string, kind?: string, key?: string) => void;
  compare: (focusId?: string, pair?: boolean) => void;
  record: () => void;
  brief: () => void;
  edit: (variantId?: string) => void;
  clips: ClipClock;
  /** The take playing (casting), and a play request by take id. */
  listening: string;
  onListen: (id: string) => void;
  play: (id: string) => void;
}

export function Question({ title, aside, lede }: { title: string; aside?: ReactNode; lede?: ReactNode }) {
  return (
    <>
      <div className={work.qt}>
        <h2 id="hall-question" tabIndex={-1} data-role="hall-question" className={hall.title}>{title}</h2>
        {aside}
      </div>
      {lede ? <div className={work.lede}>{lede}</div> : null}
    </>
  );
}

export function PickButton({ id, n, caption = 'Choose', pressed, onPick, label, className = '' }: {
  id: string; n: number; caption?: string; pressed: boolean; onPick: (id: string) => void; label: string; className?: string;
}) {
  return (
    <button type="button" className={`${ui.btn} ${ui.pick} ${className}`} aria-pressed={pressed} aria-label={`${caption} ${label}`} data-pick={id}
      onClick={(ev) => { ev.stopPropagation(); onPick(id); }}>
      <kbd>{n}</kbd> <span>{pressed ? 'Selected' : caption}</span>
    </button>
  );
}

export function Tag({ children, tone }: { children: ReactNode; tone?: 'danger' | 'attn' | 'success' | 'fresh' }) {
  return <span className={`${ui.tag} ${tone ? ui[tone] : ''}`}>{children}</span>;
}

export function Badges({ v, className = '' }: { v: Variant; className?: string }) {
  return (
    <div className={`${ui.badges} ${className}`}>
      {v.picked ? <Tag tone="success"><Icon name="check" size={14} /> Recorded pick</Tag>
        : v.verdict !== 'none' ? <Tag>{VARIANT_VERDICT[v.verdict].glyph} {VARIANT_VERDICT[v.verdict].word}</Tag> : null}
      {v.recommended ? <Tag tone="attn"><Icon name="star" size={13} /> Recommended</Tag> : null}
      {v.seat ? <Tag>{v.seat}</Tag> : null}
    </div>
  );
}

export function Related({ label, items, done, onJump }: { label: string; items: (Entry | undefined)[]; done?: string; onJump: (id: string) => void }) {
  const list = items.filter((x): x is Entry => !!x);
  if (!list.length) return null;
  return (
    <div className={ui.related}>
      <div className={ui.label}>{label}</div>
      {list.map((x) => (
        <button key={x.id} type="button" className={`${ui.btn} ${ui.rel}`} onClick={() => onJump(x.id)}>
          <span>{x.name}</span><Tag>{done ?? x.state}</Tag><Icon name="right" size={14} />
        </button>
      ))}
    </div>
  );
}

/** Keep / drop / note marks on a variant (a draft until a submit carries them). A recorded mark shows pressed; pressing it again takes it back. */
export function Marks({ v, q, update, edit }: { v: Variant; q: Draft; update: MatterProps['update']; edit: MatterProps['edit'] }) {
  const now = q.marks[v.id] ?? v.verdict;
  const toggle = (k: 'keep' | 'drop') => {
    const marks = { ...q.marks }, next = now === k ? 'none' : k;
    // Back to what is recorded is no change: nothing to send.
    if (next === v.verdict) delete marks[v.id]; else marks[v.id] = next;
    update({ marks, ...(next === 'drop' && q.pick === v.id ? { pick: '' } : {}) });
  };
  return (
    <>
      <Tooltip content={`Keep ${v.ref}`}><button type="button" className={`${ui.btn} ${ui.sq}`} aria-pressed={now === 'keep'} aria-label={`Keep ${v.ref}`} onClick={() => toggle('keep')}><Icon name="keep" size={16} /></button></Tooltip>
      <Tooltip content={`Drop ${v.ref}`}><button type="button" className={`${ui.btn} ${ui.sq}`} aria-pressed={now === 'drop'} aria-label={`Drop ${v.ref}`} onClick={() => toggle('drop')}><Icon name="drop" size={16} /></button></Tooltip>
      <Tooltip content={`Note on ${v.ref}`}><button type="button" className={`${ui.btn} ${ui.sq}`} aria-pressed={!!q.notes[v.id]} aria-label={`Note on ${v.ref}`} onClick={() => edit(v.id)}><Icon name="note" size={16} /></button></Tooltip>
    </>
  );
}

/** Operations attached to a decision (its conflict, its inbox items, its gates). */
export const siblingsOf = (d: Docket, e: Entry) => d.ops.filter((o) => o.linkedId === e.id || o.otherId === e.id);
