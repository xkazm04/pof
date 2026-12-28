'use client';

/** Against the test before: the pairs that are different, with both numbers and the largest difference first, and a count for the other ways of measuring. */
import shared from '../story/Story.module.css';
import { Capped } from '../shared/Capped';
import { changeWords, testOf } from './compare';
import { Line } from './Line';
import type { Chosen } from './place';
import { changeView, useCombatView } from './session';
import type { Shown } from './useCombatShown';

export function Changed({ shown, gameId, onPick }: { shown: Shown; gameId: string; onPick: (c: Chosen) => void }) {
  const { result, view, compared, changes } = shown;
  const { full } = useCombatView(gameId);
  if (!compared) return null;
  if (compared === 'unknown') {
    return (
      <section className={shared.sec} data-role="combat-changed">
        <h3>Compared with the other test runs</h3>
        <p>Poof can not say what became faster or slower: it is not known which test ran first.</p>
      </section>
    );
  }
  const list = `changed:${result.id}:${view.id}`;
  return (
    <section className={shared.sec} data-role="combat-changed">
      <h3>Compared with {testOf(compared.before)}</h3>
      <p className={shared.quiet}>{compared.before.title}</p>
      <p>{changes ? changeWords(changes) : 'That test did not measure in this way.'}</p>
      {changes ? (
        <Capped items={changes.changes} cap={5} all={!!full[list]} onAll={(all) => changeView(gameId, { full: { ...full, [list]: all } })} render={(c) => {
          const w = result.weapons[c.weapon], e = result.enemies[c.enemy];
          return (
            <Line key={`${w.id}~${e.id}`} data-changed={c.way} name={`${w.name} against ${e.name}`} under={`${c.way}, was ${c.was}`} value={view.rows[c.weapon][c.enemy]} limit={result.limit} scale={shown.scale}
              onClick={() => { changeView(gameId, { through: { list: 'different', at: -1 } }, true); onPick({ kind: 'pair', weapon: w.id, enemy: e.id }); }} />
          );
        }} />
      ) : null}
      {result.views.map((v) => {
        const other = v.id === view.id ? undefined : compared.views.get(v.id);
        return other ? <p key={v.id} className={shared.muted}>{v.label}: {changeWords(other).replace(/^None/, 'none')}</p> : null;
      })}
    </section>
  );
}
