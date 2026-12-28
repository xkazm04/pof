/** With nothing chosen: whether the numbers may no longer hold, when and how they were got, and what they do not say. */
import type { CombatResult, FloorCombat } from '@/lib/floor/model/combat';
import shared from '../story/Story.module.css';
import { Capped } from '../shared/Capped';
import { CopyButton } from '../shared/CopyButton';
import { askAgain } from './ask';
import { Changed } from './Changed';
import { Extras } from './Extras';
import { alive, alivePairs, count, dateWords, runsWords } from './model';
import type { Chosen } from './place';
import { changeView, useCombatView } from './session';
import type { Shown } from './useCombatShown';

/** `gameId`: with the request for a new run, where nothing else stands beside it to press. */
export function Older({ result, gameId }: { result: CombatResult; gameId?: string }) {
  if (!result.older.length) return null;
  return (
    <div className={shared.note} data-tone="you" data-role="combat-older">
      <b>Warning: these numbers may no longer hold.</b>
      {result.older.map((x) => <p key={x}>{x}</p>)}
      {gameId ? <div className={shared.acts}><CopyButton label="Copy a request to run it again" text={askAgain(gameId, result)} /></div> : null}
    </div>
  );
}

/** The day of the run, and who says so. */
export function Read({ result }: { result: CombatResult }) {
  return <p className={shared.muted} data-role="combat-date">{dateWords(result.ranAt)}{result.by ? ` Recorded by ${result.by}.` : ''}</p>;
}

/** `warned`: the warning already stands above (a phone). */
export function Know({ combat, shown, gameId, onPick, warned }: { combat: FloorCombat; shown: Shown; gameId: string; onPick: (c: Chosen) => void; warned?: boolean }) {
  const { result, view } = shown;
  const { full } = useCombatView(gameId);
  const living = alivePairs(view.rows);
  const missing = view.rows.reduce((n, row) => n + row.filter((v) => v === null).length, 0);
  const { weapons, enemies } = result.unmeasured;
  return (
    <article data-role="combat-know">
      <h2>What to know</h2>
      {!warned && <Older result={result} gameId={gameId} />}
      <Changed shown={shown} gameId={gameId} onPick={onPick} />
      <section className={shared.sec}>
        <h3>When and how it was measured</h3>
        <p>{result.title}</p>
        <Read result={result} />
        <p>{runsWords(result)}</p>
        <p>{result.limit === null ? 'The file does not say how long a fight was given.' : `A fight was given ${result.limit} seconds.`}</p>
        {result.note ? <p className={shared.muted}>{result.note}</p> : null}
      </section>
      <section className={shared.sec} data-role="combat-unmeasured">
        <h3>What is not measured</h3>
        {weapons.length ? <p>{count(weapons.length, 'weapon')} of the game {weapons.length === 1 ? 'is' : 'are'} not in this test: {weapons.join(', ')}.</p> : null}
        {enemies.length ? <p>{count(enemies.length, 'enemy', 'enemies')} of the game {enemies.length === 1 ? 'is' : 'are'} not in this test: {enemies.join(', ')}.</p> : null}
        {missing ? <p>{count(missing, 'pair')} in the grid {missing === 1 ? 'was' : 'were'} not measured (a dash).</p> : null}
        {!result.older.length && (weapons.length || enemies.length) ? <div className={shared.acts}><CopyButton label="Copy a request to measure them" text={askAgain(gameId, result)} /></div> : null}
        {!weapons.length && !enemies.length && !missing ? <p>Every weapon and enemy of the game is in this test, and every pair was measured.</p> : null}
      </section>
      <section className={shared.sec} data-role="combat-living">
        <h3>Still alive when the time ran out</h3>
        <p>{living.length ? `${count(living.length, 'pair')}, ${alive(result.limit)}.` : 'No pair: every measured enemy was killed.'}</p>
        <Capped items={living} cap={5} all={!!full[`alive:${result.id}:${view.id}`]} onAll={(all) => changeView(gameId, { full: { ...full, [`alive:${result.id}:${view.id}`]: all } })} render={(p) => {
          const w = result.weapons[p.weapon], e = result.enemies[p.enemy];
          return (
            <button key={`${w.id}~${e.id}`} type="button" className={shared.row} onClick={() => { changeView(gameId, { through: { list: 'alive', at: -1 } }, true); onPick({ kind: 'pair', weapon: w.id, enemy: e.id }); }}>
              <span><b>{w.name} against {e.name}</b></span>
            </button>
          );
        }} />
      </section>
      <Extras combat={combat} />
    </article>
  );
}
