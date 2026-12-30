/**
 * A thought's matter: the owner's own words, its parts as a short timeline, and what the part under review handed in.
 * The moves (approve, send back, pick, resume, cancel) are in the reply bar.
 */
import type { HandedView } from '@/lib/dispatch/handedView';
import { ApplyCommands } from './ApplyCommands';
import { HandedList } from '../thoughts/HandedList';
import { Prose } from './Prose';
import { Question, Related, type MatterProps } from './parts';
import { ThoughtItems } from './ThoughtItems';
import { thoughtView, WORKER_WORD, type ThoughtPartView, type ThoughtView } from './thoughtModel';
import { cap, hallDate, lasted, sentence } from './format';
import { at, atStr } from './json';
import { useNow } from './useNow';
import o from './Ops.module.css';
import t from './Thought.module.css';
import ui from './ui.module.css';

const PART_STATE: Record<string, string> = { todo: 'Not started', running: 'Being made', review: 'Waits for you', approved: 'Approved', 'sent-back': 'Sent back', stuck: 'Stuck' };
const PART_GATE: Record<string, string> = { review: 'you approve it', auto: 'goes on by itself' };

function Timeline({ parts, live, partIndex }: { parts: ThoughtPartView[]; live: boolean; partIndex: number }) {
  if (!parts.length) return null;
  return (
    <>
      <div className={ui.label}>Parts</div>
      <ol className={t.timeline} data-role="hall-thought-parts">
        {parts.map((p) => {
          // Nothing waits on a thought that has ended.
          const word = !live && (p.state === 'review' || p.state === 'running') ? 'Not finished' : PART_STATE[p.state] ?? p.state;
          // Who approves is said only while there is still something to come or to approve.
          const gate = live && p.state !== 'approved' && p.gate ? PART_GATE[p.gate] ?? p.gate : undefined;
          return (
            <li key={p.index} data-state={p.state} aria-current={p.index === partIndex ? 'step' : undefined}>
              {[p.title, word, gate].filter(Boolean).join(' · ')}
            </li>
          );
        })}
      </ol>
    </>
  );
}

/** What is happening on a thought that is being worked: for how long, and what its worker reported last and when. */
function Working({ view }: { view: ThoughtView }) {
  const now = useNow(true);
  const { since, note, at: said } = view.now ?? {};
  const lately = (iso: string) => lasted(now - Date.parse(iso));
  const part = view.current?.title ?? 'This part';
  const session = view.worker === 'session';
  return (
    <div data-role="hall-thought-now">
      <div className={`${ui.label} ${o.labelDeep}`}>Now</div>
      {since ? <Prose text={view.state === 'applying' ? `The checks and the merge have been running for ${lately(since)}.`
        : session ? `${part} went to your session ${lately(since)} ago.` : `${part} has been worked on for ${lately(since)}.`} /> : null}
      {note && said ? <><Prose text={note} /><p className={ui.by}>{`${cap(lately(said))} ago`}</p></>
        : view.state === 'running' ? <p className={ui.by}>{`No word from ${session ? 'it' : "Poof's agent"} yet.`}</p> : null}
    </div>
  );
}

export function ThoughtMatter(p: MatterProps) {
  const { e, d, jump } = p;
  const op = e.op;
  if (!op) return null;
  const view = thoughtView(e);
  const part = view.current;
  const recipe = at(op, 'recipe');
  const waiting = atStr(op, 'waitingOn');
  const reason = atStr(op, 'reason');
  const handed = at(op, 'handed') as HandedView | undefined;
  const earlier = view.parts.filter((x) => x.index !== view.partIndex && x.note);
  return (
    <>
      <Question title={e.name} lede={[
        cap(op.status), `Worked by ${WORKER_WORD[view.worker]}`, view.branch, op.at && hallDate(op.at, true),
        op.settledAt ? `Closed ${hallDate(op.settledAt)}` : '',
      ].filter(Boolean).join('  ·  ')} />
      <div className={t.body}>
        <article className={`${ui.card} ${o.paper} ${t.card}`}>
          <div className={ui.label}>Your words</div>
          <Prose text={op.detail} />
          {handed ? <><div className={`${ui.label} ${o.labelDeep}`}>Records you handed over</div><HandedList handed={handed} onOpen={p.openRoom} /></> : null}
          {view.unread ? <p className={ui.local} data-role="hall-session-unread">Sent to your session; it has not read it yet.</p> : null}
          {view.now ? <Working view={view} /> : null}
          {waiting && op.open ? <><div className={`${ui.label} ${o.labelDeep}`}>Waiting</div><Prose text={sentence(waiting)} /></> : null}
          {view.runs && view.live ? <ApplyCommands runs={view.runs} /> : null}
          {reason ? <><div className={`${ui.label} ${o.labelDeep}`}>{op.status === 'cancelled' ? 'Why it was cancelled' : 'Why it failed'}</div><Prose text={reason} /></> : null}
          {recipe ? <><h3>{atStr(recipe, 'title')}</h3><Prose text={atStr(recipe, 'summary')} /></> : null}
          <Timeline parts={view.parts} live={view.live} partIndex={view.partIndex} />
          {earlier.map((x) => <div key={x.index}><div className={ui.label}>Your note on {x.title}</div><Prose text={x.note} /></div>)}
          <Related label="Linked records" items={[d.byId.get(atStr(at(op, 'links'), 'work') ?? '')]} onJump={jump} />
        </article>
        {part && (part.items.length || part.note || part.applyFailed) ? (
          <section className={t.part} aria-label={part.title} data-role="hall-thought-part">
            <div className={ui.label}>{part.title}</div>
            {part.note ? <div className={ui.rounded}><strong>Your note</strong><Prose text={part.note} /></div> : null}
            {part.applyFailed ? <div className={ui.rounded}><strong>Applying the approved work failed</strong><Prose text={part.applyFailed} /></div> : null}
            <ThoughtItems {...p} items={part.items} canPick={view.state === 'review' && !p.recorded} />
          </section>
        ) : null}
      </div>
    </>
  );
}
