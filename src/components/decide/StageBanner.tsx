'use client';

/**
 * One slim line at the top of the stage saying who the open decision is waiting on, when it is not the owner
 * ("With your agent: your note '…' sent 16:16; waiting for the next round"), and under it, once, the agent's reply to
 * the owner's latest note ("Your agent replied 16:24: Round 2 posted …"). Nothing when the decision simply waits on you
 * and the agent has said nothing since your last note.
 */
import { bannerText, clock, type DecisionStatus } from './decisionStatus';
import { StatusMark } from './StatusMark';

export function StageBanner({ status, progress }: { status: DecisionStatus; progress?: { done: number; total: number } }) {
  const line = bannerText(status, progress);
  // Only while the decision is back with the owner: a deferred line already quotes the reply, and an answered decision
  // or one with a newer note out does not need the old reply.
  const reply = status.kind === 'waiting-on-you' || status.kind === 'new-round' ? status.reply : undefined;
  if (!line && !reply) return null;
  return (
    <div className="dc-banner" data-testid="dc-banner" data-status={status.kind} role="status">
      {line && (
        <p className="dc-banner-line" title={line}>
          <StatusMark kind={status.kind} />
          <span className="dc-banner-text">{line}</span>
        </p>
      )}
      {reply && (
        <p className="dc-banner-reply" data-testid="dc-agent-reply" data-state={reply.state} title={reply.note}>
          <b>{reply.state === 'failed' ? 'Your agent could not do it' : 'Your agent replied'} {clock(reply.settledAt ?? reply.createdAt)}</b>
          <span className="dc-banner-text">{reply.note}</span>
        </p>
      )}
    </div>
  );
}
