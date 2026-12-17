'use client';

/**
 * The spotlight between the two rows of rooms (the tested L0 card, drawn as a revision cloud): the one thing that
 * matters most. A problem: its rank badge, title, the mover chip and the move (choices with their `then` lines, or what
 * the agent is doing), and on the right its CAUSE. When rank 1 is somebody else's (most often Claude Code's) and the
 * owner has a move further down, the owner's first move takes the card ("Your first move") and rank 1 is said in one
 * line above it. A question: the decision asked now, Claude Code's pick and why, and the three ways to answer.
 */
import { useState } from 'react';
import { ArrowRight, Maximize2 } from 'lucide-react';
import type { StatusSnapshot } from '@pof-std/contracts';
import { InlineErrorRetry } from '@/components/modules/shared/InlineErrorRetry';
import { Keynote, MarkGlyph } from './DecisionMark';
import { CauseLine, ClickNoteLine, MoveRow, MoverChip } from './ProblemPanel';
import { decisionClick, moverOf, problemClick, sevShort, spotlightOf } from './model';
import { useActionRunner, type ActionRunner, type GameStatus } from './useGameStatus';

interface Props { snap: StatusSnapshot; act: GameStatus['act']; onOpen: (dimension: string) => void }

function OpenFull({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="fp-ic focus-ring" aria-label={`Open ${label} in full`} title={`Open ${label} in full`} onClick={onClick}>
      <Maximize2 size={18} aria-hidden />
    </button>
  );
}

function ProblemCard({ snap, onOpen, runner }: Omit<Props, 'act'> & { runner: ActionRunner }) {
  const spot = spotlightOf(snap);
  if (!spot) return null;
  const { card: b, rankOne, firstMove } = spot;
  const d = snap.dimensions[b.dimension];
  const mine = moverOf(b).kind === 'you';
  return (
    <>
      {rankOne && (
        <button type="button" className="fp-rank1 focus-ring" onClick={() => onOpen(rankOne.dimension)}
          aria-label={`Problem ${rankOne.rank}: ${rankOne.title}. Open ${snap.dimensions[rankOne.dimension]?.label ?? rankOne.dimension}`}>
          <Keynote n={rankOne.rank} severity={rankOne.severity} mover={moverOf(rankOne)} />
          <MarkGlyph kind={rankOne.severity === 'blocked' ? 'blocked' : 'attention'} size={16} />
          <b>{rankOne.title}</b>
          <MoverChip b={rankOne} />
          <span className="fp-doing">{moverOf(rankOne).what.split(/;\s*/)[0]}</span>
          <ArrowRight size={16} aria-hidden className="fp-push" />
        </button>
      )}
      <div className="fp-spot-head">
        <Keynote n={b.rank} severity={b.severity} mover={moverOf(b)} size={40} />
        <div className="fp-spot-titles">
          <span className="fp-caps fp-crumb">
            <MarkGlyph kind={b.severity === 'blocked' ? 'blocked' : 'attention'} size={16} />
            {sevShort(b.severity)} · {d?.label ?? b.dimension}
          </span>
          <h3 id="fp-spot-title" className="fp-spot-title">{b.title}</h3>
        </div>
        <OpenFull label={d?.label ?? b.dimension} onClick={() => onOpen(b.dimension)} />
      </div>
      <div className="fp-spot-body">
        <div className="fp-spot-move">
          <MoveRow b={b} runner={runner} first={firstMove} compact />
          <ClickNoteLine note={problemClick(snap, b)} />
        </div>
        <div className="fp-spot-cause">
          <CauseLine b={b} />
          {b.detail && <p className="fp-detail">{b.detail}</p>}
        </div>
      </div>
      {!mine && !firstMove && (
        <p className="fp-spot-foot"><MarkGlyph kind="evidenced" size={20} />Nothing waits on you</p>
      )}
    </>
  );
}

function QuestionCard({ snap, onOpen, runner }: Omit<Props, 'act'> & { runner: ActionRunner }) {
  const [own, setOwn] = useState('');
  const q = snap.dominant?.kind === 'question' ? snap.dominant : null;
  if (!q) return null;
  const d = snap.dimensions[q.dimension];
  const area = snap.areas.find((a) => a.id === d?.area);
  const asks = Object.values(snap.dimensions).filter((x) => x.who === 'ask' && (x.state === 'open' || x.state === 'asked')).length;
  const send = (key: string, body: Parameters<ActionRunner['run']>[1]) => { void runner.run(key, body).then((ok) => { if (ok && key === 'own') setOwn(''); }); };
  return (
    <>
      <div className="fp-spot-head">
        <div className="fp-spot-titles">
          <span className="fp-caps fp-crumb">
            {d?.who === 'ask' && asks > 0 && <b className="fp-ordinal">Question 1 of {asks} for you</b>}
            <MarkGlyph kind="asked" size={16} />{area?.label ?? d?.area} › {d?.label ?? q.dimension}
          </span>
          <h3 id="fp-spot-title" className="fp-spot-title">{q.title}</h3>
        </div>
        <OpenFull label={d?.label ?? q.dimension} onClick={() => onOpen(q.dimension)} />
      </div>
      {q.reason && <p className="fp-why"><b>Why Claude Code picks this:</b> {q.reason}</p>}
      {q.proposal && <p className="fp-pick"><span className="fp-caps">Claude Code’s pick</span> {q.proposal}</p>}
      <form className="fp-ask" onSubmit={(e) => { e.preventDefault(); if (own.trim()) send('own', { kind: 'answer', dimension: q.dimension, value: own.trim() }); }}>
        <div className="fp-choice">
          <button type="button" className="fp-btn focus-ring" disabled={runner.busy !== null}
            onClick={() => send('decide', { kind: 'decide-for-me', dimension: q.dimension })}>Decide for me</button>
          <span className="fp-then">{q.proposal ? 'Claude Code decides: its pick is confirmed' : 'goes to Claude Code’s drafts'}</span>
        </div>
        <label className="fp-own">
          <span className="fp-sr">Your own words</span>
          <input value={own} onChange={(e) => setOwn(e.target.value)} placeholder="Your own words" className="focus-ring-inset" />
          <button type="submit" className="fp-btn focus-ring" disabled={runner.busy !== null || !own.trim()}>Answer</button>
        </label>
        {q.proposal && (
          <div className="fp-choice">
            <button type="button" className="fp-btn fp-btn-primary focus-ring" disabled={runner.busy !== null}
              onClick={() => send('accept', { kind: 'answer', dimension: q.dimension, value: q.proposal })}>
              Accept Claude Code’s pick <ArrowRight size={16} aria-hidden />
            </button>
            <span className="fp-then">becomes your answer</span>
          </div>
        )}
      </form>
      <ClickNoteLine note={d ? decisionClick(snap, q.dimension, d.label) : null} />
    </>
  );
}

export function Spotlight({ snap, act, onOpen }: Props) {
  const runner = useActionRunner(act);
  const kind = snap.dominant?.kind;
  return (
    <section className="fp-spot" data-kind={kind ?? 'none'} data-testid="fp-spotlight" aria-labelledby={kind ? 'fp-spot-title' : undefined}
      aria-label={kind ? undefined : 'Nothing is asked'}>
      {kind === 'blocker' && spotlightOf(snap) ? <ProblemCard snap={snap} onOpen={onOpen} runner={runner} />
        : kind === 'question' ? <QuestionCard snap={snap} onOpen={onOpen} runner={runner} />
          : <p className="fp-spot-calm"><MarkGlyph kind="evidenced" size={40} />Nothing is asked. Nothing is in the way.</p>}
      {runner.error && <InlineErrorRetry message={runner.error.message} onRetry={runner.retry} onDismiss={runner.dismiss} />}
    </section>
  );
}
