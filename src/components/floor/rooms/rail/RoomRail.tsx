/**
 * The room's rail: the way back to the plan (Esc), "You are here", the
 * wing's rooms with their symbol and figure (an unmeasured room shows its honesty glyph, never a number), the
 * Graphics door, and the doors to the game's other pages this room has (`model/doors.ts`). The rail keeps its locator;
 * only the L0 minimap was removed (owner). `[ ]` is named in the footer, beside the rooms it goes to.
 */
import { useEffect, useRef } from 'react';
import type { PlacedRoom, Plan } from '../../plan/draft';
import type { ArtResolver } from '../../plan/symbols';
import { variantFor } from '../../plan/symbols';
import { ArtImg } from '../parts/ArtImg';
import { Chevron } from '../parts/Icon';
import type { RoomDoor } from '../model/doors';
import type { IntentProps } from '../../data/prefetch';
import { navigate } from '../../shell/route';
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
  /** The game's pages beside the Floor Plan that this room opens (Combat lab, Story map, `/voice`, `/art`). */
  doors?: readonly RoomDoor[];
  /** What hovering a door to a place of the Floor Plan starts reading. */
  doorIntent?: (at: NonNullable<RoomDoor['at']>) => IntentProps;
}

export function RoomRail({ current, group, wing, rooms, plan, art, graphics, onBack, onRoom, onHall, onGraphics, doors = [], doorIntent }: RoomRailProps) {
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
      {doors.map((d) => (
        <a key={d.id} className={s.door} href={d.href} data-testid={`room-${d.id}`} data-hint={d.hint} {...(d.at && doorIntent ? doorIntent(d.at) : {})}
          onClick={(e) => { if (!d.at || e.ctrlKey || e.metaKey || e.shiftKey || e.button !== 0) return; e.preventDefault(); navigate(d.at); }}>
          <span>{d.label}</span>
          <Chevron dir="right" size={14} />
        </a>
      ))}
    </section>
  );
}
