'use client';

/**
 * The Daily run hall: an overview in rows, not cards. What agents are doing now (running, quiet, paused), what is
 * planned next, and what finished this week, one bullet row each (title, the room it is for, when); the notes, commit
 * ids and times open in the third layer. Beside it the activity the status itself records (the newest history lines,
 * by day). With no runs written, it says so and shows the activity.
 */
import { useState } from 'react';
import type { StatusSnapshot } from '@pof-std/contracts';
import { roomLabel } from '../planModel';
import { RUN_WORD, dailyRunOf, sinceWords, type RunView } from '../productionModel';
import { FpModal } from './FpModal';

const ACTIVITY = 24;

function whenOf(r: RunView, asOf: string): string {
  if (r.look === 'planned') return `planned ${sinceWords(r.w.startedAt, asOf)}`;
  if (r.look === 'done' || r.look === 'failed') return sinceWords(r.w.endedAt ?? r.w.updatedAt, asOf);
  return `updated ${sinceWords(r.w.updatedAt, asOf)}`;
}

function RunRow({ r, asOf, onOpen }: { r: RunView; asOf: string; onOpen: () => void }) {
  const when = whenOf(r, asOf);
  return (
    <li className="fp-runrow" data-look={r.look}>
      <button type="button" className="fp-runrow-hit focus-ring" onClick={onOpen} aria-label={`${RUN_WORD[r.look]}: ${r.w.title}, ${when}. Open.`}>
        <i aria-hidden className="fp-live-dot" />
        <span className="fp-runrow-title">{r.w.title}</span>
        {r.look !== 'running' && r.look !== 'done' && r.look !== 'planned' && <span className="fp-runrow-tag">{RUN_WORD[r.look]}</span>}
        <span className="fp-runrow-room">{r.w.room ? roomLabel(r.w.room) : ''}</span>
        <span className="fp-runrow-when">{when}</span>
      </button>
    </li>
  );
}

function RunList({ title, runs, asOf, empty, onOpen }: { title: string; runs: RunView[]; asOf: string; empty?: string; onOpen: (r: RunView) => void }) {
  if (!runs.length && !empty) return null;
  return (
    <section className="fp-runsec" aria-label={title}>
      <h4 className="fp-side-h">{title} <span className="fp-side-aside">{runs.length || ''}</span></h4>
      {runs.length ? <ul className="fp-runrows">{runs.map((r) => <RunRow key={r.w.id} r={r} asOf={asOf} onOpen={() => onOpen(r)} />)}</ul>
        : <p className="fp-runsec-empty">{empty}</p>}
    </section>
  );
}

export function RunHall({ snap }: { snap: StatusSnapshot }) {
  const [open, setOpen] = useState<RunView | null>(null);
  const d = dailyRunOf(snap);
  const lines = snap.history.slice(0, ACTIVITY);
  const days = [...new Set(lines.map((h) => h.at.slice(0, 10)))];
  const none = !d.now.length && !d.planned.length && !d.today.length && !d.earlier.length;
  return (
    <div className="fp-runhall" data-testid="fp-run-hall">
      <div className="fp-runhall-main">
        {none ? (
          <p className="fp-not-drawn">No agent has reported work yet. Claude Code logs each lane or task with logWork when it is planned, starts and ends.</p>
        ) : (
          <>
            <RunList title="Now" runs={d.now} asOf={snap.asOf} empty="Nobody is working on the game right now." onOpen={setOpen} />
            <RunList title="Planned" runs={d.planned} asOf={snap.asOf} empty="Nothing planned yet." onOpen={setOpen} />
            <RunList title="Finished this week" runs={[...d.today, ...d.earlier]} asOf={snap.asOf} onOpen={setOpen} />
          </>
        )}
      </div>
      <aside className="fp-runhall-feed" aria-label="Recent activity">
        <h4 className="fp-side-h">Activity <span className="fp-side-aside">newest {lines.length}</span></h4>
        {days.map((day) => (
          <section key={day} className="fp-feedday">
            <h5>{day}</h5>
            <ul>
              {lines.filter((h) => h.at.startsWith(day)).map((h) => (
                <li key={h.id}><span className="fp-mono">{h.at.slice(11, 16)}</span><span title={h.what}>{h.what}</span><span>{h.who}</span></li>
              ))}
            </ul>
          </section>
        ))}
      </aside>
      {open && (
        <FpModal open onClose={() => setOpen(null)} title={open.w.title}>
          <dl className="fp-runmodal">
            <dt>State</dt><dd>{RUN_WORD[open.look]}{open.look === 'quiet' ? ` (no update for ${sinceWords(open.w.updatedAt, snap.asOf).replace(' ago', '')})` : ''}</dd>
            <dt>By</dt><dd>{open.w.by}</dd>
            {open.w.room && <><dt>Room</dt><dd>{roomLabel(open.w.room)}</dd></>}
            <dt>{open.look === 'planned' ? 'Planned' : 'Started'}</dt><dd>{open.w.startedAt.slice(0, 16).replace('T', ' ')}</dd>
            <dt>Updated</dt><dd>{open.w.updatedAt.slice(0, 16).replace('T', ' ')}</dd>
            {open.w.endedAt && <><dt>Ended</dt><dd>{open.w.endedAt.slice(0, 16).replace('T', ' ')}</dd></>}
            <dt>Note</dt><dd>{open.w.note ?? '—'}</dd>
          </dl>
        </FpModal>
      )}
    </div>
  );
}
