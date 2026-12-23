'use client';

/**
 * The plan tooltip: the room's full name, its state, its count with the unit, what it is not, its flags and how to open
 * it. It never stands on the Hall and covers one neighbour at most (`tipPlace.ts`; measured once on show).
 */
import { useLayoutEffect, useRef } from 'react';
import t from './Tip.module.css';
import { DemoTag, Meter } from './bars';
import { ArtImg } from './pictures';
import { variantFor, type ArtResolver } from './symbols';
import type { Level } from './geometry';
import { placeTip, type TipSite } from './tipPlace';
import { startedWords, tally, type RoomSummary } from './summary';
import { sharedNote } from '@/lib/floor/sharedNote';
import type { Change } from './seen';
import type { DemoAgent, RoomFlags } from './types';

export interface PlanTipProps {
  s: RoomSummary;
  groupLabel: string;
  flags?: RoomFlags;
  agent?: DemoAgent;
  level: Level;
  art: ArtResolver;
  site: TipSite;
  change?: Change;
}

export function PlanTip({ s, groupLabel, flags, agent, level, art, site, change }: PlanTipProps) {
  const el = useRef<HTMLDivElement>(null), steps = s.steps?.length ? tally(s.steps) : null;
  useLayoutEffect(() => {
    const tip = el.current;
    if (!tip) return;
    const { x, y } = placeTip({ width: tip.offsetWidth, height: tip.offsetHeight }, site);
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
  }, [site, s]);
  return (
    <div ref={el} className={t.tip} role="tooltip" aria-hidden="true">
      <div className={t.h}>
        <ArtImg art={art} symbol={s.symbol} variant={variantFor(s.state)} />
        <div><b>{s.label}</b><div className={t.st}>{s.honest.glyph} {s.honest.short ?? s.honest.word} {'\u00B7'} {groupLabel} wing</div></div>
      </div>
      {s.value !== undefined && <div className={t.fig}><strong>{s.valueText}</strong>{s.unit}{startedWords(s).map((x) => `, ${x}`)}</div>}
      {change && <div className={t.news}>{change.words}</div>}
      {s.shared && <div className={t.shared}>{sharedNote(s.shared)}</div>}
      {s.state === 'partial' && <div>{'\u25D0'} {s.isNot}</div>}
      {s.state !== 'partial' && s.sub && !startedWords(s).includes(s.sub) && <div>{s.sub}{s.early ? '. One entry only: the count is not coverage' : ''}</div>}
      {s.steps && s.steps.length > 0 && <div className={t.bar}><Meter r={s} /></div>}
      {!!steps?.blocked && <div className={t.bad}>{'\u00D7'} {steps.blocked} of {steps.of} steps not passed by a check or review</div>}
      {!!steps?.waiting && <div>{steps.waiting} not checked yet</div>}
      {flags?.needs && <div className={t.you}>! A problem here needs you</div>}
      {!!flags?.held && <div>{'\u2192'} An agent holds {flags.held} {flags.held === 1 ? 'problem' : 'problems'} here</div>}
      {s.images.length > 0 && <div>{s.images.length} of the game{'\u2019'}s own pictures{level === 'detail' ? '' : ', shown at Detail'}</div>}
      {agent && <div><DemoTag /> {agent.agent}: {agent.task}</div>}
      <div className={t.hint}><kbd className={t.kbd}>Enter</kbd> or click to open the room</div>
    </div>
  );
}
