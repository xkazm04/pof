'use client';

/**
 * The Combat lab of one game, drawn from `FloorCombat` alone: the heading, the grid, and the pane beside it (what to know,
 * or the chosen pair, weapon or enemy). On a phone a list first, then what is chosen in it as a step of its own.
 */
import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { FloorCombat } from '@/lib/floor/model/combat';
import shared from '../story/Story.module.css';
import type { FloorSource } from '../data/floorSource';
import { Tip } from '../shared/Tip';
import { usePhone } from '../shared/usePhone';
import { testOf } from './compare';
import { Grid } from './Grid';
import { Head } from './Head';
import { Key } from './Key';
import { PhoneList } from './PhoneList';
import { Pane } from './Pane';
import { choose, chosenKey, type Chosen } from './place';
import { changeView, useCombatView, viewOf } from './session';
import { useCombatKeys } from './useCombatKeys';
import { useCombatShown } from './useCombatShown';
import { usePaneScroll } from './usePaneScroll';
import s from './Combat.module.css';

export interface CombatMapProps {
  combat: FloorCombat;
  source: FloorSource;
  gameId: string;
  /** What the address names; it may be gone. */
  chosen: Chosen | null;
  /** Leave the place (Esc with nothing chosen and nothing typed). */
  onBack: () => void;
}

export function CombatMap({ combat, source, gameId, chosen, onBack }: CombatMapProps) {
  const view = useCombatView(gameId);
  const phone = usePhone();
  const boardRef = useRef<HTMLDivElement>(null), inputRef = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const shown = useCombatShown(combat, view, chosen);

  // An order "against the chosen enemy" outlives choosing a pair of the same grid; clearing the choice drops it.
  useLayoutEffect(() => {
    if (!chosen) changeView(gameId, { againstEnemy: null, againstWeapon: null });
    else if (chosen.kind === 'enemy') changeView(gameId, { againstEnemy: chosen.enemy });
    else if (chosen.kind === 'weapon') changeView(gameId, { againstWeapon: chosen.weapon });
  }, [gameId, chosen]);

  // What is chosen anew is read from its top; what is come back to is where it was left.
  const pick = useCallback((next: Chosen) => { setText(''); changeView(gameId, { tops: { ...viewOf(gameId).tops, [chosenKey(next)]: 0 } }, true); choose(next); }, [gameId]);
  const scroller = usePaneScroll(gameId, chosenKey(chosen), phone);
  const back = () => { if (text) setText(''); else if (chosen) choose(null); else onBack(); };
  const [first, setFirst] = useState<Chosen | null>(null);
  useCombatKeys({ boardRef, inputRef, back, pickFirst: () => { if (first) pick(first); } });

  const pane = <Pane combat={combat} shown={shown} source={source} gameId={gameId} chosen={chosen} phone={phone} onPick={pick} />;
  return (
    <section className={`${shared.room} ${s.room}`} data-testid="floor-combat" data-pane={phone && chosen ? 'chosen' : undefined} aria-label="Combat lab" {...(phone ? scroller : {})}>
      <Head combat={combat} shown={shown} view={view} gameId={gameId} text={text} onText={setText} onPick={pick} onFirst={setFirst} inputRef={inputRef} phone={phone} />
      {phone ? (
        <div className={s.phone} data-role="combat-phone">
          {chosen ? pane : <PhoneList shown={shown} gameId={gameId} by={view.by} onPick={pick} know={pane} />}
        </div>
      ) : (
        <div className={shared.body}>
          <div className={shared.boardWrap}>
            <Grid gameId={gameId} weapons={shown.rows} enemies={shown.cols} scale={shown.scale} limit={shown.result.limit} chosen={chosen} boardRef={boardRef} onPick={pick} />
            <Key scale={shown.scale} limit={shown.result.limit} sorted={view.sortWeapons !== 'name' || view.sortEnemies !== 'name'}
              since={shown.compared && shown.compared !== 'unknown' && shown.changes?.changes.length ? testOf(shown.compared.before) : undefined} />
          </div>
          <aside className={shared.side} aria-label={chosen ? 'What is chosen' : 'What to know'} {...scroller}>{pane}</aside>
          <Tip boardRef={boardRef} selector='[role="gridcell"]' role="combat-tip" />
        </div>
      )}
    </section>
  );
}
