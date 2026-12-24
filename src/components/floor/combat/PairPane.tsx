'use client';

/** One weapon against one enemy: its seconds in every way of measuring, how the number was got, and what it stands beside. */
import shared from '../story/Story.module.css';
import type { FloorSource } from '../data/floorSource';
import { Actions } from './Actions';
import { dateWords, runsWords, sayValue } from './model';
import type { Chosen } from './place';
import { Ranked } from './Ranked';
import { Older, Read } from './Know';
import type { Shown } from './useCombatShown';
import s from './Combat.module.css';

export function PairPane({ shown, weapon, enemy, source, gameId, onPick }: {
  shown: Shown; weapon: number; enemy: number; source: FloorSource; gameId: string; onPick: (c: Chosen) => void;
}) {
  const { result, view } = shown;
  const w = result.weapons[weapon], e = result.enemies[enemy];
  const value = view.rows[weapon][enemy];
  const where = result.views.length > 1 ? `, ${view.label.toLowerCase()}` : '';
  const sentence = `${w.name} against ${e.name}${where}: ${sayValue(value, result.limit)} (${result.ranAt ? `test of ${result.ranAt.iso.slice(0, 10)}` : 'test without a date'}).`;
  return (
    <article data-role="combat-pair">
      <h2>{w.name} against {e.name}</h2>
      <dl className={s.values}>
        {result.views.map((v) => (
          <div key={v.id} data-shown={v.id === view.id || undefined}><dt>{result.views.length > 1 ? v.label : 'Time to kill'}</dt><dd>{sayValue(v.rows[weapon][enemy], result.limit)}</dd></div>
        ))}
      </dl>
      <p>{runsWords(result)}</p>
      <Read result={result} />
      <Older result={result} />
      <Actions source={source} gameId={gameId} chosen={{ kind: 'pair', weapon: w.id, enemy: e.id }} sentence={sentence} weapon={w} enemy={e} />
      <Ranked title={`${w.name} against the others`} sides={result.enemies} values={view.rows[weapon]} limit={result.limit} skip={enemy} onPick={(i) => onPick({ kind: 'pair', weapon: w.id, enemy: result.enemies[i].id })} />
      <Ranked title={`Others against ${e.name}`} sides={result.weapons} values={view.rows.map((r) => r[enemy])} limit={result.limit} skip={weapon} onPick={(i) => onPick({ kind: 'pair', weapon: result.weapons[i].id, enemy: e.id })} />
      <details className={`${shared.sources} ${shared.sec}`}><summary>Where this was read</summary><div><p>{dateWords(result.ranAt)}</p><p>{result.title}, read from {result.file}</p></div></details>
    </article>
  );
}
