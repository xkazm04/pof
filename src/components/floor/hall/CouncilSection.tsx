/**
 * The council on a question: the form while the owner is asking, the run while one works or when the last one left
 * something to say (stopped, failed, partial), and one line when a run they watched has delivered its round.
 */
import { useEffect, useState } from 'react';
import type { Entry } from './docket';
import type { MatterProps } from './parts';
import { CouncilAsk } from './CouncilAsk';
import { CouncilRunCard } from './CouncilRunCard';
import { isWorking, latestRunOf } from './councilModel';
import ui from './ui.module.css';
import c from './Council.module.css';

/** Runs seen working by this page, so their result is told once. */
const watched = new Set<string>();

/** Whether a council can be asked here: an open question, with no run already working on it. */
export function canAskCouncil(d: MatterProps['d'], e: Entry): boolean {
  if (e.kind !== 'decision' || e.exploration?.state !== 'exploring' || e.choices.length) return false;
  const run = latestRunOf(d, e.exploration.id);
  return !run || !isWorking(run);
}

export function CouncilSection({ p, asking, onClose }: { p: MatterProps; asking: boolean; onClose: () => void }) {
  const { d, e, q } = p;
  const ex = e.exploration;
  const run = ex ? latestRunOf(d, ex.id) : undefined;
  const [told, setTold] = useState('');
  const working = !!run && isWorking(run);
  useEffect(() => { if (working && run) watched.add(run.runId); }, [working, run]);
  if (!ex) return null;
  const complete = !!run && !working && run.seats.every((s) => s.state === 'done');
  const delivered = complete && watched.has(run.runId) && told !== run.runId;
  // Once another round (yours or the agent's) came after the run, the question has moved on: the run stays in Operations.
  const ended = run?.seats.map((s) => s.endedAt ?? '').sort().at(-1) ?? '';
  const movedOn = e.rounds.some((r) => r.by !== 'council' && r.createdAt > ended);
  const current = working || (!!run && !complete && ex.state === 'exploring' && !movedOn);
  const newest = e.rounds.at(-1);
  return (
    <>
      {delivered ? (
        <div className={c.told} role="status" data-role="hall-council-done">
          <span>The council finished. Its options are round {newest?.n ?? 1}.</span>
          <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={() => { watched.delete(run.runId); setTold(run.runId); }}>OK</button>
        </div>
      ) : null}
      {asking && canAskCouncil(d, e) ? <CouncilAsk key={`${e.id}:${ex.id}`} gameId={d.gameId} e={e} q={q} onClose={onClose} /> : null}
      {current && run ? <CouncilRunCard key={run.runId} gameId={d.gameId} run={run} question /> : null}
    </>
  );
}
