'use client';

/**
 * The page header (owner: "C/1's page header"), and the only header on the Floor Plan: the brand and the breadcrumb
 * down to the open record, the game switcher, Find, the game theme switch, This Poof (devices, safe copies) and Add (send a thought,
 * or propose an area).
 */
import { useRef, type ReactNode } from 'react';
import Link from 'next/link';
import h from './Header.module.css';
import { GameSwitch } from './GameSwitch';
import { useHeaderFit } from './useHeaderFit';
import type { HallWaiting } from '../plan/types';
import type { FloorAt } from '@/lib/floor/url';
import { Tooltip } from '@/components/ui/Tooltip';
import { useModKey } from '@/hooks/useModKey';

export interface GameTab {
  id: string;
  title: string;
  /** "Crime action · Godot · 28 areas", or why there is no plan. */
  line: string;
  maturity?: string;
  /** What waits for the owner, as the Hall lists it; absent until it is read. */
  waiting?: HallWaiting;
  /** Its plan is not read and nothing is remembered: the lines stay hidden, so they do not pop in one by one. */
  pending?: boolean;
  hint: string;
}

export interface Crumb {
  wing?: { id: string; label: string };
  room?: { id: string; label: string };
  /** The open record's own name; absent while it loads. */
  item?: string;
  /** The address names a selection inside the room (a lore row), not a page of its own. */
  selection?: boolean;
}

export interface HeaderProps {
  at: FloorAt;
  crumb: Crumb;
  games: readonly GameTab[];
  gameId: string;
  /** `hidden`: the game has no theme of its own, so there is nothing to switch. */
  theme: { available: boolean; on: boolean; label: string; reason: string; hidden?: boolean };
  addOpen: boolean;
  onPlan: () => void;
  onRoom: (room: string) => void;
  onGame: (id: string) => void;
  onFind: () => void;
  onTheme: () => void;
  onAdd: (anchor: DOMRect) => void;
  onThisPoof: () => void;
}

const Sep = () => <span className={h.sep} aria-hidden="true">/</span>;

function Crumbs({ at, crumb, onPlan, onRoom }: Pick<HeaderProps, 'at' | 'crumb' | 'onPlan' | 'onRoom'>) {
  if (at.layer === 'plan') return <><Sep /><span className={h.here} aria-current="page">Floor Plan</span></>;
  const parts: ReactNode[] = [<Sep key="s0" />, <Tooltip key="fp" content={at.layer === 'item' ? 'Back to the floor plan' : 'Back to the floor plan (Esc)'}><button type="button" className={`${h.link} ${h.root}`} onClick={onPlan}>Floor Plan</button></Tooltip>];
  if (at.layer === 'hall') parts.push(<Sep key="s1" />, <span key="h" className={h.here} aria-current="page">The Hall</span>);
  else {
    if (crumb.wing) parts.push(<span key="w" className={h.cw}><Sep /><span className={h.wing} data-wing={crumb.wing.id}><i />{crumb.wing.label}</span></span>);
    const label = crumb.room?.label ?? at.room;
    if (at.layer === 'item' && !crumb.selection) {
      parts.push(<Sep key="s2" />, <Tooltip key="r" content={`Back to ${label}`}><button type="button" className={h.link} aria-label={label} onClick={() => onRoom(at.room)}><span className={h.roomName}>{label}</span></button></Tooltip>);
      if (crumb.item) parts.push(<Sep key="s3" />, <Tooltip key="i" content={crumb.item}><span className={h.here} aria-current="page">{crumb.item}</span></Tooltip>);
    } else parts.push(<Sep key="s2" />, <span key="r" className={h.here} aria-current="page">{label}</span>);
  }
  return <>{parts}</>;
}

const Logo = () => (
  <span className={h.logo} aria-hidden="true">
    <svg viewBox="0 0 32 32" width="28" height="28"><rect width="32" height="32" rx="9" className={h.logoBg} /><path className={h.logoFg} d="M9.5 21.5c-2.3 0-4-1.7-4-3.8 0-2 1.5-3.6 3.5-3.8.5-2.9 3-5 6-5 2.6 0 4.8 1.6 5.6 3.9h.4c2.6 0 4.6 2 4.6 4.4 0 2.4-2 4.3-4.6 4.3z" /><circle className={h.logoFg} cx="25.2" cy="8.2" r="1.6" /><circle className={h.logoFg} cx="21.8" cy="5.6" r="0.9" /></svg>
  </span>
);

export function Header(p: HeaderProps) {
  const ref = useRef<HTMLElement>(null);
  const modKey = useModKey();
  const c = p.crumb;
  useHeaderFit(ref, p.games.some((g) => g.pending), [p.gameId, ...p.games.map((g) => `${g.title}${g.line}${g.waiting?.count ?? ''}`), p.at.layer, c.wing?.label, c.room?.label, c.item, c.selection].join('|'));
  return (
    <header ref={ref} className={h.top} data-role="app-header">
      <div className={h.brand} data-part="brand">
        <Logo />
        <span className={h.wordmark}>poof</span>
        <nav className={h.crumbs} data-part="crumbs" aria-label="Breadcrumb"><Crumbs at={p.at} crumb={p.crumb} onPlan={p.onPlan} onRoom={p.onRoom} /></nav>
      </div>
      <GameSwitch games={p.games} gameId={p.gameId} onGame={p.onGame} />
      <div className={h.tools} data-part="tools">
        {p.at.layer === 'plan' && <Link className={h.quiet} href="/series">Series</Link>}
        <Tooltip content={`Find across rooms and games (${p.at.layer === 'hall' ? '' : '/ or '}${modKey}+K)`}>
        <button type="button" className={h.find} aria-label="Find anything" aria-haspopup="dialog" onClick={p.onFind}>
          <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" /><path d="m13 13 4.5 4.5" /></svg>
          <span>Find</span><kbd className={h.kbd}>{modKey} K</kbd>
        </button>
        </Tooltip>
        {!p.theme.hidden && (
          <Tooltip content={p.theme.reason} multiline>
          <button type="button" className={h.toggle} data-role="app-theme-toggle" aria-label="Game theme" aria-pressed={p.theme.available && p.theme.on} disabled={!p.theme.available}
            onClick={p.onTheme}>
            <span className={h.sw} aria-hidden="true"><i /></span><span className={h.maybe}>Theme</span>
          </button>
          </Tooltip>
        )}
        <Tooltip content="This Poof: devices that may answer, copies of your decisions">
        <button type="button" className={`${h.quiet} ${h.plus}`} data-role="app-this-poof" aria-haspopup="dialog" aria-label="This Poof" onClick={p.onThisPoof}>
          <svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" aria-hidden="true"><rect x="2" y="3.5" width="12" height="9" rx="1.5" /><path d="M5 16.5h6" /><rect x="12" y="8" width="6" height="10" rx="1.5" fill="var(--surface)" /></svg>
        </button>
        </Tooltip>
        <Tooltip content="Send a thought (T), or propose an area" multiline>
        <button type="button" className={`${h.quiet} ${h.plus}`} data-role="app-add" aria-haspopup="dialog" aria-expanded={p.addOpen} aria-label="Add"
          onClick={(e) => p.onAdd(e.currentTarget.getBoundingClientRect())}><span aria-hidden="true">+</span></button>
        </Tooltip>
      </div>
    </header>
  );
}
