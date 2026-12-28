'use client';

/** The heading: how much was measured, the test run and way of measuring when there is a choice, the orders and the search. */
import { useEffect, useId, useMemo, type RefObject } from 'react';
import type { CombatSide, FloorCombat } from '@/lib/floor/model/combat';
import shared from '../story/Story.module.css';
import { count, type SortBy } from './model';
import type { Chosen } from './place';
import { runLabel } from './runName';
import { changeView, type CombatView } from './session';
import type { Shown } from './useCombatShown';
import s from './Combat.module.css';

const FOUND_MAX = 12;
interface Hit { kind: 'weapon' | 'enemy'; side: CombatSide }
const chosenFor = (h: Hit): Chosen => (h.kind === 'weapon' ? { kind: 'weapon', weapon: h.side.id } : { kind: 'enemy', enemy: h.side.id });

function Sort({ label, value, against, onChange }: { label: string; value: SortBy; against: string | null; onChange: (v: SortBy) => void }) {
  return (
    <label className={s.sort}>
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as SortBy)}>
        <option value="name">By name</option>
        <option value="fastest">Fastest first</option>
        <option value="slowest">Slowest first</option>
      </select>
      {value !== 'name' && <small data-role="sort-against">{against ? `against ${against}` : 'by the middle value'}</small>}
    </label>
  );
}

export function Head({ combat, shown, view, gameId, text, onText, onPick, onFirst, inputRef, phone }: {
  combat: FloorCombat; shown: Shown; view: CombatView; gameId: string; text: string; onText: (t: string) => void;
  onPick: (c: Chosen) => void; onFirst: (c: Chosen | null) => void; inputRef: RefObject<HTMLInputElement | null>; phone: boolean;
}) {
  const id = useId();
  const { result } = shown;
  const hits = useMemo(() => {
    const q = text.trim().toLowerCase();
    if (!q) return [];
    const of = (kind: Hit['kind'], sides: readonly CombatSide[]) => sides.filter((x) => x.name.toLowerCase().includes(q)).map((side): Hit => ({ kind, side }));
    return [...of('weapon', result.weapons), ...of('enemy', result.enemies)];
  }, [text, result]);
  useEffect(() => { onFirst(hits[0] ? chosenFor(hits[0]) : null); }, [hits, onFirst]);

  return (
    <header className={shared.head} data-role="combat-head">
      <div className={`${shared.title} ${s.chosenHides}`}>
        <h1>Combat lab</h1>
        <p>{count(result.weapons.length, 'weapon')} against {count(result.enemies.length, 'enemy', 'enemies')}</p>
      </div>
      <div className={`${shared.chips} ${s.chips}`}>
        {combat.results.length > 1 && (
          <label className={s.sort}>
            <span>Test run</span>
            <select value={result.id} onChange={(e) => changeView(gameId, { result: e.target.value, view: null, base: null, top: 0, left: 0 })}>
              {combat.results.map((r) => <option key={r.id} value={r.id}>{runLabel(r, combat.results)}</option>)}
            </select>
          </label>
        )}
        {result.views.length > 1 && (
          <div className={s.views} role="group" aria-label="Way of measuring">
            {result.views.map((v) => <button key={v.id} type="button" className={shared.chip} aria-pressed={v.id === shown.view.id} onClick={() => changeView(gameId, { view: v.id })}>{v.label}</button>)}
          </div>
        )}
        {!phone && <Sort label="Weapons" value={view.sortWeapons} against={shown.againstEnemy} onChange={(sortWeapons) => changeView(gameId, { sortWeapons })} />}
        {!phone && <Sort label="Enemies" value={view.sortEnemies} against={shown.againstWeapon} onChange={(sortEnemies) => changeView(gameId, { sortEnemies })} />}
      </div>
      <div className={`${shared.find} ${s.chosenHides}`}>
        <input ref={inputRef} type="search" value={text} placeholder="Find a weapon or an enemy" aria-label="Find a weapon or an enemy"
          aria-controls={text ? id : undefined} aria-keyshortcuts="f" onChange={(e) => onText(e.target.value)} />
        {text.trim() ? (
          <div id={id} className={shared.hits} data-role="combat-hits">
            {hits.slice(0, FOUND_MAX).map((h) => (
              <button key={`${h.kind}:${h.side.id}`} type="button" className={shared.row} onClick={() => onPick(chosenFor(h))}>
                <span><b>{h.side.name}</b><small>{h.kind === 'weapon' ? 'Weapon' : 'Enemy'}</small></span>
              </button>
            ))}
            {!hits.length && <p role="status">No weapon or enemy with these words.</p>}
            {hits.length > FOUND_MAX && <p role="status">and {hits.length - FOUND_MAX} more: add a word</p>}
          </div>
        ) : null}
      </div>
    </header>
  );
}
