'use client';

/**
 * The plan tooltip (prototype `app.js` `showTip`): the room's state, figure, what it is not, its flags and how to open
 * it. Placed beside the room, flipped or dropped below when it would leave the stage (measured once on show).
 */
import { useLayoutEffect, useRef } from 'react';
import t from './Tip.module.css';
import { DemoTag } from './bars';
import { ArtImg } from './pictures';
import { variantFor, type ArtResolver } from './symbols';
import type { Rect, Size, Level } from './geometry';
import type { RoomSummary } from './summary';
import type { DemoAgent, RoomFlags } from './types';

export interface PlanTipProps {
  s: RoomSummary;
  groupLabel: string;
  flags?: RoomFlags;
  agent?: DemoAgent;
  level: Level;
  art: ArtResolver;
  anchor: Rect;
  stage: Size;
}

export function PlanTip({ s, groupLabel, flags, agent, level, art, anchor, stage }: PlanTipProps) {
  const el = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const tip = el.current;
    if (!tip) return;
    const tw = tip.offsetWidth, th = tip.offsetHeight;
    let x = anchor.x + anchor.w + 12, y = anchor.y;
    if (x + tw > stage.width - 10) x = anchor.x - tw - 12;
    if (x < 10) { x = Math.max(10, Math.min(stage.width - tw - 10, anchor.x)); y = anchor.y + anchor.h + 10; }
    y = Math.max(10, Math.min(stage.height - th - 14, y));
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
  }, [anchor, stage, s]);
  return (
    <div ref={el} className={t.tip} role="tooltip">
      <div className={t.h}>
        <ArtImg art={art} symbol={s.symbol} variant={variantFor(s.state)} />
        <div><b>{s.label}</b><div className={t.st}>{s.honest.glyph} {s.honest.word} {'\u00B7'} {groupLabel} wing</div></div>
      </div>
      {s.value !== undefined && <div className={t.fig}><strong>{s.valueText}</strong>{s.unit}</div>}
      {s.state === 'partial' ? <div>{'\u25D0'} {s.isNot}</div> : <div>{s.sub}{s.early ? ' \u00B7 early pipeline, the count is not coverage' : ''}</div>}
      {s.blocked > 0 && <div className={t.bad}>{'\u00D7'} {s.blocked} blocked steps{s.waiting ? ` \u00B7 \u2504 ${s.waiting} waiting` : ''}</div>}
      {flags?.needs && <div className={t.you}>! A problem here needs you</div>}
      {!!flags?.held && <div>{'\u2192'} An agent holds {flags.held} {flags.held === 1 ? 'problem' : 'problems'} here</div>}
      {s.images.length > 0 && <div>{s.images.length} of the game{'\u2019'}s own pictures{level === 'detail' ? '' : ', shown at Detail'}</div>}
      {agent && <div><DemoTag /> {agent.agent}: {agent.task}</div>}
      <div className={t.hint}><kbd className={t.kbd}>Enter</kbd> or click to open the room</div>
    </div>
  );
}
