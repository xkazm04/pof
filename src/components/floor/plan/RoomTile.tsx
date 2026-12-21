'use client';

/**
 * One room on the plan (prototype `app.js` `makeRoom` / `renderRoom`). Its place and size follow the world's view
 * variables in CSS; its content is rebuilt only when its box key changes (level, tier, shape, size class): never per
 * frame (Q0 risk 4).
 */
import { memo, useMemo, type CSSProperties } from 'react';
import r from './Room.module.css';
import d from './Detail.module.css';
import { DemoTag } from './bars';
import { ArtImg } from './pictures';
import { detailContent } from './roomDetail';
import { planContent } from './roomPlan';
import { variantFor, type ArtResolver } from './symbols';
import type { PlacedRoom } from './draft';
import type { Shape } from './geometry';
import type { DemoAgent, RoomFlags } from './types';
import type { RoomSummary } from './summary';

export interface RoomBox { W: number; H: number; tier: 0 | 1 | 2 | 3; shape: Shape; key: string }

export interface RoomTileProps {
  room: PlacedRoom;
  box: RoomBox;
  groupLabel: string;
  art: ArtResolver;
  img: (path: string) => string;
  flags?: RoomFlags;
  agent?: DemoAgent;
  lensOn: boolean;
  wingOn: boolean;
  tabbable: boolean;
  /** Where the room drafts in from (toward the Hall) and when. */
  draft: { dx: number; dy: number; delay: number };
  levelIn: boolean;
  ping: boolean;
  onOpen: (id: string) => void;
  onHover: (id: string | null) => void;
  onFocusRoom: (id: string, visible: boolean) => void;
}

export function ariaFor(s: RoomSummary, groupLabel: string, agent?: DemoAgent): string {
  let t = `${s.label}, ${groupLabel} wing. ${s.honest.word}. `;
  if (s.value !== undefined) t += `${s.valueText} ${s.unit}. `;
  if (s.state === 'partial') t += `Partial: ${s.isNot}. `;
  else if (s.sub) t += `${s.sub}. `;
  if (s.blocked) t += `${s.blocked} blocked steps. `;
  if (s.images.length) t += `${s.images.length} of the game\u2019s own pictures. `;
  t += 'Press Enter to open.';
  if (agent) t += ` Demo agent on it: ${agent.agent}, ${agent.role}, invented.`;
  return t;
}

function RoomTileImpl(p: RoomTileProps) {
  const { room, box, agent, img } = p;
  const s = room.s;
  const c = useMemo(() => {
    const ctx = { s, W: box.W, H: box.H, tier: box.tier, shape: box.shape, agent, img };
    return box.shape === 'detail' ? detailContent(ctx) : planContent(ctx);
  }, [s, box, agent, img]);
  const detail = box.shape === 'detail';
  const style = {
    '--x': room.x, '--y': room.y, '--w': room.w, '--h': room.h,
    '--dx': `${p.draft.dx}px`, '--dy': `${p.draft.dy}px`, '--d': `${p.draft.delay}ms`,
    ...(c.art ? { '--art': `${c.art}px` } : {}),
  } as CSSProperties;
  return (
    <button type="button" className={r.room} style={style} data-id={s.id} data-wing={s.group}
      data-role={box.shape === 'big' ? 'l0-room-large' : 'l0-room-tile'}
      data-state={s.state} data-shape={box.shape} data-tier={box.tier}
      data-compact={(box.H < 92 && !detail) || undefined} data-nobody={c.nobody || undefined}
      data-lens-on={p.lensOn || undefined} data-wing-on={p.wingOn || undefined} data-busy={agent ? true : undefined}
      data-ping={p.ping || undefined}
      tabIndex={p.tabbable ? 0 : -1} aria-label={ariaFor(s, p.groupLabel, agent)}
      onClick={() => p.onOpen(s.id)}
      onPointerEnter={() => p.onHover(s.id)} onPointerLeave={() => p.onHover(null)}
      onFocus={(e) => p.onFocusRoom(s.id, e.currentTarget.matches(':focus-visible'))} onBlur={() => p.onHover(null)}>
      <span className={`${r.card} ${detail ? d.card : ''} ${detail && p.levelIn ? d.in : ''}`} data-role="l0-room-card">
        {!detail && <span className={r.art} data-role="l0-room-symbol"><ArtImg art={p.art} symbol={s.symbol} variant={variantFor(s.state)} /></span>}
        <span className={`${r.text} ${detail ? d.text : ''}`}>{c.text}</span>
        {c.body && <span className={`${r.body} ${detail ? d.body : ''}`} data-role={detail ? 'l0-room-detail' : undefined}>{c.body}</span>}
        {c.rail && <span className={`${r.rail} ${detail ? d.rail : ''}`}>{c.rail}</span>}
        {c.badge}{c.glyph}
      </span>
      {p.flags?.needs && <span className={r.needs} aria-hidden="true"><i>!</i>needs you</span>}
      {agent && (
        <span className={r.agentTok} style={{ '--p': `${Math.min(92, 20 + agent.minutes * 2)}%` } as CSSProperties}>
          <span className={r.av}><ArtImg art={p.art} symbol="agent" /></span><DemoTag />
        </span>
      )}
    </button>
  );
}

export const RoomTile = memo(RoomTileImpl);
