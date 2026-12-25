'use client';

/**
 * What `/` shows when there is no Floor Plan to open, in one page: there is no game yet, the address names a game this
 * Poof does not know, or the game's folder cannot be read. Each says what is so, what to do next, and lists the games
 * that do open. A game is brought in by the agent that works on it (docs/agents/bring-a-game-into-poof.md), so the page
 * hands over that request; a folder that already holds a `pof.game.json` can be added here, and a game whose folder
 * moved can be pointed at its new place.
 */
import { useState } from 'react';
import '../tokens/tokens.generated.css';
import { chooseGame } from '../shell/currentGame';
import { usePageTitle, poofTitle } from '../shell/pageTitle';
import type { GameSummary } from '@/lib/games/gameSummary';
import { ClosingBoundary } from '../shell/held';
import { AddGameDialog } from './AddGameDialog';
import { CopyRequest } from './CopyRequest';
import { FolderForm } from './FolderForm';
import { HomeCopies } from './HomeCopies';
import s from './HomeNotice.module.css';

export { BRING_IN, CopyRequest } from './CopyRequest';

export interface HomeNoticeProps {
  /** The game that was asked for, when one was. */
  asked: string | null;
  /** Its entry in the list, when it is listed (then it has a `problem`). */
  game?: GameSummary;
  games: readonly GameSummary[];
  /** The list itself could not be read. */
  unread: boolean;
  onRetry: () => void;
}

export function HomeNotice({ asked, game, games, unread, onRetry }: HomeNoticeProps) {
  const others = games.filter((g) => g.id !== asked && !g.problem);
  const title = unread ? 'Poof did not answer' : game ? `${game.title} cannot be read` : asked && games.length ? `There is no game "${asked}" here` : 'Add your first game';
  usePageTitle(poofTitle(title));
  const [adding, setAdding] = useState(false);
  return (
    <main className={s.root} data-floor-theme="universal" data-testid="home-notice">
      <div className={s.page}>
        <h1>{title}</h1>
        {unread && <p>The list of games could not be read.</p>}
        {(unread || !games.length) && <HomeCopies unread={unread} />}
        {!unread && game && (
          <>
            <p>Poof cannot read this game&rsquo;s folder:</p>
            <p>{game.problem}</p>
            <p>Your decisions, records and proofs are safe. Poof keeps them itself, not in that folder.</p>
            {game.root && !game.problem?.includes(game.root) && <><p>The folder was:</p><p className={s.path}>{game.root}</p></>}
          </>
        )}
        {!unread && !game && asked && games.length > 0 && <p>The address names a game that is not registered in this Poof.</p>}
        {!unread && !games.length && <p>Poof shows a game as a floor plan: what it is made of, what is done, and what waits for you.</p>}
        {(unread || game) && <div className={s.row}><button type="button" className={s.solid} onClick={onRetry}>Try again</button></div>}
        {!unread && game && <FolderForm moving={game.id} onDone={chooseGame} />}
        {others.length > 0 && (
          <nav aria-label="Games that open">
            <h2>Open a game</h2>
            <ul>{others.map((g) => <li key={g.id}><button type="button" className={s.quiet} onClick={() => chooseGame(g.id)}>{g.title}</button></li>)}</ul>
          </nav>
        )}
        {!unread && !game && <><CopyRequest /><FolderForm onDone={chooseGame} /></>}
        {!unread && game && <div className={s.row}><button type="button" className={s.quiet} aria-haspopup="dialog" onClick={(e) => { e.currentTarget.focus(); setAdding(true); }}>Add a game</button></div>}
        {adding && <ClosingBoundary onClose={() => setAdding(false)}><AddGameDialog onClose={() => setAdding(false)} onAdded={(id) => { setAdding(false); chooseGame(id); }} /></ClosingBoundary>}
      </div>
    </main>
  );
}
