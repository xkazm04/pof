'use client';

/**
 * The plan tooltip: the room's full name, its state, its count with the unit, what it is not, its flags and how to open
 * it. It never stands on the Hall and covers one neighbour at most (`tipPlace.ts`; measured once on show).
 */
import { useLayoutEffect, useRef } from 'react';
import t from './Tip.module.css';
import { DemoTag } from './bars';
import { ArtImg } from './pictures';
import { variantFor, type ArtResolver } from './symbols';
import type { Level } from './geometry';
import { placeTip, type TipSite } from './tipPlace';
import { startedWords, type RoomSummary } from './summary';
import { sharedNote } from '@/lib/floor/sharedNote';
import type { Change } from './seen';
import type { DemoAgent, RoomFlags } from './types';
import type { Problem } from './blockers';
import { failingChecks } from './broken';

export interface PlanTipProps {
  s: RoomSummary;
  groupLabel: string;
  flags?: RoomFlags;
  /** The room's recorded problems, the owner's first. */
  problems?: readonly Problem[];
  agent?: DemoAgent;
  level: Level;
  art: ArtResolver;
  site: TipSite;
  change?: Change;
}

/** "open 12 days"; nothing when the recorded date does not read. */
function openFor(openedAt: string): string {
  const days = Math.floor((Date.now() - new Date(openedAt).getTime()) / 86_400_000);
  return Number.isFinite(days) ? days < 1 ? 'opened today' : `open ${days} ${days === 1 ? 'day' : 'days'}` : '';
}

export function PlanTip({ s, groupLabel, flags, problems = [], agent, level, art, site, change }: PlanTipProps) {
  const el = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const tip = el.current;
    if (!tip) return;
    const { x, y } = placeTip({ width: tip.offsetWidth, height: tip.offsetHeight }, site);
    tip.style.left = `${x}px`;
    tip.style.top = `${y}px`;
  }, [site, s]);
  const damage = s.area.damage, fails = failingChecks(s);
  return (
    <div ref={el} className={t.tip} role="tooltip" aria-hidden="true">
      <div className={t.h}>
        <ArtImg art={art} symbol={s.symbol} variant={variantFor(s.state)} />
        <div><b>{s.label}</b><div className={t.st}>{s.honest.glyph} {s.honest.short ?? s.honest.word} {'\u00B7'} {groupLabel} wing</div></div>
      </div>
      {s.value !== undefined && <div className={t.fig}><strong>{s.valueText}</strong>{s.unit}{startedWords(s).map((x) => `, ${x}`)}</div>}
      {change && <div className={t.news}>{change.words}</div>}
      {s.shared && <div className={t.shared}>{sharedNote(s.shared)}</div>}
      {damage && <div className={`${t.bad} ${t.clamp}`}>{'\u25B3'} {damage}</div>}
      {fails.names.slice(0, 2).map((x, i) => <div key={`${i}:${x}`} className={t.bad}>{'\u00D7'} {x} fails</div>)}
      {fails.count > 2 && <div className={t.bad}>and {fails.count - 2} more failing</div>}
      {s.state === 'partial' && !damage && <div>{'\u25D0'} {s.isNot}</div>}
      {s.state !== 'partial' && s.sub && !(damage && !s.value) && !startedWords(s).includes(s.sub) && <div>{s.sub}{s.early ? '. One entry only: the count is not coverage' : ''}</div>}
      {problems.slice(0, 2).map((x) => (
        <div key={x.id} className={t.problem}>
          <div className={`${x.asks ? t.you : ''} ${t.clamp}`}>{x.asks ? '!' : '\u2192'} {x.title}</div>
          <div className={t.who}>{[openFor(x.openedAt), x.who].filter(Boolean).join(' \u00B7 ')}</div>
        </div>
      ))}
      {problems.length > 2 && <div>and {problems.length - 2} more {problems.length === 3 ? 'problem' : 'problems'} here</div>}
      {!problems.length && flags?.needs && <div className={t.you}>! A problem here needs you</div>}
      {!problems.length && !!flags?.held && <div>{'\u2192'} An agent holds {flags.held} {flags.held === 1 ? 'problem' : 'problems'} here</div>}
      {s.images.length > 0 && <div>{s.images.length} of the game{'\u2019'}s own pictures{level === 'detail' ? '' : ', shown at Detail'}</div>}
      {agent && <div><DemoTag /> {agent.agent}: {agent.task}</div>}
      <div className={t.hint}><kbd className={t.kbd}>Enter</kbd> or click to open the room</div>
    </div>
  );
}
