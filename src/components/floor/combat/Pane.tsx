'use client';

/** The pane: what to know with nothing chosen, else the chosen pair, weapon or enemy, or that it is not there. */
import type { ReactNode } from 'react';
import type { FloorCombat } from '@/lib/floor/model/combat';
import shared from '../story/Story.module.css';
import type { FloorSource } from '../data/floorSource';
import { Know } from './Know';
import { PairPane } from './PairPane';
import { SidePane } from './SidePane';
import { choose, type Chosen } from './place';
import type { Shown } from './useCombatShown';

export interface PaneProps {
  combat: FloorCombat; shown: Shown; source: FloorSource; gameId: string; chosen: Chosen | null; phone: boolean; onPick: (c: Chosen) => void;
  /** Where a chosen pair stands in a list of the pane. */
  steps: ReactNode;
}

export function Pane({ combat, shown, source, gameId, chosen, phone, onPick, steps }: PaneProps) {
  if (!chosen) return <Know combat={combat} shown={shown} gameId={gameId} onPick={onPick} warned={phone} />;
  const { result } = shown;
  const weapon = chosen.kind === 'enemy' ? -1 : result.weapons.findIndex((x) => x.id === chosen.weapon);
  const enemy = chosen.kind === 'weapon' ? -1 : result.enemies.findIndex((x) => x.id === chosen.enemy);
  const gone = (chosen.kind !== 'enemy' && weapon < 0) || (chosen.kind !== 'weapon' && enemy < 0);
  return (
    <>
      <button type="button" className={shared.back} data-role="combat-back" onClick={() => choose(null)}>{'\u2190'} {phone ? 'Back' : 'What to know'}</button>
      {gone ? (
        <p className={shared.note} role="status" data-role="combat-gone">That {chosen.kind === 'pair' ? 'pair' : chosen.kind} is not in the test {'\u201C'}{result.title}{'\u201D'}.</p>
      ) : chosen.kind === 'pair' ? (
        <>
          {steps}
          <PairPane shown={shown} weapon={weapon} enemy={enemy} source={source} gameId={gameId} onPick={onPick} />
        </>
      ) : (
        <SidePane key={`${chosen.kind}:${weapon}:${enemy}`} shown={shown} weapon={weapon} enemy={enemy} source={source} gameId={gameId} onPick={onPick} all={phone} />
      )}
    </>
  );
}
