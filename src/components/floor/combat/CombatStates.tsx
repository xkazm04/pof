'use client';

/** The Combat lab without a grid: being read, not readable, and no combat test yet. */
import type { FloorCombat } from '@/lib/floor/model/combat';
import shared from '../story/Story.module.css';
import { CopyButton } from '../shared/CopyButton';
import { SlowRead } from '../shell/SlowRead';
import { thoughtMemory, useCanHand } from '../thoughts/thoughtMemory';
import { askForTest } from './ask';
import { Extras } from './Extras';
import s from './Combat.module.css';

export function CombatLoading({ gameId }: { gameId: string }) {
  return (
    <div className={shared.blank} role="status" aria-busy="true">
      <p>Reading the combat tests{'\u2026'}</p>
      <SlowRead what={gameId} />
    </div>
  );
}

export function CombatError({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <div className={shared.blank} role="alert" data-empty="error">
      <h1>The combat tests could not be read</h1>
      <p>The rest of the Floor Plan is not affected. The server answered: {error}</p>
      <button type="button" className={shared.button} onClick={onRetry}>Try again</button>
    </div>
  );
}

/** `combat`: what there is beside a grid (other test runs, the arena, files that could not be read), or `null`. */
export function CombatEmpty({ gameId, combat }: { gameId: string; combat: FloorCombat | null }) {
  const can = useCanHand(gameId);
  return (
    <div className={s.emptyScroll}>
      <div className={shared.blank} data-empty="">
        <h1>Combat lab</h1>
        <p>This is where you see how long each weapon takes to kill each enemy, as the game itself measured it in a test run.</p>
        <p>{combat?.notes.length ? 'No test can be shown.' : 'There is no such test for this game yet.'} The agent that works on the game has to run one and record the result file in Poof.</p>
        <CopyButton label="Copy the request for your agent" text={askForTest(gameId)} />
        {can && <button type="button" className={shared.button} onClick={() => thoughtMemory.change(gameId, { asked: true })}>Send a thought about it</button>}
      </div>
      {combat && <div className={s.emptyExtras}><Extras combat={combat} /></div>}
    </div>
  );
}
