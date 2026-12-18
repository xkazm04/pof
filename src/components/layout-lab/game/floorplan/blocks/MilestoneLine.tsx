'use client';

/**
 * The Ship room's milestone line, drawn by Poof from `meta.milestones` + `meta.launchAt` (the agent keeps those
 * current; it does not draw them). One rule from the first milestone to launch: done milestones a solid diamond, the
 * rest an outline, a late one (its day passed, not done) a crossed diamond and the word "late", today a vertical tick.
 * Room: the rule and "next: <label> in N days". Hall: the rule with every label and day, and a list in date order.
 */
import type { Timeline, TimelineMark } from '../pulseModel';
import { fmtDay } from '../planModel';

const DAY = 86_400_000;
const inDays = (date: string, asOf: string) => Math.ceil((Date.parse(`${date}T00:00:00Z`) - Date.parse(asOf)) / DAY);
const stateWord = (m: TimelineMark) => (m.done ? 'done' : m.late ? 'late' : 'to come');

function Diamond({ m, size = 12 }: { m: TimelineMark; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 12 12" aria-hidden="true" className="fp-ms-glyph" data-ms={m.done ? 'done' : m.late ? 'late' : 'todo'}>
      <path d="M6 1L11 6L6 11L1 6Z" />
      {m.late && <path d="M4 4L8 8M8 4L4 8" className="fp-ms-x" />}
    </svg>
  );
}

function nextWords(t: Timeline, asOf: string): string {
  if (!t.next) return 'every milestone done';
  const n = inDays(t.next.date, asOf);
  return n < 0 ? `${t.next.label}: late by ${-n} ${-n === 1 ? 'day' : 'days'}` : `next: ${t.next.label} in ${n} ${n === 1 ? 'day' : 'days'}`;
}

export function MilestoneLine({ t, asOf, density }: { t: Timeline; asOf: string; density: 'room' | 'hall' }) {
  const done = t.marks.filter((m) => m.done).length;
  const sentence = `Milestones: ${done} of ${t.marks.length} done${t.late ? `, ${t.late} late` : ''}; ${nextWords(t, asOf)}`;
  const rule = (
    <div className="fp-ms-rule" role="img" aria-label={sentence} title={sentence}>
      <span className="fp-ms-past" style={{ width: `${t.today}%` }} />
      {t.marks.map((m) => (
        <span key={`${m.label}${m.date}`} className="fp-ms-mark" style={{ left: `${m.pct}%` }} title={`${m.label}: ${fmtDay(m.date)} (${stateWord(m)})`}>
          <Diamond m={m} size={density === 'hall' ? 14 : 11} />
        </span>
      ))}
      <span className="fp-ms-today" style={{ left: `${t.today}%` }} aria-hidden="true" />
    </div>
  );
  if (density === 'room') {
    return (
      <div className="fp-ms" data-density="room" data-block="milestones">
        <span className="fp-progress-cap" aria-hidden="true"><b>{done}/{t.marks.length}</b> milestones done{t.late ? <> · <span className="fp-ms-late">{t.late} late</span></> : null}</span>
        {rule}
        <span className="fp-rest-caption" aria-hidden="true">{nextWords(t, asOf)}</span>
      </div>
    );
  }
  return (
    <div className="fp-ms" data-density="hall" data-block="milestones">
      <div className="fp-block-title"><h5>Milestones to {t.marks[t.marks.length - 1]?.label ?? 'launch'}</h5>
        <span className="fp-block-aside">{done} of {t.marks.length} done{t.late ? ` · ${t.late} late` : ''} · {nextWords(t, asOf)}</span></div>
      {rule}
      <span className="fp-ms-ends" aria-hidden="true"><span>{fmtDay(t.start)}</span><span>today</span><span>{fmtDay(t.end)}</span></span>
      <ol className="fp-ms-list">
        {t.marks.map((m) => {
          const n = inDays(m.date, asOf);
          return (
            <li key={`${m.label}${m.date}`} data-ms={m.done ? 'done' : m.late ? 'late' : 'todo'}>
              <Diamond m={m} size={14} />
              <span className="fp-ms-label">{m.label}</span>
              <span className="fp-ms-day">{fmtDay(m.date)}</span>
              <span className="fp-ms-state">{m.done ? 'done' : m.late ? `late by ${-n} ${-n === 1 ? 'day' : 'days'}` : `in ${n} ${n === 1 ? 'day' : 'days'}`}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
