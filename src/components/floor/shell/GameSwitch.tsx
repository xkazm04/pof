'use client';

/**
 * The game switcher: one button per game while they fit (all with their line, then only the open game's, then titles
 * only), and one button with a list when they do not, so any number of games works at any width. Which of the four
 * shows is measured by the header (`useHeaderFit`), never guessed from the screen width.
 */
import { useState, type MouseEvent } from 'react';
import g from './GameSwitch.module.css';
import { AddGameDialog } from '../home/AddGameDialog';
import { FLOOR_BINDINGS } from '../keys';
import { useMenuPopover } from '@/components/ui/useMenuPopover';
import { Tooltip } from '@/components/ui/Tooltip';
import type { GameTab } from './Header';

/** What waits in the games that are not open, and whether every one of them was counted: an uncounted one is not zero. */
export function elsewhere(games: readonly GameTab[], gameId: string): { n: number; all: boolean } {
  const others = games.filter((x) => x.id !== gameId);
  return { n: others.reduce((t, x) => t + (x.waiting?.count ?? 0), 0), all: others.every((x) => x.waiting) };
}

const BOUND: ReadonlySet<string> = new Set(FLOOR_BINDINGS.filter((b) => b.action.startsWith('game.switch.')).map((b) => b.action));
/** The number key of the nth game, only when the keymap really binds it. */
const keyOf = (i: number): string | null => (BOUND.has(`game.switch.${i + 1}`) ? String(i + 1) : null);

const needWords = (n: number): string => `${n} ${n === 1 ? 'thing needs' : 'things need'} you`;
/** "67" on the tab, "67 things need you" to a screen reader; nothing at all for none or not counted yet. */
const Needs = ({ n }: { n?: number }) => (n ? (
  <span className={g.needs} data-role="app-game-needs">
    <span aria-hidden="true">{n}</span><span className={g.said}>{`, ${needWords(n)}`}</span>
  </span>
) : null);

export function GameSwitch({ games, gameId, onGame }: { games: readonly GameTab[]; gameId: string; onGame: (id: string) => void }) {
  const { open, close, toggle, panelRef, wrapperProps } = useMenuPopover();
  const cur = games.find((x) => x.id === gameId);
  const rest = elsewhere(games, gameId);
  const own = cur?.waiting?.count;
  const said = [`Game: ${cur?.title ?? gameId}`, own ? needWords(own) : '', rest.n ? `${rest.all ? '' : 'at least '}${rest.n} more in other games` : ''].filter(Boolean).join(', ');
  const [adding, setAdding] = useState(false);
  // The control that opened the dialog gets the focus back; the menu closes first and hands it to its button.
  const add = (e: MouseEvent<HTMLButtonElement>) => { if (open) close(); else e.currentTarget.focus(); setAdding(true); };
  return (
    <>
      <nav className={g.games} aria-label="Choose a game">
        {games.map((x, i) => {
          const sel = x.id === gameId, key = keyOf(i);
          return (
            <Tooltip key={x.id} content={`${x.hint}${key ? ` (key ${key})` : ''}${x.waiting?.count ? `. ${needWords(x.waiting.count)}` : ''}`} multiline>
            <button type="button" className={g.tab} data-role="app-game-switch" data-game={x.id} aria-current={sel ? 'page' : undefined}
              onClick={() => onGame(x.id)}>
              <span className={g.text}><b>{x.title}</b><span className={g.line}>{x.line}</span></span>
              <Needs n={x.waiting?.count} />
              {key && <kbd className={g.kbd}>{key}</kbd>}
            </button>
            </Tooltip>
          );
        })}
        <Tooltip content="Add a game">
          <button type="button" className={g.add} data-role="app-game-add" aria-label="Add a game" aria-haspopup="dialog" onClick={add}><span aria-hidden="true">+ Game</span></button>
        </Tooltip>
      </nav>
      <span className={g.menu} {...wrapperProps}>
        <button type="button" className={g.open} aria-haspopup="dialog" aria-expanded={open} aria-label={`${said}. Choose another`} data-role="app-game-menu" onClick={toggle}>
          <span>{cur?.title ?? gameId}</span>
          <span className={g.marks}>
            <Needs n={own} />
            {rest.n > 0 && <span className={g.else} data-role="app-game-elsewhere" aria-hidden="true">+{rest.n}</span>}
          </span>
          <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true"><path d="M2 4.5 6 8.5l4-4" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" /></svg>
        </button>
        {open && (
          <div ref={panelRef} role="dialog" aria-label="Choose a game" tabIndex={-1} className={g.panel}>
            {games.map((x, i) => (
              <button key={x.id} type="button" className={g.item} aria-current={x.id === gameId || undefined} data-role="app-game-item" onClick={() => { close(); onGame(x.id); }}>
                <span className={g.text}><b>{x.title}</b><span className={g.line}>{[x.line, x.maturity].filter(Boolean).join(' \u00B7 ')}</span></span>
                <Needs n={x.waiting?.count} />
                {keyOf(i) && <kbd className={g.kbd}>{keyOf(i)}</kbd>}
              </button>
            ))}
            <button type="button" className={`${g.item} ${g.addItem}`} data-role="app-game-add" aria-haspopup="dialog" onClick={add}>Add a game</button>
          </div>
        )}
      </span>
      {adding && <AddGameDialog onClose={() => setAdding(false)} onAdded={(id) => { setAdding(false); onGame(id); }} />}
    </>
  );
}
