'use client';

/**
 * The page header (owner: "C/1's page header"): the brand and breadcrumb `poof / Floor Plan / <wing> / <room>`, the
 * game switcher (the cockpit's games, with genre, engine, area count, maturity and number key), Find, the game theme
 * switch, and Propose area.
 */
import type { ReactNode } from 'react';
import h from './Header.module.css';
import type { FloorAt } from '@/lib/floor/url';

export interface GameTab {
  id: string;
  title: string;
  /** "Crime action · Godot · 28 areas", or why there is no plan. */
  line: string;
  maturity?: string;
  hint: string;
}

export interface Crumb { wing?: { id: string; label: string }; room?: { id: string; label: string } }

export interface HeaderProps {
  at: FloorAt;
  crumb: Crumb;
  games: readonly GameTab[];
  gameId: string;
  theme: { available: boolean; on: boolean; label: string; reason: string };
  proposeOpen: boolean;
  onPlan: () => void;
  onRoom: (room: string) => void;
  onGame: (id: string) => void;
  onFind: () => void;
  onTheme: () => void;
  onPropose: (anchor: DOMRect) => void;
}

const Sep = () => <span className={h.sep} aria-hidden="true">/</span>;

function Crumbs({ at, crumb, onPlan, onRoom }: Pick<HeaderProps, 'at' | 'crumb' | 'onPlan' | 'onRoom'>) {
  if (at.layer === 'plan') return <><Sep /><span className={h.here} aria-current="page">Floor Plan</span></>;
  const parts: ReactNode[] = [<Sep key="s0" />, <button key="fp" type="button" className={h.link} title="Back to the floor plan (Esc)" onClick={onPlan}>Floor Plan</button>];
  if (at.layer === 'hall') parts.push(<Sep key="s1" />, <span key="h" className={h.here} aria-current="page">The Hall</span>);
  else {
    if (crumb.wing) parts.push(<span key="w" className={h.cw}><Sep /><span className={h.wing} data-wing={crumb.wing.id}><i />{crumb.wing.label}</span></span>);
    const label = crumb.room?.label ?? at.room;
    parts.push(<Sep key="s2" />, at.layer === 'item'
      ? <button key="r" type="button" className={h.link} onClick={() => onRoom(at.room)}>{label}</button>
      : <span key="r" className={h.here} aria-current="page">{label}</span>);
  }
  return <>{parts}</>;
}

export function Header(p: HeaderProps) {
  return (
    <header className={h.top} data-role="app-header">
      <div className={h.brand}>
        <span className={h.logo} aria-hidden="true">
          <svg viewBox="0 0 32 32" width="28" height="28"><rect width="32" height="32" rx="9" className={h.logoBg} /><path className={h.logoFg} d="M9.5 21.5c-2.3 0-4-1.7-4-3.8 0-2 1.5-3.6 3.5-3.8.5-2.9 3-5 6-5 2.6 0 4.8 1.6 5.6 3.9h.4c2.6 0 4.6 2 4.6 4.4 0 2.4-2 4.3-4.6 4.3z" /><circle className={h.logoFg} cx="25.2" cy="8.2" r="1.6" /><circle className={h.logoFg} cx="21.8" cy="5.6" r="0.9" /></svg>
        </span>
        <span className={h.wordmark}>poof</span>
        <nav className={h.crumbs} aria-label="Breadcrumb"><Crumbs at={p.at} crumb={p.crumb} onPlan={p.onPlan} onRoom={p.onRoom} /></nav>
      </div>
      <nav className={h.games} role="tablist" aria-label="Choose a game">
        {p.games.map((g, i) => {
          const sel = g.id === p.gameId;
          return (
            <button key={g.id} type="button" className={h.tab} role="tab" data-role="app-game-switch" data-game={g.id} aria-selected={sel} tabIndex={sel ? 0 : -1}
              title={`${g.hint}${i < 9 ? ` (key ${i + 1})` : ''}`} onClick={() => p.onGame(g.id)}>
              <span className={h.gtText}><b>{g.title}</b><span>{g.line}</span></span>
              {g.maturity && <span className={h.stage}>{g.maturity}</span>}
              {i < 9 && <kbd className={h.kbd}>{i + 1}</kbd>}
            </button>
          );
        })}
      </nav>
      <div className={h.tools}>
        <button type="button" className={h.find} aria-label="Find areas, entries and facts" aria-haspopup="dialog" title={`Find across rooms and games (${p.at.layer === 'hall' ? 'Ctrl+K' : '/'})`} onClick={p.onFind}>
          <svg viewBox="0 0 20 20" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" /><path d="m13 13 4.5 4.5" /></svg>
          <span>Find anything</span><kbd className={h.kbd}>{p.at.layer === 'hall' ? 'Ctrl K' : '/'}</kbd>
        </button>
        <button type="button" className={h.toggle} data-role="app-theme-toggle" aria-pressed={p.theme.available && p.theme.on} disabled={!p.theme.available}
          title={p.theme.reason} onClick={p.onTheme}>
          <span className={h.sw} aria-hidden="true"><i /></span>
          <span className={h.tt}><span className={h.ttL}>Game theme</span><span className={h.ttS}>Theme</span></span>
        </button>
        {p.at.layer !== 'hall' && (
          <button type="button" className={h.btn} aria-haspopup="dialog" aria-expanded={p.proposeOpen} aria-label="Propose area" title="Ask the agent for an area"
            onClick={(e) => p.onPropose(e.currentTarget.getBoundingClientRect())}>
            <span aria-hidden="true" className={h.plus}>+</span><span className={h.pl}>Propose area</span>
          </button>
        )}
      </div>
    </header>
  );
}
