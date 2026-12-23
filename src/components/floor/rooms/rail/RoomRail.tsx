/**
 * The room's rail: the way back to the plan (Esc), "You are here", the
 * wing's rooms with their symbol and figure (an unmeasured room shows its honesty glyph, never a number), the
 * Graphics door, and the Combat lab door for a room built from the combat lab's tables. The rail keeps its locator; only the L0 minimap was removed (owner). `[ ]` is named in the footer,
 * beside the rooms it goes to.
 */
import { useEffect, useRef } from 'react';
import type { PlacedRoom, Plan } from '../../plan/draft';
import type { ArtResolver } from '../../plan/symbols';
import { variantFor } from '../../plan/symbols';
import { ArtImg } from '../parts/ArtImg';
import { Chevron } from '../parts/Icon';
import { railFigure } from '../model/rail';
import { PlanLocator } from './PlanLocator';
import s from './rail.module.css';

export interface RoomRailProps {
  current: string;
  group: string | null;
  wing: string;
  rooms: readonly PlacedRoom[];
  plan: Plan | null;
  art: ArtResolver;
  /** False for the synthetic scale set (no Graphics page). */
  graphics: boolean;
  onBack: () => void;
  onRoom?: (id: string) => void;
  onHall?: () => void;
  onGraphics?: () => void;
  /** The game's combat lab page (`/sim`), for a room built from the combat lab's tables; absent = no door. */
  combatHref?: string;
}

export function RoomRail({ current, group, wing, rooms, plan, art, graphics, onBack, onRoom, onHall, onGraphics, combatHref }: RoomRailProps) {
  const door = art('graphics');
  /** The wing's rooms are one tab stop, on the open room; the arrows move among them. */
  const onRail = rooms.some((r) => r.id === current);
  // On a phone the wing is one scrolling row: the open room is brought into it.
  const here = useRef<HTMLButtonElement>(null);
  useEffect(() => { here.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); }, [current, onRail]);
  return (
    <section className={s.rail} aria-label="Where you are" data-role="l1-rail">
      <button type="button" className={s.back} onClick={onBack} aria-label="Back to the Floor Plan" data-hint="Back to the floor plan (Esc)">
        <Chevron dir="left" size={18} />
        <span>Floor Plan</span>
        <kbd className={s.kbd}>Esc</kbd>
      </button>
      {plan && (
        <div className={s.planbox}>
          <div className={s.railh}>You are here</div>
          <PlanLocator plan={plan} current={current} onRoom={onRoom} onHall={onHall} />
        </div>
      )}
      {group && (
        <div className={`${s.railh} ${s.wing}`} data-wing={group}>
          <i />{wing} <b>{rooms.length}</b>
        </div>
      )}
      <nav className={s.sibs} aria-label="Rooms in this wing">
        {rooms.map((r) => {
          const a = art(r.s.symbol, variantFor(r.s.state));
          const fig = railFigure(r.s);
          return (
            <button
              key={r.id}
              ref={r.id === current ? here : undefined}
              type="button"
              className={s.sib}
              data-state={r.s.state}
              aria-current={r.id === current ? 'page' : undefined}
              data-rail=""
              tabIndex={r.id === (onRail ? current : rooms[0].id) ? 0 : -1}
              onClick={onRoom ? () => onRoom(r.id) : undefined}
            >
              <ArtImg src={a.src} fallback={a.fallback} />
              <span className={s.lsN}>{r.s.label}</span>
              <span className={s.lsV}>
                {fig ?? <span className={s.gl} role="img" aria-label={r.s.honest.word} data-hint={r.s.honest.word}>{r.s.honest.glyph}</span>}
              </span>
            </button>
          );
        })}
      </nav>
      {graphics && (
        <button type="button" className={s.door} onClick={onGraphics}>
          <ArtImg src={door.src} fallback={door.fallback} />
          <span>Graphics</span>
          <Chevron dir="right" size={14} />
        </button>
      )}
      {combatHref && (
        <a className={s.door} href={combatHref} data-testid="room-combat-lab" data-hint="Its tables, time to kill and arena sessions">
          <span>Combat lab</span>
          <Chevron dir="right" size={14} />
        </a>
      )}
    </section>
  );
}
