'use client';

/**
 * The open room's pulse, derived by Poof (never written by the agent), in four cells across the top of the hall:
 * Decisions (a meter: settled solid, drafted hatched, open dashed, with the counts in words), Problems (how many, how
 * many blocked, the oldest's age, how many are yours), Evidence (age of the newest check, failing ones; "no evidence
 * yet" when nothing was measured, and "stale" past the limit, never shown as current), and Changes (one column per day
 * over two weeks, the total, and the newest change in words).
 */
import type { StatusSnapshot } from '@pof-std/contracts';
import { ago, type PlanArea } from '../model';
import { ageWords, PULSE_DAYS, pulseOf, STALE_DAYS } from '../pulseModel';
import { clipWords } from './clip';

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function PulseBand({ snap, area }: { snap: StatusSnapshot; area: PlanArea }) {
  const p = pulseOf(snap, area);
  const { decisions: d, problems: pr, evidence: ev, changes: ch } = p;
  const pct = (n: number) => `${d.total ? (100 * n) / d.total : 0}%`;
  const peak = Math.max(1, ...ch.days);
  const last = ch.last ? clipWords(`${ch.last.what}`, 64) : null;
  return (
    <ul className="fp-pulse" data-testid="fp-pulse" aria-label={`${area.label} at a glance`}>
      <li className="fp-pulse-cell" data-cell="decisions">
        <span className="fp-pulse-k">Decisions</span>
        <span className="fp-pulse-v"><b>{d.settled}</b> of {d.total} settled</span>
        <span className="fp-pulse-meter" role="img" aria-label={`${d.settled} settled, ${d.drafted} drafted, ${d.open} open`}>
          {d.settled > 0 && <i data-seg="settled" style={{ width: pct(d.settled) }} />}
          {d.drafted > 0 && <i data-seg="drafted" style={{ width: pct(d.drafted) }} />}
          {d.open > 0 && <i data-seg="open" style={{ width: pct(d.open) }} />}
        </span>
        <span className="fp-pulse-s">{[d.drafted && `${d.drafted} drafted`, d.open && `${d.open} open`].filter(Boolean).join(' · ') || 'nothing waiting'}</span>
      </li>
      <li className="fp-pulse-cell" data-cell="problems" data-level={pr.blocked ? 'blocked' : pr.open ? 'attention' : 'clear'}>
        <span className="fp-pulse-k">Problems</span>
        <span className="fp-pulse-v">{pr.open ? <><b>{pr.open}</b> open{pr.blocked ? <> · <span className="fp-pulse-flag">{pr.blocked} blocked</span></> : null}</> : <><i aria-hidden="true">✓</i> none open</>}</span>
        <span className="fp-pulse-s">{pr.open ? `${pr.mine ? `${pr.mine} yours · ` : ''}oldest ${pr.oldestDays === null ? 'undated' : pr.oldestDays === 0 ? 'opened today' : `open ${ageWords(pr.oldestDays)}`}` : 'nothing in the way'}</span>
      </li>
      <li className="fp-pulse-cell" data-cell="evidence" data-level={ev.checks === 0 ? 'none' : ev.failing ? 'failing' : ev.stale ? 'stale' : 'fresh'}>
        <span className="fp-pulse-k">Evidence</span>
        <span className="fp-pulse-v">{ev.checks === 0 ? 'none measured yet' : <><b>{ev.checks - ev.failing}</b> of {plural(ev.checks, 'check')} pass</>}</span>
        <span className="fp-pulse-s">{ev.newestDays === null ? 'nothing here is proven by a check' : ev.stale
          ? `stale: newest ${ageWords(ev.newestDays)} old (limit ${STALE_DAYS} days)` : `newest ${ev.newestDays === 0 ? 'today' : `${ageWords(ev.newestDays)} ago`}`}{ev.failing ? ` · ${ev.failing} failing` : ''}</span>
      </li>
      <li className="fp-pulse-cell" data-cell="changes">
        <span className="fp-pulse-k">Changes, {PULSE_DAYS} days</span>
        <span className="fp-pulse-v"><b>{ch.total}</b> {ch.total === 1 ? 'change' : 'changes'}
          <span className="fp-pulse-days" role="img" aria-label={`changes per day, oldest first: ${ch.days.join(', ')}`}>
            {ch.days.map((n, i) => <i key={i} style={{ height: `${n ? Math.max(18, (100 * n) / peak) : 6}%` }} data-zero={n === 0 || undefined} />)}
          </span>
        </span>
        <span className="fp-pulse-s" title={ch.last?.what}>{ch.last && last ? `${last.text} · ${ago(ch.last.at, snap.asOf)}` : 'no change in two weeks'}</span>
      </li>
    </ul>
  );
}
