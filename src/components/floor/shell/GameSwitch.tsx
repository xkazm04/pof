'use client';

/**
 * The game switcher: one tab per game while they fit (all with their line, then only the open game's, then titles
 * only), and one button with a list when they do not, so any number of games works at any width. Which of the four
 * shows is measured by the header (`useHeaderFit`), never guessed from the screen width.
 */
import g from './GameSwitch.module.css';
import { FLOOR_BINDINGS } from '../keys';
import { useMenuPopover } from '@/components/layout-lab/hooks/useMenuPopover';
import type { GameTab } from './Header';

const BOUND: ReadonlySet<string> = new Set(FLOOR_BINDINGS.filter((b) => b.action.startsWith('game.switch.')).map((b) => b.action));
/** The number key of the nth game, only when the keymap really binds it. */
const keyOf = (i: number): string | null => (BOUND.has(`game.switch.${i + 1}`) ? String(i + 1) : null);

export function GameSwitch({ games, gameId, onGame }: { games: readonly GameTab[]; gameId: string; onGame: (id: string) => void }) {
  const { open, close, toggle, panelRef, wrapperProps } = useMenuPopover();
  const cur = games.find((x) => x.id === gameId);
  return (
    <>
      <nav className={g.games} role="tablist" aria-label="Choose a game">
        {games.map((x, i) => {
          const sel = x.id === gameId, key = keyOf(i);
          return (
            <button key={x.id} type="button" className={g.tab} role="tab" data-role="app-game-switch" data-game={x.id} aria-selected={sel} tabIndex={sel ? 0 : -1}
              title={`${x.hint}${key ? ` (key ${key})` : ''}`} onClick={() => onGame(x.id)}>
              <span className={g.text}><b>{x.title}</b><span className={g.line}>{x.line}</span></span>
              {key && <kbd className={g.kbd}>{key}</kbd>}
            </button>
          );
        })}
      </nav>
      <span className={g.menu} {...wrapperProps}>
        <button type="button" className={g.open} aria-haspopup="dialog" aria-expanded={open} aria-label={`Game: ${cur?.title ?? gameId}. Choose another`} data-role="app-game-menu" onClick={toggle}>
          <span>{cur?.title ?? gameId}</span>
          <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2 4.5 6 8.5l4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
        {open && (
          <div ref={panelRef} role="dialog" aria-label="Choose a game" tabIndex={-1} className={g.panel}>
            {games.map((x, i) => (
              <button key={x.id} type="button" className={g.item} aria-current={x.id === gameId || undefined} data-role="app-game-item" onClick={() => { close(); onGame(x.id); }}>
                <span className={g.text}><b>{x.title}</b><span className={g.line}>{[x.line, x.maturity].filter(Boolean).join(' \u00B7 ')}</span></span>
                {keyOf(i) && <kbd className={g.kbd}>{keyOf(i)}</kbd>}
              </button>
            ))}
          </div>
        )}
      </span>
    </>
  );
}
