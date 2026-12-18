'use client';

/**
 * The hall with a decision open ("<Area> › <Decision>"): its own hall view under a compact decision strip when the agent
 * drew one (a cast sheet for Characters), else the full decision sheet; the room's other decisions as chips below.
 */
import type { StatusSnapshot } from '@pof-std/contracts';
import { HallBlocks } from '../blocks/Block';
import { DecisionSheet } from '../DecisionSheet';
import { decisionClick, planDecisions } from '../model';
import { areaLabel } from '../planModel';
import type { GameStatus } from '../useGameStatus';
import { Breadcrumb } from './Breadcrumb';
import { DecisionChips } from './DecisionChips';
import { DecisionStrip } from './DecisionStrip';

export function DecisionHall({ snap, dimension, act, onHome, onRoom, onOpen }: {
  snap: StatusSnapshot; dimension: string; act: GameStatus['act'];
  onHome: () => void; onRoom: (area: string) => void; onOpen: (dimension: string) => void;
}) {
  const all = planDecisions(snap);
  const d = all.find((x) => x.id === dimension);
  const areaId = d?.area ?? dimension.split('.')[0];
  const area = areaLabel(snap, areaId);
  const room = all.filter((x) => x.area === areaId);
  const pending = new Set(room.filter((x) => decisionClick(snap, x.id, x.label)?.state === 'pending').map((x) => x.id));
  const view = snap.views?.[dimension]?.hall;
  return (
    <div className="fp-dhall" data-testid="fp-decision-hall" data-dimension={dimension}>
      <Breadcrumb crumbs={[{ label: 'What needs you', onClick: onHome }, { label: area, onClick: () => onRoom(areaId) }, { label: d?.label ?? dimension }]}
        meta={d?.question} onClose={() => onRoom(areaId)} closeLabel={`Close ${d?.label ?? dimension}, back to ${area}`} />
      <div className="fp-hall-pad fp-hall-scroll">
        {d && view ? <>
          <DecisionStrip key={dimension} d={d} act={act} note={decisionClick(snap, dimension, d.label)} />
          <HallBlocks blocks={view} />
        </> : <DecisionSheet key={dimension} snap={snap} dimension={dimension} act={act} />}
        {room.length > 1 && <DecisionChips decisions={room} current={dimension} pending={pending} onOpen={onOpen} title={`${area} decisions`} />}
      </div>
    </div>
  );
}
