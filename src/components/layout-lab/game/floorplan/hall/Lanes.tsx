'use client';

/** The two lanes under the headline: every open problem, "Your move" (a person moves it) beside "Claude Code's move". */
import type { ReactNode } from 'react';
import { User } from 'lucide-react';
import type { Blocker, StatusSnapshot } from '@pof-std/contracts';
import { PencilGlyph } from '../DecisionMark';
import { lanesOf, rankWords } from '../planModel';
import type { GameStatus } from '../useGameStatus';
import { LaneRow } from './LaneRow';

function Lane({ id, title, icon, rows, aside, snap, act, onOpen, topId }: {
  id: string; title: string; icon: ReactNode; rows: Blocker[]; aside: string; snap: StatusSnapshot;
  act: GameStatus['act']; onOpen: (dimension: string) => void; topId?: string;
}) {
  return (
    <section className="fp-lane" aria-labelledby={id} data-testid={id}>
      <div className="fp-lane-head">
        {icon}<h4 id={id}>{title}</h4><span className="fp-count">{rows.length}</span>
        <span className="fp-lane-aside">{aside}</span>
      </div>
      {rows.length === 0 ? <p className="fp-lane-empty">Nothing here.</p> : (
        <ol className="fp-lane-rows">
          {rows.map((b) => <LaneRow key={b.id} b={b} snap={snap} act={act} onOpen={onOpen} top={b.id === topId} />)}
        </ol>
      )}
    </section>
  );
}

export function Lanes({ snap, act, onOpen, topId }: {
  snap: StatusSnapshot; act: GameStatus['act']; onOpen: (dimension: string) => void; topId?: string;
}) {
  const { mine, agent } = lanesOf(snap);
  const n = snap.blockers.length;
  return (
    <div className="fp-lanes">
      <Lane id="fp-lane-you" title="Your move" icon={<User size={17} strokeWidth={2.2} aria-hidden />} rows={mine}
        aside={rankWords(mine, n)} snap={snap} act={act} onOpen={onOpen} topId={topId} />
      <Lane id="fp-lane-agent" title="Claude Code’s move" icon={<PencilGlyph size={16} />} rows={agent}
        aside={agent.length ? 'Claude Code works these' : ''} snap={snap} act={act} onOpen={onOpen} />
    </div>
  );
}
