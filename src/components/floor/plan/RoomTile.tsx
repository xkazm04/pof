'use client';

/**
 * One room on the plan. Its place and size are CSS over the drawn zoom (`--k`); a gesture moves the whole building as
 * one picture, so a tile renders only when its box, its data or its flags change. What it shows is fitted to the box by
 * measure (`planFit.ts`, `detailFit.ts`).
 */
import { memo, useMemo, type CSSProperties } from 'react';
import r from './Room.module.css';
import d from './Detail.module.css';
import { DemoTag } from './bars';
import { ArtImg } from './pictures';
import { DetailContent } from './roomDetail';
import { detailSpec } from './detailFit';
import { PlanContent } from './roomPlan';
import { planSpec, shapeOf } from './planFit';
import { variantFor, type ArtResolver } from './symbols';
import { startedWords, type RoomSummary } from './summary';
import { sharedNote } from '@/lib/floor/sharedNote';
import type { Change } from './seen';
import type { Measure } from './text';
import type { PlacedRoom } from './draft';
import type { RoomBox } from './snapshot';
import type { DemoAgent, RoomFlags } from './types';
import { failingChecks, failsWords } from './broken';

export interface RoomTileProps {
  room: PlacedRoom;
  box: RoomBox;
  measure: Measure;
  groupLabel: string;
  art: ArtResolver;
  img: (path: string) => string;
  flags?: RoomFlags;
  /** What moved here since the owner last opened the room. */
  change?: Change;
  agent?: DemoAgent;
  lensOn: boolean;
  wingOn: boolean;
  /** The attention line points at this room. */
  lit: boolean;
  tabbable: boolean;
  ping: boolean;
  onOpen: (id: string) => void;
  onHover: (id: string | null) => void;
  onFocusRoom: (id: string, visible: boolean) => void;
}

/** The room in one breath for a screen reader: name, wing, figure, state, then what needs attention. */
export function ariaFor(s: RoomSummary, groupLabel: string, flags?: RoomFlags, agent?: DemoAgent, change?: Change): string {
  const say = [`${s.label}, ${groupLabel} wing`];
  if (s.value !== undefined) say.push(`${s.valueText} ${s.unit}`.trim());
  say.push(...startedWords(s));
  const damage = s.area.damage, fails = failingChecks(s).length;
  say.push(s.state === 'partial' ? (damage ? 'Partial' : `Partial: ${s.isNot}`) : s.honest.short ?? s.honest.word);
  if (damage) say.push(damage);
  if (s.shared) say.push(sharedNote(s.shared));
  if (change) say.push(change.words);
  if (s.state !== 'partial' && s.sub && !(damage && !s.value) && !startedWords(s).includes(s.sub)) say.push(s.sub);
  if (fails && !say.some((x) => /checks? fails?\b/.test(x))) say.push(failsWords(fails));
  if (flags?.needs) say.push('A problem here needs you');
  if (flags?.held) say.push(`An agent holds ${flags.held} ${flags.held === 1 ? 'problem' : 'problems'} here`);
  if (agent) say.push(`Demo agent on it: ${agent.agent}, ${agent.role}, invented`);
  return `${say.map((x) => x.replace(/[.\s]+$/, '')).join('. ')}.`;
}

function RoomTileImpl(p: RoomTileProps) {
  const { room, box, agent, img, measure, flags, change } = p, { s } = room;
  const shape = shapeOf(room.w, room.h), detail = box.detail;
  const plan = useMemo(() => (detail ? null : planSpec(s, room, box.W, box.H, flags, measure)), [detail, s, room, box, flags, measure]);
  const deep = useMemo(() => (detail ? detailSpec(s, box.W, box.H, flags, measure) : null), [detail, s, box, flags, measure]);
  const style = { '--x': room.x, '--y': room.y, '--w': room.w, '--h': room.h } as CSSProperties;
  return (
    <button type="button" className={r.room} style={style} data-id={s.id} data-wing={s.group} data-role={shape === 'big' ? 'l0-room-large' : 'l0-room-tile'}
      data-state={s.state} data-shape={detail ? 'detail' : plan?.shape} data-solo={(plan?.shape === 'big' && !plan.body) || undefined}
      data-bar={plan?.bar || undefined} data-side={plan?.side?.at} data-lens-on={p.lensOn || undefined} data-wing-on={p.wingOn || undefined} data-lit={p.lit || undefined} data-needs={flags?.needs || undefined} data-damaged={plan?.notes.some((n) => n.kind === 'damage') || undefined}
      data-busy={agent ? true : undefined} data-ping={p.ping || undefined} tabIndex={p.tabbable ? 0 : -1} aria-label={ariaFor(s, p.groupLabel, flags, agent, change)}
      onClick={() => p.onOpen(s.id)} onPointerEnter={() => p.onHover(s.id)} onPointerLeave={() => p.onHover(null)}
      onFocus={(e) => p.onFocusRoom(s.id, e.currentTarget.matches(':focus-visible'))} onBlur={() => p.onHover(null)}>
      <span className={`${r.card} ${detail ? d.card : ''}`} data-role="l0-room-card">
        {plan && plan.art.w > 0 && (
          <span className={r.art} data-role="l0-room-symbol" style={{ width: plan.art.w, height: plan.art.h }}><ArtImg art={p.art} symbol={s.symbol} variant={variantFor(s.state)} /></span>
        )}
        {plan && <PlanContent s={s} spec={plan} img={img} />}
        {deep && <DetailContent s={s} wing={p.groupLabel} spec={deep} img={img} />}
      </span>
      {!!plan?.marks?.length && (
        <span className={r.broken} aria-hidden="true">{plan.marks.map((k) => <i key={k} data-kind={k}>{k === 'fails' ? '\u00D7' : '\u25B3'}</i>)}</span>
      )}
      {change && !agent && <span className={r.news} data-dot={!change.more || undefined} aria-hidden="true">{change.more ? `+${change.more}` : ''}</span>}
      {agent && (
        <span className={r.agentTok} style={{ '--p': `${Math.min(92, 20 + agent.minutes * 2)}%` } as CSSProperties}>
          <span className={r.av}><ArtImg art={p.art} symbol="agent" /></span><DemoTag />
        </span>
      )}
    </button>
  );
}

export const RoomTile = memo(RoomTileImpl);
