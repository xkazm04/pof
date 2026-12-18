'use client';

/**
 * The Decision Studio page (`/decide?g=<gameId>[&d=<dimension>]`): header (game picker, title, back to the Floor
 * Plan), the roster of decisions on the left, the open decision on the stage. The URL is the state: picking a game or
 * a decision pushes `g` / `d` (Next folds `history.pushState` into `useSearchParams`, so Back works).
 * Light Blueprint look from the lab tokens (`--lab-*`), scoped by `data-theme="blueprint"`.
 */
import { useEffect } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { LoadingRow } from '@/components/ui/LoadingRow';
import { InlineErrorRetry } from '@/components/modules/shared/InlineErrorRetry';
import { decideUrls } from './api';
import { buildRoster, newestRound } from './rosterModel';
import { Roster } from './Roster';
import { Stage } from './Stage';
import { useGames, useStudio } from './useStudio';
import './decide.css';

function pushParams(next: Record<string, string | null>) {
  const params = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(next)) { if (v) params.set(k, v); else params.delete(k); }
  window.history.pushState(null, '', `?${params.toString()}`);
}

export function DecideApp() {
  const params = useSearchParams();
  const { games, error: gamesError } = useGames();
  const gameId = params.get('g') ?? games?.find((x) => !x.problem)?.id ?? null;
  const dimension = params.get('d');
  const { read, presets, seen, reload, markSeen } = useStudio(gameId);
  const game = games?.find((x) => x.id === gameId);

  const rows = read.kind === 'ok' ? buildRoster(read.snap, read.studio.explorations, seen).flatMap((gr) => gr.rows) : [];
  const row = dimension ? rows.find((r) => r.dimension === dimension) : undefined;

  // The open decision's rounds count as seen once on screen (also when the URL opened it, or a round landed while open).
  const openEx = row?.exploration;
  const openNewest = openEx ? newestRound(openEx) : 0;
  useEffect(() => { if (openEx) markSeen(openEx.id, openNewest); }, [openEx, openNewest, markSeen]);

  const select = (d: string) => pushParams({ d });

  return (
    <div className="dc-root" data-theme="blueprint" data-lab-root>
      <header className="dc-header">
        <label className="dc-field dc-game">
          <span>Game</span>
          <select value={gameId ?? ''} onChange={(e) => pushParams({ g: e.target.value, d: null })} disabled={!games}>
            {!gameId && <option value="">Choose a game</option>}
            {(games ?? []).map((x) => <option key={x.id} value={x.id}>{x.title}{x.builtIn ? '' : ' (registered)'}</option>)}
          </select>
        </label>
        <h1>{game?.title ?? gameId ?? 'Decision Studio'} <span className="dc-muted">· Decision Studio</span></h1>
        {gameId && <Link className="dc-link focus-ring" href={decideUrls.floorPlan(gameId)}>Back to the Floor Plan</Link>}
      </header>
      {gamesError && <InlineErrorRetry message={`Games list unavailable: ${gamesError}`} onRetry={() => window.location.reload()} />}
      {!gameId && games && <p className="dc-muted dc-pad">No game is registered yet.</p>}
      {gameId && read.kind === 'loading' && <LoadingRow label="Loading the decisions…" />}
      {gameId && read.kind === 'error' && <div className="dc-pad"><InlineErrorRetry message={read.message} onRetry={reload} /></div>}
      {gameId && read.kind === 'ok' && (
        <div className="dc-body-grid">
          <Roster snap={read.snap} explorations={read.studio.explorations} seen={seen} selected={dimension ?? undefined} onSelect={select} />
          <div className="dc-stage-wrap">
            {read.statusError && <InlineErrorRetry message={`Project status unavailable: ${read.statusError}`} onRetry={reload} dense />}
            {row
              ? <Stage key={`${gameId}:${row.dimension}`} gameId={gameId} row={row} presets={presets} councilRuns={read.studio.councilRuns} onChanged={reload} />
              : <p className="dc-muted dc-pad">{dimension ? `No decision ${dimension} in this game.` : 'Choose a decision on the left.'}</p>}
          </div>
        </div>
      )}
    </div>
  );
}
