'use client';

/**
 * A thought open in the hall (third level, like a decision): breadcrumb "What needs you › <room> › <title>", a header
 * with the kind, the state in words and the owner's own words (folded after three lines), the parts as a timeline
 * (title, "you review" / "runs without you", state), then the chosen part's items (`ThoughtItems`; the current part by
 * default, earlier ones read-only). On a part waiting for review: **Approve**, **Send back** (a note is required) and
 * the pick of each `pick` item. A stuck or interrupted thought shows its reason with **Resume**; any live thought can
 * be cancelled behind a confirm. Every move posts through `useThoughtMoves`; nothing changes until the snapshot does.
 */
import { useRef, useState } from 'react';
import { THOUGHT_ENDED, THOUGHT_KIND_LABEL, type StatusSnapshot, type Thought } from '@pof-std/contracts';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { InlineErrorRetry } from '@/components/modules/shared/InlineErrorRetry';
import { Breadcrumb } from '../hall/Breadcrumb';
import { useStudioMedia } from '../hall/useStudioMedia';
import { roomLabel } from '../planModel';
import { sinceWords } from '../productionModel';
import { ThoughtItems, thoughtFileUrl } from './ThoughtItems';
import { StateMark } from './ThoughtRow';
import { RESUMABLE, STATE_WORD, TROUBLE, reasonOf, reviewable, timelineOf } from './thoughtModel';
import { useThoughtMoves } from './useThoughtMoves';

function Body({ snap, t }: { snap: StatusSnapshot; t: Thought }) {
  const moves = useThoughtMoves(snap.gameId);
  const { media, refetch } = useStudioMedia(snap.gameId, snap.asOf);
  const steps = timelineOf(t);
  const [viewIndex, setViewIndex] = useState<number | null>(null);
  const shown = steps.find((s) => s.part.index === (viewIndex ?? t.partIndex)) ?? steps[steps.length - 1];
  const part = shown?.part;
  const [folded, setFolded] = useState(true);
  const [sendBack, setSendBack] = useState(false);
  const [note, setNote] = useState('');
  const [confirm, setConfirm] = useState(false);
  const canReview = !!part && reviewable(t, part);
  const busy = moves.busy !== null;
  const live = !THOUGHT_ENDED.has(t.state);
  const last = useRef<(() => void) | null>(null);
  const send = (move: () => void) => { last.current = move; move(); };
  const pick = (itemId: string, variantId: string) => {
    if (!part) return;
    send(() => { void moves.review(t.id, { action: 'pick', partIndex: part.index, itemId, variantId }).then((r) => { if (r.ok) refetch(); }); });
  };
  const approve = () => { if (part) send(() => { void moves.review(t.id, { action: 'approve', partIndex: part.index }); }); };
  const resume = () => send(() => { void moves.resume(t.id); });
  const back = () => {
    const text = note.trim();
    if (!part || !text) return;
    send(() => {
      void moves.review(t.id, { action: 'send-back', partIndex: part.index, note: text }).then((r) => {
        if (r.ok) { setSendBack(false); setNote(''); }
      });
    });
  };
  const longText = t.text.split('\n').length > 3 || t.text.length > 280;
  return (
    <div className="fp-thall-body fp-hall-pad">
      <header className="fp-thall-head">
        <p className="fp-kicker"><StateMark t={t} />{THOUGHT_KIND_LABEL[t.kind]}<span>{STATE_WORD[t.state]} · {sinceWords(t.updatedAt, snap.asOf)}</span></p>
        <h3 className="fp-thall-title">{t.title}</h3>
        <blockquote className="fp-thall-text" data-folded={(longText && folded) || undefined}>{t.text}</blockquote>
        {longText && (
          <button type="button" className="fp-qrow-more focus-ring" aria-expanded={!folded} onClick={() => setFolded((f) => !f)}>
            {folded ? 'Show all' : 'Less'}
          </button>
        )}
        {TROUBLE.has(t.state) && <p className="fp-thall-reason" data-testid="fp-thought-reason">{STATE_WORD[t.state]}: {reasonOf(t)}</p>}
      </header>
      <ol className="fp-ttimeline" aria-label="Parts">
        {steps.map((s) => (
          <li key={s.part.index} data-state={s.part.state} data-current={s.current || undefined}>
            <button type="button" className="fp-ttimeline-hit focus-ring" aria-pressed={s === shown} onClick={() => setViewIndex(s.part.index)}>
              <span className="fp-ttimeline-n">{s.n}</span>
              <b>{s.part.title}</b>
              <span>{s.gate} · {s.state}</span>
            </button>
          </li>
        ))}
      </ol>
      {part && (
        <section className="fp-tpart" aria-label={`Part ${shown.n}: ${part.title}`} data-testid="fp-thought-part" data-part={part.index}>
          {part.note && <p className="fp-tpart-note">Your note: {part.note}</p>}
          <ThoughtItems items={part.items} media={media} canPick={canReview} busy={busy} onPick={pick}
            fileUrl={(p) => thoughtFileUrl(snap.gameId, t.id, p)} />
        </section>
      )}
      {sendBack && canReview && (
        <form className="fp-tsendback" onSubmit={(e) => { e.preventDefault(); back(); }}>
          <label className="fp-tc-label" htmlFor={`fp-sendback-${t.id}`}>What should change?</label>
          <textarea id={`fp-sendback-${t.id}`} className="fp-tc-text focus-ring-inset" rows={3} maxLength={2000} value={note}
            onChange={(e) => setNote(e.target.value)} />
          <div className="fp-tc-actions">
            <button type="button" className="fp-btn fp-btn-quiet focus-ring" onClick={() => setSendBack(false)}>Keep it</button>
            <button type="submit" className="fp-btn focus-ring" disabled={!note.trim() || busy}>
              {moves.busy === 'review:send-back' ? 'Sending…' : 'Send back with this note'}
            </button>
          </div>
        </form>
      )}
      {moves.error && <InlineErrorRetry message={moves.error} onRetry={() => last.current?.()} onDismiss={moves.dismiss} />}
      <div className="fp-thall-actions">
        {canReview && !sendBack && (
          <>
            <button type="button" className="fp-btn fp-btn-primary focus-ring" disabled={busy} onClick={approve}>
              {moves.busy === 'review:approve' ? 'Sending…' : 'Approve'}
            </button>
            <button type="button" className="fp-btn focus-ring" disabled={busy} onClick={() => setSendBack(true)}>Send back</button>
          </>
        )}
        {RESUMABLE.has(t.state) && (
          <button type="button" className="fp-btn fp-btn-primary focus-ring" disabled={busy} onClick={resume}>
            {moves.busy === `resume:${t.id}` ? 'Sending…' : 'Resume'}
          </button>
        )}
        {live && (
          <button type="button" className="fp-btn fp-btn-quiet fp-thall-cancel focus-ring" disabled={busy} onClick={() => setConfirm(true)}>
            Cancel thought
          </button>
        )}
      </div>
      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} title="Cancel this thought?"
        description={`Claude Code stops working on “${t.title}”. Its branch is kept; nothing is merged into the game.`}
        confirmLabel="Cancel thought" cancelLabel="Keep working"
        onConfirm={() => moves.cancel(t.id)} />
    </div>
  );
}

export function ThoughtHall({ snap, id, onHome, onRoom }: {
  snap: StatusSnapshot; id: string; onHome: () => void; onRoom: (area: string) => void;
}) {
  const t = (snap.thoughts ?? []).find((x) => x.id === id);
  return (
    <div className="fp-thall" data-testid="fp-thought-hall" data-thought={id} data-state={t?.state}>
      <Breadcrumb crumbs={[{ label: 'What needs you', onClick: onHome }, ...(t ? [{ label: roomLabel(t.room), onClick: () => onRoom(t.room) }] : []),
        { label: t?.title ?? 'Thought' }]} onClose={onHome} closeLabel={`Close ${t?.title ?? 'the thought'}`} />
      {t ? <Body key={t.id} snap={snap} t={t} />
        : <p className="fp-not-drawn fp-hall-pad">This thought is no longer in the plan (it ended more than a week ago).</p>}
    </div>
  );
}
