'use client';

/** The pages that stand beside the rooms of the plan: what may be out of date, and the studies of the design. */
import { STALE_ROOM, STALE_TITLE } from '@/lib/game-net/place';
import { inStudies, STUDIES, STUDIES_ROOM, STUDIES_TITLE, studyOf } from '@/lib/studies/list';
import type { FloorAt } from '@/lib/floor/url';
import { PlaceLink } from '../shared/PlaceLink';
import netStyles from '../net/GameNet.module.css';
import { StaleLayer, StudiesLayer } from './layers';

/** The page at this address with its name; undefined where a room of the plan or something else stands. */
export function besideOf(at: FloorAt): { id: string; label: string } | undefined {
  if (at.layer !== 'room') return undefined;
  if (at.room === STALE_ROOM) return { id: STALE_ROOM, label: STALE_TITLE };
  if (!inStudies(at.room)) return undefined;
  return { id: at.room, label: STUDIES.find((s) => s.id === studyOf(at.room))?.title ?? STUDIES_TITLE };
}

export function BesideLayer({ room, gameId, className, onBack }: { room: string; gameId: string; className: string; onBack: () => void }) {
  return (
    <div className={className} tabIndex={-1} data-current-layer>
      {room === STALE_ROOM ? <StaleLayer key={gameId} gameId={gameId} onBack={onBack} />
        : <StudiesLayer key={gameId} gameId={gameId} room={room} onBack={onBack} />}
    </div>
  );
}

/** Their doors on the plan. */
export function BesideDoors() {
  return (
    <div className={netStyles.planLinks}>
      <PlaceLink className={netStyles.planLink} at={{ layer: 'room', room: STALE_ROOM }}>{STALE_TITLE}</PlaceLink>
      <PlaceLink className={netStyles.planLink} at={{ layer: 'room', room: STUDIES_ROOM }}>{STUDIES_TITLE}</PlaceLink>
    </div>
  );
}
