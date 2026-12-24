/**
 * One council run as it stands: what happened and what the owner can do, each seat in words, Stop for the run and for
 * one seat (two presses, each saying what is kept), and what was used. A blind run names its models as a set only.
 */
import { useEffect, useState } from 'react';
import type { CouncilRunView } from '@/lib/council/view';
import { stopCouncil } from '@/lib/floor/hallWrites';
import { UI_TIMEOUTS } from '@/lib/constants';
import { invalidateFloor } from '../data/floorSource';
import { isWorking, runWords, seatUsage, seatWords, startedByWords, usageWords, resultWord } from './councilModel';
import { sampleAsked } from '../shell/sample';
import ui from './ui.module.css';
import c from './Council.module.css';

/** The time, recounted while something is working. */
function useNow(running: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!running) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, UI_TIMEOUTS.councilClockTick);
    return () => { clearTimeout(first); clearInterval(t); };
  }, [running]);
  return now;
}

const KEPT_RUN = 'Finished seats are kept. A page or picture already written is kept as unfinished; an answer still being written is lost. What was used stays used.';
const KEPT_SEAT = 'The other seats go on. A page or picture it already wrote is kept as unfinished; an answer still being written is lost.';

export function CouncilRunCard({ gameId, run, question }: { gameId: string; run: CouncilRunView; question: boolean }) {
  const working = isWorking(run);
  const now = useNow(working);
  /** `''` = the whole run, a seat's letter, or nothing asked. */
  const [ask, setAsk] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState('');
  const stop = async (seat: string) => {
    if (busy || sampleAsked()) return;
    setBusy(true);
    setFailed('');
    const r = await stopCouncil(gameId, run.runId, seat || undefined);
    setBusy(false);
    setAsk(null);
    if (!r.ok) setFailed(r.error);
    invalidateFloor(gameId);
  };
  const confirm = (seat: string) => (
    <div className={c.confirm}>
      <p>{seat ? KEPT_SEAT : KEPT_RUN}</p>
      <div className={c.actions}>
        <button type="button" className={`${ui.btn} ${ui.bordered}`} disabled={busy} onClick={() => { void stop(seat); }}>{busy ? 'Stopping…' : seat ? `Yes, stop seat ${seat}` : 'Yes, stop the run'}</button>
        <button type="button" className={`${ui.btn} ${ui.text}`} disabled={busy} onClick={() => setAsk(null)}>Keep it working</button>
      </div>
    </div>
  );
  return (
    <section className={c.card} data-role="hall-council-run" aria-label="Council run">
      <p role="status"><strong>{runWords(run, question)}</strong></p>
      <ul className={c.seats}>
        {run.seats.map((s) => (
          <li key={s.label}>
            <span className={ui.letter}>{s.label}</span>
            <span className={c.seatText}>
              <b>{s.name ?? `Seat ${s.label}`}</b>
              <span>{seatWords(s, now)}</span>
              {s.state === 'done' || s.inputTokens !== undefined ? <small>{seatUsage(s)}</small> : null}
            </span>
            {working && (s.state === 'pending' || s.state === 'running') && ask !== s.label
              ? <button type="button" className={`${ui.btn} ${ui.bordered}`} aria-label={`Stop seat ${s.label}`} onClick={() => setAsk(s.label)}>Stop seat</button> : null}
            {ask === s.label && working ? confirm(s.label) : null}
          </li>
        ))}
      </ul>
      {working ? (ask === '' ? confirm('') : <button type="button" className={`${ui.btn} ${ui.bordered} ${c.self}`} onClick={() => setAsk('')}>Stop the whole run</button>) : null}
      {failed ? <p role="alert" className={c.why}>{failed}</p> : null}
      <p className={ui.by}>Used so far: {usageWords(run)}</p>
      <p className={ui.by}>
        {startedByWords(run)}. Asked for {run.mode === 'judge' ? 'scores of an earlier run' : resultWord[run.kind]}.
        {run.blind ? ` Blind: which seat is which stays hidden. Models in it: ${run.models.join(', ')}.` : ''}
      </p>
      <p className={ui.by}>What a council says is an opinion. It marks nothing proven.</p>
    </section>
  );
}
