'use client';

/**
 * The ACTIVE-game selector — one compact control for the lab header and the /status header.
 *
 * A native `<select>` (the same labelled-select idiom the Matrix's catalog picker uses — the
 * browser owns keyboard, focus and screen-reader behaviour, so there is no hand-rolled
 * dropdown chrome) listing every game by title: the built-in games from code, then the games
 * registered as data (`useGamesList` → `GET /api/games`, WP-H1). A registered game whose folder
 * or manifest broke is still listed, marked "unavailable" (its reason is on the Cockpit
 * Overview); a failed list read is an `InlineErrorRetry` beside the select and the built-ins
 * stay usable. Plus the lab `Button` toggle that reveals the game's OFF-manifest pipelines
 * greyed ("not in <title>"). Writes go to `useActiveGameStore`; `useActiveGameUrlSync`
 * (mounted once per surface) mirrors them into the URL `g` param.
 */
import { useId } from 'react';
import { InlineErrorRetry } from '@/components/ui/InlineErrorRetry';
import { Tooltip } from '@/components/ui/Tooltip';
import { GAMES } from '@/lib/games/registry';
import { GAME_IDS, type GameId } from '@/lib/games/types';
import { useActiveGame, useActiveGameStore } from '@/stores/activeGameStore';
import { useGamesList } from '@/stores/gamesListStore';
import { Button } from './ui/Button';

export interface GameSelectorProps {
  /** Hide the "show all pipelines" toggle (a surface with no pipeline list to reveal). */
  hideShowAll?: boolean;
  /** Called after a REGISTERED game is picked (the lab opens its Cockpit: a registered game has Overview only). */
  onRegisteredPicked?: (id: GameId) => void;
}

export function GameSelector({ hideShowAll = false, onRegisteredPicked }: GameSelectorProps) {
  const id = useId();
  const { gameId, game, showAllPipelines } = useActiveGame();
  const setGame = useActiveGameStore((s) => s.setGame);
  const setShowAll = useActiveGameStore((s) => s.setShowAllPipelines);
  const list = useGamesList();
  // PoF's manifest is the whole registry — there is nothing off-manifest to reveal. (A registered game's manifest is
  // empty: the toggle reveals every pipeline greyed "not in <title>", as for any game.)
  const canReveal = game.manifest !== 'all';
  const pick = (next: GameId) => {
    setGame(next);
    if (list.registered.some((g) => g.id === next)) onRegisteredPicked?.(next);
  };
  return (
    <div data-testid="game-selector" role="group" aria-label="Active game"
      style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--lab-s2)', minWidth: 0 }}>
      <label htmlFor={id} style={{ fontFamily: 'var(--lab-font-mono)', fontSize: 'var(--lab-fs-xs)', letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--lab-muted)' }}>
        Game
      </label>
      <select
        id={id}
        data-testid="game-select"
        value={gameId}
        onChange={(e) => pick(e.target.value)}
        className="focus-ring"
        style={{
          minWidth: 0, maxWidth: 200, padding: 'var(--lab-s1) var(--lab-s2)',
          fontFamily: 'var(--lab-font-mono)', fontSize: 'var(--lab-fs-xs)',
          color: 'var(--lab-ink)', background: 'var(--lab-panel)',
          border: '1px solid var(--lab-line)', borderRadius: 'var(--lab-r-sm)', cursor: 'pointer',
        }}
      >
        {GAME_IDS.map((g) => <option key={g} value={g}>{GAMES[g].title}</option>)}
        {list.registered.map((g) => (
          <option key={g.id} value={g.id} data-testid={`game-option-${g.id}`}>
            {g.problem ? `${g.title} (unavailable)` : g.title}
          </option>
        ))}
      </select>
      {list.status === 'error' && list.error && (
        <InlineErrorRetry dense message={`registered games unavailable (${list.error})`} onRetry={() => { void list.load({ force: true }); }} />
      )}
      {!hideShowAll && canReveal && (
        <Tooltip multiline content="Also show, greyed, the pipelines this game does not use">
        <Button
          mono
          active={showAllPipelines}
          onClick={() => setShowAll(!showAllPipelines)}
          data-testid="game-show-all"
          ariaLabel={showAllPipelines ? `Hide pipelines not in ${game.title}` : `Show all pipelines, including those not in ${game.title}`}
        >
          All pipelines
        </Button>
        </Tooltip>
      )}
    </div>
  );
}
