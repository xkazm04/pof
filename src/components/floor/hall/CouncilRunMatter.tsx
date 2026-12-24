/** A council run in the Hall's operations: its brief, the run as it stands, its question, and what is not listed. */
import { CouncilRunCard } from './CouncilRunCard';
import { councilOf } from './councilModel';
import { Question, Related, type MatterProps } from './parts';
import { Prose } from './Prose';
import { count, hallDate } from './format';
import ui from './ui.module.css';
import c from './Council.module.css';

export function CouncilRunMatter({ e, d, jump }: MatterProps) {
  const run = councilOf(e.op);
  if (!e.op || !run) return null;
  const linked = e.linkedId ? d.byId.get(e.linkedId) : undefined;
  return (
    <>
      <Question title={e.op.title} lede={[hallDate(e.op.at, true), e.op.settledAt ? `Ended ${hallDate(e.op.settledAt, true)}` : ''].filter(Boolean).join('  ·  ')} />
      <div className={c.page}>
        {run.noGame ? <p className={c.why}>This run names no game Poof knows (its folder is in none), so it is shown in every game&apos;s Hall while it works.</p> : null}
        <section className={c.card} aria-label="Brief">
          <div className={ui.label}>Brief</div>
          <Prose text={run.brief} />
        </section>
        <CouncilRunCard gameId={d.gameId} run={run} question={run.startedBy === 'owner' && !!linked} />
        <Related label="The question it answers" items={[linked]} onJump={jump} />
        {run.notListed ? <p className={ui.by}>{count(run.notListed, 'older council run')} of this game {run.notListed === 1 ? 'is' : 'are'} not listed here.</p> : null}
        {run.unnamed ? <p className={ui.by}>{count(run.unnamed, 'finished council run')} {run.unnamed === 1 ? 'names' : 'name'} no game and {run.unnamed === 1 ? 'is' : 'are'} not listed in any Hall.</p> : null}
      </div>
    </>
  );
}
