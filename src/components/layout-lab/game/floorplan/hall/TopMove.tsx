'use client';

/**
 * The hall's headline when nothing is selected. When a person has a move: the first problem only a person can move (its
 * choices post as on every problem panel; what each one leads to is its hover text and its described-by line, not a
 * paragraph under it), one line of cause, the long detail behind "Details". Else the decision asked now (accept Claude
 * Code's pick, decide for me, or open it). Else nothing needs the owner, and the headline says so plainly, with what
 * Claude Code has in hand and how many drafts wait for a read (the draft list under it carries the quick buttons):
 * Claude Code's own problem is never presented as what needs the owner.
 * Every control is off from the click until its post resolves: a ref guards the gap before React draws the disabled
 * state, so one click is one post (a fast double click once wrote three identical history lines). A question's pick is
 * drawn through /decide's Markdown parser, with the decision's Studio picture or live round under it.
 */
import { useCallback, useId, useRef, useState } from 'react';
import { ArrowRight, ChevronDown } from 'lucide-react';
import type { StatusSnapshot } from '@pof-std/contracts';
import { InlineErrorRetry } from '@/components/modules/shared/InlineErrorRetry';
import { Keynote, MarkGlyph } from '../DecisionMark';
import { ChoiceButtons, ClickNoteLine } from '../ProblemPanel';
import { decisionClick, moverOf, problemClick } from '../model';
import { areaLabel, draftIds, lanesOf, topMoveOf, type TopMove as Top } from '../planModel';
import { Inline } from '@/components/decide/inlineMarkdown';
import { useActionRunner, type ActionRunner } from '../useActionRunner';
import type { GameStatus, OwnerActionBody } from '../useGameStatus';
import { useStudioMedia } from './useStudioMedia';
import { DecisionMedia } from './VariantStrip';

function Details({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  if (!text) return null;
  return (
    <>
      <button type="button" className="fp-btn fp-btn-quiet fp-details-btn focus-ring" aria-expanded={open} aria-controls={id}
        onClick={() => setOpen((o) => !o)} data-testid="fp-top-details">
        Details<ChevronDown size={15} aria-hidden data-open={open || undefined} />
      </button>
      <p id={id} className="fp-top-text" hidden={!open}>{text}</p>
    </>
  );
}

/**
 * What the headline is about: a problem a person moves (the first by rank), else the question asked now, else null (the
 * owner has nothing to do, whatever Claude Code is working on).
 */
export function ownerTopOf(snap: StatusSnapshot): Top {
  const { mine } = lanesOf(snap);
  const top = topMoveOf(snap);
  if (mine.length > 0) return top?.kind === 'problem' && moverOf(top.b).needsHuman ? top : { kind: 'problem', b: mine[0] };
  if (top?.kind === 'question') return top;
  return snap.dominant?.kind === 'question' ? { kind: 'question', q: snap.dominant } : null;
}

/** `useActionRunner` with a synchronous in-flight guard: a second run before the first post resolves is dropped. */
export function useOnceRunner(act: GameStatus['act']): ActionRunner {
  const base = useActionRunner(act);
  const inFlight = useRef(false);
  const { run: baseRun } = base;
  const run = useCallback(async (key: string, body: OwnerActionBody): Promise<boolean> => {
    if (inFlight.current) return false;
    inFlight.current = true;
    try { return await baseRun(key, body); } finally { inFlight.current = false; }
  }, [baseRun]);
  const retry = useCallback(() => { if (base.error) void run(base.error.key, base.error.body); }, [base.error, run]);
  return { ...base, run, retry };
}

export function TopMove({ snap, act, onOpen }: { snap: StatusSnapshot; act: GameStatus['act']; onOpen: (dimension: string) => void }) {
  const runner = useOnceRunner(act);
  const { media, refetch } = useStudioMedia(snap.gameId, snap.asOf);
  const top = ownerTopOf(snap);
  if (!top) {
    const agent = snap.blockers.length;
    const drafts = draftIds(snap).length;
    if (agent === 0 && drafts === 0) {
      return <p className="fp-top-calm" data-testid="fp-top-move"><MarkGlyph kind="evidenced" size={28} />Nothing waits on you. Nothing is in the way.</p>;
    }
    const line = [
      agent ? `Claude Code has the ${agent === 1 ? 'open problem' : `${agent} open problems`} in hand.` : 'Nothing is in the way.',
      drafts ? `${drafts} ${drafts === 1 ? 'draft waits' : 'drafts wait'} for your read: confirm what is right, change what is not.` : '',
    ].filter(Boolean).join(' ');
    return (
      <section className="fp-top" data-testid="fp-top-move" data-calm="true" aria-labelledby="fp-top-h">
        <p className="fp-kicker"><MarkGlyph kind="confirmed" size={16} />Your move<span>· none</span></p>
        <h3 id="fp-top-h" className="fp-headline">Nothing needs you right now</h3>
        <p className="fp-top-cause">{line}</p>
      </section>
    );
  }
  const off = runner.busy !== null;
  const dim = top.kind === 'problem' ? top.b.dimension : top.q.dimension;
  const d = snap.dimensions[dim];
  const area = areaLabel(snap, d?.area ?? dim.split('.')[0]);
  const open = (
    <button type="button" className="fp-btn focus-ring" onClick={() => onOpen(dim)}>Open {d?.label ?? dim}<ArrowRight size={15} aria-hidden /></button>
  );
  if (top.kind === 'question') {
    const q = top.q;
    return (
      <section className="fp-top" data-testid="fp-top-move" aria-labelledby="fp-top-h">
        <p className="fp-kicker"><MarkGlyph kind="asked" size={16} />What needs you<span>· a question for you · {area}</span></p>
        <h3 id="fp-top-h" className="fp-headline">{q.title}</h3>
        {q.proposal && <p className="fp-top-cause"><b>Claude Code’s pick:</b> <Inline text={q.proposal} /></p>}
        <DecisionMedia gameId={snap.gameId} dimension={q.dimension} name={d?.label ?? q.dimension} media={media[q.dimension]} onPicked={refetch} />
        <div className="fp-top-actions">
          {q.proposal && (
            <button type="button" className="fp-btn fp-btn-primary focus-ring" disabled={off}
              onClick={() => { void runner.run('accept', { kind: 'answer', dimension: q.dimension, value: q.proposal }); }}>
              {runner.busy === 'accept' ? 'Sending…' : 'Accept Claude Code’s pick'}
            </button>
          )}
          <button type="button" className="fp-btn focus-ring" disabled={off}
            onClick={() => { void runner.run('decide', { kind: 'decide-for-me', dimension: q.dimension }); }}>
            {runner.busy === 'decide' ? 'Sending…' : 'Decide for me'}
          </button>
          {open}
          <Details text={q.reason ?? ''} />
        </div>
        <ClickNoteLine note={d ? decisionClick(snap, q.dimension, d.label) : null} />
        {runner.error && <InlineErrorRetry message={runner.error.message} onRetry={runner.retry} onDismiss={runner.dismiss} />}
      </section>
    );
  }
  const b = top.b;
  const m = moverOf(b);
  const hasChoices = m.needsHuman && (b.action?.choices.length ?? 0) > 0;
  return (
    <section className="fp-top" data-testid="fp-top-move" data-mover={m.kind} aria-labelledby="fp-top-h">
      <p className="fp-kicker">
        <Keynote n={b.rank} severity={b.severity} mover={m} />What needs you
        <span>· {m.kind === 'you' ? 'your top move' : m.label} · {area}</span>
      </p>
      <h3 id="fp-top-h" className="fp-headline">{b.title}</h3>
      {b.cause && <p className="fp-top-cause" data-testid="fp-cause">{b.cause}</p>}
      <div className="fp-top-actions">
        {hasChoices ? <ChoiceButtons b={b} runner={runner} /> : open}
        {m.needsHuman && (
          <button type="button" className="fp-btn fp-btn-quiet focus-ring" disabled={off}
            onClick={() => { void runner.run('decide', { kind: 'decide-for-me', problemId: b.id }); }}>
            {runner.busy === 'decide' ? 'Sending…' : 'Let Claude Code decide'}
          </button>
        )}
        <Details text={[m.what !== b.title ? m.what : '', b.detail ?? ''].filter(Boolean).join('. ')} />
      </div>
      <ClickNoteLine note={problemClick(snap, b)} />
      {runner.error && <InlineErrorRetry message={runner.error.message} onRetry={runner.retry} onDismiss={runner.dismiss} />}
    </section>
  );
}
