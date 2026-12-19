'use client';

/**
 * The Daily run hall: what agents are doing now (running, quiet, paused: one card each, newest first), what finished
 * today and earlier this week, and beside it the activity the status itself records (the newest history lines, by
 * day). A run opens its note and times in the third layer. With no runs written, it says so and shows the activity.
 */
import { useState } from 'react';
import type { StatusSnapshot } from '@pof-std/contracts';
import { roomLabel } from '../planModel';
import { RUN_WORD, dailyRunOf, sinceWords, type RunView } from '../productionModel';
import { FpModal } from './FpModal';

const ACTIVITY = 24;

function RunCard({ r, asOf, onOpen }: { r: RunView; asOf: string; onOpen: () => void }) {
  const when = r.look === 'done' || r.look === 'failed' ? `ended ${sinceWords(r.w.endedAt ?? r.w.updatedAt, asOf)}` : `updated ${sinceWords(r.w.updatedAt, asOf)}`;
  return (
    <li className="fp-runcard" data-look={r.look}>
      <button type="button" className="fp-runcard-hit focus-ring" onClick={onOpen} aria-label={`${RUN_WORD[r.look]}: ${r.w.title}, ${r.w.by}, ${when}. Open.`}>
        <span className="fp-runcard-top"><i aria-hidden className="fp-live-dot" /><b>{RUN_WORD[r.look]}</b><span>{r.w.room ? roomLabel(r.w.room) : ''}</span></span>
        <span className="fp-runcard-title">{r.w.title}</span>
        {r.w.note && <span className="fp-runcard-note">{r.w.note}</span>}
        <span className="fp-runcard-meta">{r.w.by} · {when}</span>
      </button>
    </li>
  );
}

function RunList({ title, runs, asOf, onOpen }: { title: string; runs: RunView[]; asOf: string; onOpen: (r: RunView) => void }) {
  if (!runs.length) return null;
  return (
    <section className="fp-runsec" aria-label={title}>
      <h4 className="fp-side-h">{title} <span className="fp-side-aside">{runs.length}</span></h4>
      <ul className="fp-rungrid">{runs.map((r) => <RunCard key={r.w.id} r={r} asOf={asOf} onOpen={() => onOpen(r)} />)}</ul>
    </section>
  );
}

export function RunHall({ snap }: { snap: StatusSnapshot }) {
  const [open, setOpen] = useState<RunView | null>(null);
  const d = dailyRunOf(snap);
  const lines = snap.history.slice(0, ACTIVITY);
  const days = [...new Set(lines.map((h) => h.at.slice(0, 10)))];
  const none = !d.now.length && !d.today.length && !d.earlier.length;
  return (
    <div className="fp-runhall" data-testid="fp-run-hall">
      <div className="fp-runhall-main">
        {none ? (
          <p className="fp-not-drawn">No agent has reported work yet. Claude Code logs each lane or task with logWork when it starts and ends.</p>
        ) : d.now.length === 0 ? <p className="fp-run-idle"><b>Nobody is working on the game right now.</b></p> : null}
        <RunList title="Now" runs={d.now} asOf={snap.asOf} onOpen={setOpen} />
        <RunList title="Finished today" runs={d.today} asOf={snap.asOf} onOpen={setOpen} />
        <RunList title="Earlier this week" runs={d.earlier} asOf={snap.asOf} onOpen={setOpen} />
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
            <dt>Started</dt><dd>{open.w.startedAt.slice(0, 16).replace('T', ' ')}</dd>
            <dt>Updated</dt><dd>{open.w.updatedAt.slice(0, 16).replace('T', ' ')}</dd>
            {open.w.endedAt && <><dt>Ended</dt><dd>{open.w.endedAt.slice(0, 16).replace('T', ' ')}</dd></>}
            <dt>Note</dt><dd>{open.w.note ?? '—'}</dd>
          </dl>
        </FpModal>
      )}
    </div>
  );
}
