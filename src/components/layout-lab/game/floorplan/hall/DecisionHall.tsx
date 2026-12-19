'use client';

/**
 * The hall with a decision open ("<Room> › <Decision>"). When the agent drew it a view (a cast sheet for Characters):
 * the compact decision strip over that view, with the problems on it and the room's other decisions in a side
 * column. Else the full decision sheet, the room's other decisions at the foot of its side column.
 */
import { roomOfDecision, type StatusSnapshot } from '@pof-std/contracts';
import { HallBlocks } from '../blocks/Block';
import { DecisionSheet } from '../DecisionSheet';
import { ProblemPanel } from '../ProblemPanel';
import { decisionClick, planDecisions } from '../model';
import { roomLabel } from '../planModel';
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
  const areaId: string = d?.room ?? roomOfDecision(dimension, dimension.split('.')[0]);
  const area = roomLabel(areaId);
  const room = all.filter((x) => x.room === areaId);
  const pending = new Set(room.filter((x) => decisionClick(snap, x.id, x.label)?.state === 'pending').map((x) => x.id));
  const view = snap.views?.[dimension]?.hall;
  const chips = room.length > 1
    ? <DecisionChips decisions={room} current={dimension} pending={pending} onOpen={onOpen} title={`${area} decisions`} /> : null;
  return (
    <div className="fp-dhall" data-testid="fp-decision-hall" data-dimension={dimension}>
      <Breadcrumb crumbs={[{ label: 'What needs you', onClick: onHome }, { label: area, onClick: () => onRoom(areaId) }, { label: d?.label ?? dimension }]}
        meta={view ? d?.question : undefined} onClose={() => onRoom(areaId)} closeLabel={`Close ${d?.label ?? dimension}, back to ${area}`} />
      {d && view ? (
        <div className="fp-split">
          <div className="fp-split-main fp-hall-pad">
            <DecisionStrip key={dimension} d={d} act={act} note={decisionClick(snap, dimension, d.label)} />
            <HallBlocks blocks={view} />
          </div>
          {(d.problems.length > 0 || chips) && (
            <aside className="fp-split-side" aria-label={`More on ${d.label}`}>
              {d.problems.map((b) => <ProblemPanel key={b.id} b={b} snap={snap} act={act} />)}
              {chips}
            </aside>
          )}
        </div>
      ) : (
        <div className="fp-hall-pad fp-hall-scroll">
          <DecisionSheet key={dimension} snap={snap} dimension={dimension} act={act} side={chips} />
        </div>
      )}
    </div>
  );
}
