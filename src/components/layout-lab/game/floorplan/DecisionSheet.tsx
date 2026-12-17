'use client';

/**
 * L2: one decision in full (the tested decision sheet). What is asked and how it stands; where the answer came from
 * (who decided, when, the source it was taken from, the newest evidence) and whether an agent may still change it;
 * the answer itself and the owner's options; every open problem on it as a problem panel; and what happened here,
 * newest first. The room's other decisions sit at the side so the next one is one click away. Back goes to the plan.
 */
import type { ReactNode } from 'react';
import { ArrowLeft, FileText, LayoutGrid } from 'lucide-react';
import type { StatusSnapshot } from '@pof-std/contracts';
import { DecisionMark, MarkGlyph, PencilGlyph } from './DecisionMark';
import { DecisionControls } from './DecisionControls';
import { ClickNoteLine, ProblemPanel } from './ProblemPanel';
import { MARK_LABEL, ago, decisionClick, isYou, planDecisions } from './model';
import type { GameStatus } from './useGameStatus';

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return <div className="fp-fact"><dt className="fp-caps">{label}</dt><dd>{children}</dd></div>;
}

export function DecisionSheet({ snap, dimension, act, onBack, onOpen }: {
  snap: StatusSnapshot; dimension: string; act: GameStatus['act']; onBack: () => void; onOpen: (dimension: string) => void;
}) {
  const all = planDecisions(snap);
  const d = all.find((x) => x.id === dimension);
  if (!d) {
    return (
      <section className="fp-sheet-page" data-testid="fp-decision" aria-label="Decision not found">
        <button type="button" className="fp-btn focus-ring" onClick={onBack}><ArrowLeft size={16} aria-hidden />Whole plan</button>
        <p className="fp-detail">This decision is not in the game’s status ({dimension}).</p>
      </section>
    );
  }
  const area = snap.areas.find((a) => a.id === d.area);
  const p = d.provenance;
  const ev = p?.evidence;
  const history = snap.history.filter((h) => h.dimension === dimension).slice(0, 12);
  const room = all.filter((x) => x.area === d.area);
  const pending = new Set(room.filter((x) => decisionClick(snap, x.id, x.label)?.state === 'pending').map((x) => x.id));
  const by = p?.decidedBy ? (isYou(p.decidedBy) ? 'You' : p.decidedBy) : null;

  return (
    <div className="fp-l2" data-testid="fp-decision" data-dimension={dimension}>
      <div className="fp-l2-main">
        <div className="fp-nav">
          <button type="button" className="fp-btn focus-ring" onClick={onBack}><ArrowLeft size={16} aria-hidden />
            <LayoutGrid size={16} aria-hidden />Whole plan</button>
        </div>
        <section className="fp-card" aria-labelledby="fp-l2-title">
          <div className="fp-l2-head">
            <div>
              <span className="fp-caps fp-crumb">{area?.label ?? d.area} › {d.label}</span>
              <h3 id="fp-l2-title" className="fp-l2-title">{d.label}</h3>
              <p className="fp-question">{d.question}</p>
            </div>
            <div className="fp-l2-state" data-testid="fp-l2-state" data-state={d.state}>
              <span className="fp-l2-word"><MarkGlyph kind={d.state} size={30} />{MARK_LABEL[d.state]}</span>
              {d.problems.map((b) => (
                <span key={b.id} className="fp-l2-but">
                  <MarkGlyph kind={b.severity === 'blocked' ? 'blocked' : 'attention'} size={16} />
                  <span>but {b.severity === 'blocked' ? 'blocked' : 'needs attention'}: <b>{b.title}</b></span>
                </span>
              ))}
            </div>
          </div>
          <dl className="fp-facts">
            <Fact label="Decided by">{by ?? <span className="fp-muted">not recorded</span>}</Fact>
            <Fact label="When">{p?.decidedAt ? ago(p.decidedAt, snap.asOf) : <span className="fp-muted">not recorded</span>}</Fact>
            <Fact label="Can agents change it?">{d.state === 'locked' ? <><MarkGlyph kind="locked" size={16} />No: locked</> : 'Yes, until it is locked'}</Fact>
            <Fact label="Where it came from">
              {p?.source ? <span className="fp-source" data-testid="fp-source"><FileText size={15} aria-hidden />{p.source}</span>
                : <span className="fp-muted">no source recorded</span>}
            </Fact>
          </dl>
          <p className="fp-evidence" data-testid="fp-evidence">
            <b className="fp-caps">Evidence</b>
            {ev ? <><MarkGlyph kind={ev.passed ? 'evidenced' : 'blocked'} size={18} />
              <b>{ev.name}</b>{ev.runRef && <span className="fp-mono">#{ev.runRef}</span>}
              {ev.checked && <span><span className="fp-caps">checked</span> {ev.checked}</span>}
              <span><span className="fp-caps">when</span> {ago(ev.at, snap.asOf)}</span>
              <span><span className="fp-caps">result</span> <b>{ev.passed ? 'passed' : 'failed'}</b></span></>
              : <span className="fp-muted">{d.state === 'evidenced' ? 'proven; no run on record' : 'none yet: decided, not proven'}</span>}
          </p>
          <div className="fp-answer">
            <b className="fp-caps">{d.answer ? 'Answer' : d.proposal ? 'Proposed' : 'Answer'}</b>
            <span className="fp-answer-text" data-testid="fp-answer">
              {d.answer ?? (d.proposal ? <><PencilGlyph size={16} />{d.proposal}</> : <span className="fp-muted">nothing decided yet</span>)}
            </span>
          </div>
          {d.reason && <p className="fp-detail"><b className="fp-caps">Why</b> {d.reason}</p>}
          <DecisionControls dimension={dimension} d={d} act={act} />
          <ClickNoteLine note={decisionClick(snap, dimension, d.label)} />
        </section>
        {d.problems.map((b) => <ProblemPanel key={b.id} b={b} snap={snap} act={act} />)}
        <section className="fp-card" aria-labelledby="fp-l2-history">
          <h4 id="fp-l2-history" className="fp-caps">What happened here, newest first</h4>
          {history.length === 0 ? <p className="fp-muted">Nothing recorded yet.</p> : (
            <ol className="fp-history">
              {history.map((h) => (
                <li key={h.id}><span className="fp-history-who">{isYou(h.who) ? 'You' : h.who}</span><span>{h.what}</span><span className="fp-age">{ago(h.at, snap.asOf)}</span></li>
              ))}
            </ol>
          )}
        </section>
      </div>
      <aside className="fp-l2-side" aria-label={`${area?.label ?? d.area} decisions`}>
        <span className="fp-caps">{area?.label ?? d.area}</span>
        <ul>
          {room.map((x) => (
            <li key={x.id} data-current={x.id === dimension || undefined}>
              <DecisionMark d={x} onOpen={onOpen} pending={pending.has(x.id)} size={18} />
              <span aria-hidden="true">{x.label}</span>
            </li>
          ))}
        </ul>
      </aside>
    </div>
  );
}
