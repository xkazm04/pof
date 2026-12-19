'use client';

/**
 * One decision in full, drawn inside the hall (the tested decision sheet), read top-down: its state and area, its name
 * and question; the answer or Claude Code's draft; the owner's options right under it; why. Beside it (under it on a
 * narrow hall) where the answer came from as quiet facts (who, when, the source, whether agents may still change it,
 * the newest evidence), every open problem on it as a problem panel, and what happened here behind a disclosure.
 * The hall's breadcrumb carries the way back. Review draws its drafts with its own parts (`hall/Review*.tsx`) on the
 * same `DecisionControls`; `layout="single"` and `hotkeys` stay for any caller that wants this sheet one at a time.
 */
import { useId, useState, type ReactNode } from 'react';
import { ChevronDown, FileText } from 'lucide-react';
import type { StatusSnapshot } from '@pof-std/contracts';
import { MarkGlyph, PencilGlyph } from './DecisionMark';
import { DecisionControls } from './DecisionControls';
import { ClickNoteLine, ProblemPanel } from './ProblemPanel';
import { AGENT, MARK_LABEL, ago, decisionClick, isYou, planDecisions } from './model';
import { areaLabel } from './planModel';
import type { GameStatus } from './useGameStatus';

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return <div className="fp-fact"><dt>{label}</dt><dd>{children}</dd></div>;
}

function History({ snap, dimension }: { snap: StatusSnapshot; dimension: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const all = snap.history.filter((h) => h.dimension === dimension);
  const rows = all.slice(0, 12);
  return (
    <section className="fp-l2-history" aria-labelledby={`${id}-h`}>
      <h4 id={`${id}-h`}>
        <button type="button" className="fp-disclose focus-ring" aria-expanded={open} aria-controls={id} onClick={() => setOpen((o) => !o)}>
          <ChevronDown size={14} aria-hidden data-open={open || undefined} />What happened here<span className="fp-side-aside">{all.length}</span>
        </button>
      </h4>
      <div id={id} hidden={!open}>
        {rows.length === 0 ? <p className="fp-muted">Nothing recorded yet.</p> : (
          <ol className="fp-history">
            {rows.map((h) => (
              <li key={h.id}><span className="fp-history-who">{isYou(h.who) ? 'You' : h.who}</span><span>{h.what}</span><span className="fp-age">{ago(h.at, snap.asOf)}</span></li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}

export function DecisionSheet({ snap, dimension, act, onConfirmed, layout = 'split', hotkeys = false, side }: {
  snap: StatusSnapshot; dimension: string; act: GameStatus['act']; onConfirmed?: () => void;
  layout?: 'split' | 'single'; hotkeys?: boolean; side?: ReactNode;
}) {
  const d = planDecisions(snap).find((x) => x.id === dimension);
  if (!d) {
    return <p className="fp-detail" data-testid="fp-decision" role="status">This decision is not in the game’s status ({dimension}).</p>;
  }
  const p = d.provenance;
  const ev = p?.evidence;
  const by = p?.decidedBy ? (isYou(p.decidedBy) ? 'You' : p.decidedBy) : null;
  const drafted = !d.answer && !!d.proposal;

  return (
    <div className="fp-l2" data-testid="fp-decision" data-dimension={dimension} data-layout={layout}>
      <section className="fp-l2-main" aria-labelledby="fp-l2-title">
        <div className="fp-l2-head">
          <p className="fp-l2-state" data-testid="fp-l2-state" data-state={d.state}>
            <MarkGlyph kind={d.state} size={18} /><b>{MARK_LABEL[d.state]}</b><span>· {areaLabel(snap, d.area)}</span>
          </p>
          <h3 id="fp-l2-title" className="fp-l2-title">{d.label}</h3>
          <p className="fp-question">{d.question}</p>
          {d.problems.map((b) => (
            <p key={b.id} className="fp-l2-but">
              <MarkGlyph kind={b.severity === 'blocked' ? 'blocked' : 'attention'} size={14} />
              <span>{b.severity === 'blocked' ? 'Blocked' : 'Needs attention'}: {b.title}</span>
            </p>
          ))}
        </div>
        <div className="fp-answer" data-drafted={drafted || undefined}>
          <span className="fp-answer-label">{d.answer ? (by === 'You' ? 'Your answer' : 'The answer') : drafted ? `${AGENT}’s draft` : 'Answer'}</span>
          <p className="fp-answer-text" data-testid="fp-answer">
            {d.answer ?? (d.proposal ? <>{d.proposal}<span className="fp-answer-pencil"><PencilGlyph size={14} /></span></> : <span className="fp-muted">Nothing decided yet.</span>)}
          </p>
        </div>
        <DecisionControls dimension={dimension} d={d} act={act} onConfirmed={onConfirmed} hotkeys={hotkeys} />
        <ClickNoteLine note={decisionClick(snap, dimension, d.label)} />
        {d.reason && <p className="fp-detail"><b>Why:</b> {d.reason}</p>}
      </section>
      <div className="fp-l2-side">
        <dl className="fp-facts" aria-label="Where the answer came from">
          <Fact label="Where it came from">
            {p?.source ? <span className="fp-source" data-testid="fp-source"><FileText size={13} aria-hidden />{p.source}</span>
              : <span className="fp-muted">no source recorded</span>}
          </Fact>
          <Fact label={d.state === 'proposed' ? 'Drafted by' : 'Decided by'}>{by ?? <span className="fp-muted">not recorded</span>}{p?.decidedAt && <span className="fp-muted"> · {ago(p.decidedAt, snap.asOf)}</span>}</Fact>
          <Fact label="Agents may change it">{d.state === 'locked' ? <><MarkGlyph kind="locked" size={13} />No, locked</> : 'Yes, until it is locked'}</Fact>
          <div className="fp-fact" data-testid="fp-evidence">
            <dt>Evidence</dt>
            <dd>
              {ev ? <span className="fp-ev">
                <MarkGlyph kind={ev.passed ? 'evidenced' : 'blocked'} size={14} />
                <b>{ev.passed ? 'Passed' : 'Failed'}:</b> {ev.name}
                <span className="fp-muted">{[ev.checked && `checked ${ev.checked}`, ago(ev.at, snap.asOf), ev.runRef && `#${ev.runRef}`].filter(Boolean).join(' · ')}</span>
              </span> : <span className="fp-muted">{d.state === 'evidenced' ? 'proven; no run on record' : 'none yet: decided, not proven'}</span>}
            </dd>
          </div>
        </dl>
        {d.problems.map((b) => <ProblemPanel key={b.id} b={b} snap={snap} act={act} />)}
        <History snap={snap} dimension={dimension} />
        {side}
      </div>
    </div>
  );
}
