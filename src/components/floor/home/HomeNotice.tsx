'use client';

/**
 * What `/` shows when there is no Floor Plan to open, in one page: there is no game yet, the address names a game this
 * Poof does not know, or the game's folder cannot be read. Each says what is so, what to do next, and lists the games
 * that do open. A game is brought in by the agent that works on it (docs/agents/bring-a-game-into-poof.md), so the page
 * hands over that request; a folder that already holds a `pof.game.json` can be added here.
 */
import { useId, useState, type FormEvent } from 'react';
import '../tokens/tokens.generated.css';
import { chooseGame } from '../shell/currentGame';
import { usePageTitle, poofTitle } from '../shell/pageTitle';
import type { GameSummary } from '@/lib/games/gameSummary';
import { useGamesListStore } from '@/stores/gamesListStore';
import s from './HomeNotice.module.css';

/** The request the owner gives to the agent that works on the game. */
export const BRING_IN = 'Bring this game into Poof. Read docs/agents/bring-a-game-into-poof.md in my Poof folder and follow it: write pof.game.json with me, register the folder, then fill the Floor Plan.';

/** `folder`: the game's, when Poof already knows it; the request then names it. */
export function CopyRequest({ folder }: { folder?: string }) {
  const [state, setState] = useState<'' | 'copied' | 'failed'>('');
  const request = folder ? `${BRING_IN} The game\u2019s folder is ${folder}` : BRING_IN;
  const copy = async () => { try { await navigator.clipboard.writeText(request); setState('copied'); } catch { setState('failed'); } };
  return (
    <section aria-labelledby="home-agent">
      <h2 id="home-agent">Ask your agent</h2>
      <p>Open Claude Code in the folder of your game and paste this:</p>
      <p className={s.request}>{request}</p>
      <div className={s.row}>
        <button type="button" className={s.solid} onClick={() => { void copy(); }}>Copy the request</button>
        <span role="status">{state === 'copied' ? 'Copied.' : state === 'failed' ? 'The browser did not allow copying. Select the text above.' : ''}</span>
      </div>
    </section>
  );
}

function AddFolder() {
  const register = useGamesListStore((st) => st.register);
  const [root, setRoot] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const field = useId(), said = useId();
  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (busy || !root.trim()) return;
    setBusy(true); setError(null);
    const r = await register(root.trim());
    setBusy(false);
    if (r.ok) chooseGame(r.data.id); else setError(r.error);
  };
  return (
    <section aria-labelledby="home-folder">
      <h2 id="home-folder">Or add a folder that is ready</h2>
      <form onSubmit={(e) => { void add(e); }}>
        <label htmlFor={field}>Folder of a game that has a <code>pof.game.json</code></label>
        <div className={s.row}>
          <input id={field} className={s.field} value={root} spellCheck={false} autoComplete="off" placeholder="C:\games\my-game" aria-invalid={!!error || undefined} aria-describedby={error ? said : undefined}
            onChange={(e) => { setRoot(e.target.value); setError(null); }} />
          <button type="submit" className={s.quiet} disabled={busy || !root.trim()}>{busy ? 'Adding\u2026' : 'Add game'}</button>
        </div>
        {error && <p id={said} role="alert" className={s.error}>The game was not added: {error}</p>}
      </form>
    </section>
  );
}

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
  return (
    <main className={s.root} data-floor-theme="universal" data-testid="home-notice">
      <div className={s.page}>
        <h1>{title}</h1>
        {unread && <p>The list of games could not be read. Check that the Poof server is running, then try again.</p>}
        {!unread && game && <><p>{game.problem}</p>{game.root && <p className={s.path}>{game.root}</p>}</>}
        {!unread && !game && asked && games.length > 0 && <p>The address names a game that is not registered in this Poof.</p>}
        {!unread && !games.length && <p>Poof shows a game as a floor plan: what it is made of, what is done, and what waits for you.</p>}
        {(unread || game) && <div className={s.row}><button type="button" className={s.solid} onClick={onRetry}>Try again</button></div>}
        {others.length > 0 && (
          <nav aria-label="Games that open">
            <h2>Open a game</h2>
            <ul>{others.map((g) => <li key={g.id}><button type="button" className={s.quiet} onClick={() => chooseGame(g.id)}>{g.title}</button></li>)}</ul>
          </nav>
        )}
        {!unread && !game && <><CopyRequest /><AddFolder /></>}
      </div>
    </main>
  );
}
