'use client';

/** Against the test before, or the run the owner picks, or none: the pairs that are different, with both numbers and the largest difference first, and a count for the other ways of measuring. */
import shared from '../story/Story.module.css';
import { Capped } from '../shared/Capped';
import { changeWords } from './compare';
import { Line } from './Line';
import type { Chosen } from './place';
import { runLabel } from './runName';
import { changeView, useCombatView } from './session';
import type { Shown } from './useCombatShown';
import s from './Combat.module.css';

export function Changed({ shown, gameId, onPick }: { shown: Shown; gameId: string; onPick: (c: Chosen) => void }) {
  const { all, result, view, others, compared, changes } = shown;
  const { full } = useCombatView(gameId);
  if (!others.length) return null;
  const unknown = compared === 'unknown', known = unknown ? null : compared;
  const list = `changed:${result.id}:${known?.before.id}:${view.id}`;
  return (
    <section className={shared.sec} data-role="combat-changed">
      <h3>Against another test run</h3>
      <label className={`${s.sort} ${s.since}`}>
        <span>Compared with</span>
        <select value={known?.before.id ?? ''} onChange={(e) => changeView(gameId, { base: e.target.value })}>
          <option value="">Nothing</option>
          {others.map((r) => <option key={r.id} value={r.id}>{runLabel(r, all)}</option>)}
        </select>
      </label>
      {unknown && <p>It is not known which test ran first. Choose a test run to see what is different in it.</p>}
      {known && <p>{changes ? changeWords(changes) : 'That test did not measure in this way.'}</p>}
      {changes ? (
        <Capped items={changes.changes} cap={5} all={!!full[list]} onAll={(all) => changeView(gameId, { full: { ...full, [list]: all } })} render={(c) => {
          const w = result.weapons[c.weapon], e = result.enemies[c.enemy];
          return (
            <Line key={`${w.id}~${e.id}`} data-changed={c.way} name={`${w.name} against ${e.name}`} under={`${c.way}, was ${c.was}`} value={view.rows[c.weapon][c.enemy]} limit={result.limit} scale={shown.scale}
              onClick={() => { changeView(gameId, { through: { list: 'different', at: -1 } }, true); onPick({ kind: 'pair', weapon: w.id, enemy: e.id }); }} />
          );
        }} />
      ) : null}
      {known && result.views.map((v) => {
        const other = v.id === view.id ? undefined : known.views.get(v.id);
        return other ? <p key={v.id} className={shared.muted}>{v.label}: {changeWords(other).replace(/^None/, 'none')}</p> : null;
      })}
    </section>
  );
}
