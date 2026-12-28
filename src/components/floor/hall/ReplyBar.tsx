/**
 * The fixed reply bar (prototype `hall.js` `dock` / `submitLabel`): the response type, the note, Skip and Confirm.
 * Under it, one line says what Enter will write and through which door, or why nothing can be sent from here.
 */
import { forwardRef } from 'react';
import type { Entry } from './docket';
import type { Draft, ReplyMode, ReplyPlan } from './reply';
import { isPlainAnswer, isReadOnly, modesOf, wordlessPick } from './reply';
import { finishLabel, finishable, keptOf } from './finish';
import { Icon } from './Icon';
import w from './Work.module.css';
import ui from './ui.module.css';
import { Tooltip } from '@/components/ui/Tooltip';

export interface ReplyBarProps {
  e: Entry;
  q: Draft;
  plan: ReplyPlan;
  recorded?: string;
  sending: boolean;
  onAgain: () => void;
  onNote: (note: string) => void;
  onMode: (m: ReplyMode) => void;
  onExpand: () => void;
  onSkip: () => void;
  onConfirm: () => void;
  onRecord: () => void;
  onJump: (id: string) => void;
  /** Opens the council form; only on an open question with no council already working. */
  onCouncil?: () => void;
}

export const ReplyBar = forwardRef<HTMLTextAreaElement, ReplyBarProps>(function ReplyBar(
  { e, q, plan, recorded, sending, onAgain, onNote, onMode, onExpand, onSkip, onConfirm, onRecord, onJump, onCouncil }, noteRef,
) {
  // A council run is watched and stopped on its own card; nothing is answered from here.
  if (e.op?.kind === 'council-run') {
    return (
      <div className={w.dock} data-role="hall-reply-bar">
        <div className={w.dockRow}>
          <span className={ui.by}>A council run is watched here; there is nothing to answer.</span>
          <span className={ui.spacer} />
          <button type="button" className={`${ui.btn} ${ui.primary}`} onClick={onSkip}>Next <Icon name="arrow" /></button>
        </div>
      </div>
    );
  }
  if (recorded || isReadOnly(e, q)) {
    const linked = e.linkedId ? e.linkedId : undefined;
    return (
      <div className={w.dock} data-role="hall-reply-bar">
        <div className={w.dockRow}>
          {e.op?.kind === 'inbox' && recorded ? <span className={ui.by}>Recorded · {recorded}</span> : recorded || e.answered ? (
            <>
              <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={onAgain}><Icon name="reset" size={16} /> Answer again</button>
              <span className={ui.by}>{recorded ? `Recorded · ${recorded}` : `${e.answered}. ${e.op?.status === 'reviewed' ? 'Only a newer failure comes back to you.' : 'The agent has not applied it yet; a new answer replaces it.'}`}</span>
            </>
          ) : e.kind === 'decision' ? <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={() => onMode('own')}><Icon name="note" /> Revise answer</button>
              : linked ? <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={() => onJump(linked)}>Open the decision <Icon name="ext" /></button>
                : <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={onRecord}><Icon name="clock" /> See record</button>}
          <span className={ui.spacer} />
          <button type="button" className={`${ui.btn} ${ui.primary}`} onClick={onSkip}>Next <Icon name="arrow" /></button>
        </div>
      </div>
    );
  }
  if (plan.closed) {
    return (
      <div className={w.dock} data-role="hall-reply-bar">
        <div className={w.dockRow}>
          <span className={ui.by} data-testid="hall-says">{plan.says}</span>
          <span className={ui.spacer} />
          {e.castIn ? <a className={`${ui.btn} ${ui.bordered}`} href={e.castIn}>Voice room <Icon name="ext" size={14} /></a> : null}
          <button type="button" className={`${ui.btn} ${ui.primary}`} onClick={onSkip}>Next <Icon name="arrow" /></button>
        </div>
      </div>
    );
  }
  const plain = isPlainAnswer(e);
  /** Dismissing sends no words, so there is no field to type into. */
  const dismiss = plan.write?.door === 'status/actions' && plan.write.body.kind === 'dismiss';
  const modes = modesOf(e, q);
  const current = modes.find(([k]) => k === q.mode) ?? modes[0];
  const placeholder = plan.placeholder ?? (q.mode === 'own' ? 'Write your answer…' : q.mode === 'ask' ? 'What should change?' : q.mode === 'park' ? 'Optional note…' : e.kind === 'voice' ? 'Add a casting note…' : e.kind === 'op' ? 'Optional note, sent with your answer…' : 'Optional direction for the agent…');
  return (
    <div className={w.dock} data-role="hall-reply-bar">
      <div className={w.dockRow}>
        {plain || dismiss ? <><span className={ui.by}>{dismiss ? 'The agent could not apply this.' : wordlessPick(e, q) ? 'What you write above goes with it.' : 'Write your answer above, or choose 1 or 2.'}</span><span className={ui.spacer} /></> : (
          <div className={w.compose}>
            {modes.length > 1 ? (
              <label className={w.mode}>
                <Icon name="note" size={16} /> {current[1]} <Icon name="more" size={13} />
                <select aria-label="Response type" value={current[0]} onChange={(ev) => onMode(ev.target.value as ReplyMode)}>
                  {modes.map(([k, n]) => <option key={k} value={k}>{n}</option>)}
                </select>
              </label>
            ) : <span className={w.mode}><Icon name="note" size={16} /> {current[1]}</span>}
            {plan.noWords ? <span className={ui.spacer} /> : (
              <>
                <textarea ref={noteRef} className={w.note} rows={1} aria-label={placeholder} placeholder={placeholder} value={q.note} onChange={(ev) => onNote(ev.target.value)} />
                <Tooltip content="Expand editor"><button type="button" className={`${ui.btn} ${ui.sq}`} aria-label="Expand editor" onClick={onExpand}><Icon name="expand" size={16} /></button></Tooltip>
              </>
            )}
          </div>
        )}
        {q.mode !== 'kept' && finishable(e, q) ? <button type="button" className={`${ui.btn} ${ui.bordered}`} data-testid="hall-finish" onClick={() => onMode('kept')}>{finishLabel(keptOf(e, q).length)}</button> : null}
        {onCouncil && q.mode === 'ask' ? <button type="button" className={`${ui.btn} ${ui.bordered}`} data-testid="hall-council-open" onClick={onCouncil}>Ask a council…</button> : null}
        <Tooltip content="Skip for now (J)"><button type="button" className={`${ui.btn} ${ui.skip}`} onClick={onSkip}>Skip</button></Tooltip>
        <button type="button" className={`${ui.btn} ${ui.primary}`} disabled={!plan.valid || sending} onClick={onConfirm} data-testid="hall-confirm">
          {sending ? 'Sending…' : plan.label} <Icon name="arrow" size={18} />
        </button>
      </div>
      <Tooltip content={plan.says} multiline>
      <div className={`${w.says} ${q.mode === 'kept' ? w.saysAll : ''}`} data-testid="hall-says">
        {plan.write ? null : <b>Not sent · </b>}{plan.says}
      </div>
      </Tooltip>
    </div>
  );
});
