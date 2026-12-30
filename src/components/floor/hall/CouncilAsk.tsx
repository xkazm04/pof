/**
 * Asking a council for the next round of a question. Before anything can start, the owner reads which models at which
 * effort, how many CLI runs, what comes back, how long it may take, whose account it uses and that no price is known.
 * Nothing is chosen for them, and the start takes a second, separate press. The direction they type is kept for this
 * tab, per game and question, until a council is started with it.
 */
import { useEffect, useRef, useState } from 'react';
import type { CouncilFacts, PastUse, PresetFacts } from '@/lib/council/view';
import type { OutputKind } from '@/lib/council/types';
import { readCouncilFacts, sendHallWrite, UNANSWERED } from '@/lib/floor/hallWrites';
import { UI_TIMEOUTS } from '@/lib/constants';
import { invalidateFloor } from '../data/floorSource';
import { useFloorKeys } from '../keys';
import { readTab, writeTab } from '../shared/tabKept';
import { sampleAsked } from '../shell/sample';
import { hallMemory, isSending, useHallMemory } from './hallMemory';
import { resultWord } from './councilModel';
import { count, hallDate } from './format';
import type { Entry } from './docket';
import { draftsAfter, type Draft } from './reply';
import ui from './ui.module.css';
import c from './Council.module.css';

const clock = () => Date.now();

const KINDS: [OutputKind, string][] = [['text', 'Written answers'], ['image', 'Pictures'], ['spike', 'Web pages to try']];

/** The marks and option notes the owner has not sent yet: the council reads them, so they travel with the start. */
function verdictsOf(e: Entry, q: Draft) {
  const ids = new Set([...Object.keys(q.marks), ...Object.keys(q.notes).filter((k) => q.notes[k]?.trim())]);
  return [...ids].map((id) => {
    const note = q.notes[id]?.trim();
    const verdict = q.marks[id] ?? e.variants.find((b) => b.id === id)?.verdict;
    return { variantId: id, verdict: verdict === 'keep' || verdict === 'drop' ? verdict : 'none' as const, ...(note ? { note } : {}) };
  });
}

function Past({ p }: { p: PresetFacts }) {
  if (!p.past.length) return <p className={ui.by}>No earlier run with these models has reported what it used.</p>;
  const line = (u: PastUse) => `${hallDate(u.at)}, ${resultWord[u.kind]}: ${(u.inputTokens ?? 0).toLocaleString('en-US')} tokens in, ${(u.outputTokens ?? 0).toLocaleString('en-US')} out${u.reported < u.seats ? ` (${u.reported} of ${u.seats} seats reported)` : ''}`;
  return (
    <div className={ui.by}>
      What earlier runs with these models used, not what this one will ({p.past.length} of {count(p.pastRuns, 'run')} shown):
      <ul className={c.list}>{p.past.map((u) => <li key={u.at}>{line(u)}</li>)}</ul>
    </div>
  );
}

export function CouncilAsk({ gameId, e, q, onClose }: { gameId: string; e: Entry; q: Draft; onClose: () => void }) {
  const [facts, setFacts] = useState<CouncilFacts | null>(null);
  const [unread, setUnread] = useState('');
  const [tries, setTries] = useState(0);
  const [preset, setPreset] = useState('');
  const [kind, setKind] = useState<OutputKind>(() => (e.rounds.at(-1)?.variants[0]?.kind as OutputKind | undefined) ?? 'text');
  const wordsKey = `pof:hall-council:${gameId}:${e.exploration?.id}`;
  const [direction, setDirection] = useState(() => readTab(wordsKey) ?? q.note);
  /** When the first press was made. */
  const [armed, setArmed] = useState(0);
  const [said, setSaid] = useState('');
  const root = useRef<HTMLElement>(null);
  const sending = isSending(useHallMemory(gameId));

  useEffect(() => {
    let live = true;
    void readCouncilFacts(gameId).then((r) => {
      if (!live) return;
      if (r.ok) setFacts(r.data); else setUnread(r.error);
    });
    return () => { live = false; };
  }, [gameId, tries]);
  useEffect(() => {
    root.current?.focus({ preventScroll: true });
    root.current?.scrollIntoView?.({ block: 'start' });
  }, []);

  const chosen = facts?.presets.find((p) => p.id === preset);
  const works = chosen?.kinds[kind].ok === true;
  const ready = !!chosen && works && !!direction.trim() && !sending;
  const runs = chosen?.seats.length ?? 0;
  // While the form is open the Hall's keys rest, so no Enter or Space meant for it sends the reply below; Escape closes it.
  useFloorKeys({ scopes: ['map', 'hall', 'dialog'] }, { 'dialog.close': onClose });
  const change = (fn: () => void) => { setArmed(0); setSaid(''); fn(); };

  const start = async () => {
    // A double click on the first button must not reach the second.
    if (!ready || !chosen || !e.exploration || clock() - armed < UI_TIMEOUTS.arrivalGuard) return;
    if (sampleAsked()) { setSaid('Not started: this page shows sample data.'); return; }
    const body = { explorationId: e.exploration.id, verdicts: verdictsOf(e, q), more: { direction: direction.trim(), preset: chosen.id, kind } };
    const says = `Ask the council ${chosen.label} for a new round`;
    const was = hallMemory.of(gameId), key = was.log.length + 1, sent = was.drafts[e.id];
    hallMemory.change(gameId, (k) => ({ ...k, log: [{ key, entryId: e.id, name: e.name, action: 'Ask a council', says, decides: false, status: 'sending', at: new Date().toISOString(), stays: true }, ...k.log] }));
    const w = { door: 'studio/submit' as const, body, says };
    const r = await sendHallWrite(gameId, w);
    const lost = !r.ok && r.error === UNANSWERED;
    hallMemory.change(gameId, (k) => ({
      // The reply bar must not go on offering the same words as a new round: Enter would ask for it twice.
      drafts: r.ok ? draftsAfter(k.drafts, e.id, sent, w) : k.drafts,
      log: k.log.map((x) => (x.key === key ? { ...x, status: r.ok ? 'recorded' as const : lost ? 'unanswered' as const : 'refused' as const, result: r.ok ? r.data.summary : r.error, warning: r.ok ? r.data.warning : undefined } : x)),
    }));
    if (r.ok || lost) invalidateFloor(gameId);
    // Sent words do not come back. An unanswered send may not have arrived, so they stay.
    if (r.ok) writeTab(wordsKey, null);
    if (r.ok && !r.data.warning) { onClose(); return; }
    setArmed(0);
    setSaid(r.ok ? r.data.summary : lost ? r.error : `Not started. ${r.error}`);
  };

  return (
    <section ref={root} tabIndex={-1} className={c.card} data-role="hall-council-ask" aria-label="Ask a council">
      <div className={c.head}>
        <h3>Ask a council for the next round</h3>
        <button type="button" className={`${ui.btn} ${ui.text}`} onClick={onClose}>Close</button>
      </div>
      <p>Several models answer the same brief, each on its own, and their answers come back here as one blind round.</p>
      {!facts && !unread ? <p role="status">Checking what can run on this computer…</p> : null}
      {unread ? (
        <p role="alert" className={c.why}>{unread}{' '}
          <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={() => { setUnread(''); setTries((t) => t + 1); }}>Try again</button>
        </p>
      ) : null}
      {facts ? (
        <>
          <fieldset className={c.field}>
            <legend>What should come back</legend>
            <div className={c.actions}>
              {KINDS.map(([k, label]) => (
                <label key={k} className={c.kind}><input type="radio" name="council-kind" checked={kind === k} onChange={() => change(() => setKind(k))} />{label}</label>
              ))}
            </div>
          </fieldset>
          <fieldset className={c.field}>
            <legend>Which council</legend>
            {facts.presets.map((p) => {
              const can = p.kinds[kind];
              return (
                <label key={p.id} className={c.preset} data-off={!can.ok || undefined}>
                  <input type="radio" name="council-preset" value={p.id} disabled={!can.ok} checked={preset === p.id} onChange={() => change(() => setPreset(p.id))} />
                  <span>
                    {p.seats.map((s) => <b key={s.label}>{s.model}{s.effort ? `, ${s.effort} effort` : ''}</b>)}
                    <small>{count(p.seats.length, 'CLI run')}</small>
                    {can.ok ? null : <span className={c.why}>Can not be used: {can.why}</span>}
                    {can.ok && p.seats.some((s) => facts.clis[s.cli]?.state === 'unknown') ? <small>Whether the programs are signed in could not be checked.</small> : null}
                  </span>
                </label>
              );
            })}
          </fieldset>
          <label className={c.field}>
            <span>Your direction for this round</span>
            <textarea className={c.text} rows={3} maxLength={4000} value={direction} onChange={(ev) => change(() => {
              setDirection(ev.target.value);
              writeTab(wordsKey, ev.target.value === q.note ? null : ev.target.value);
            })} />
          </label>
          {chosen && works ? (
            <div className={c.terms} data-role="hall-council-terms">
              <p><strong>Before you start</strong></p>
              <ul className={c.list}>
                <li>{count(runs, 'CLI run')}, one per model: {chosen.seats.map((s) => `${s.model}${s.effort ? ` at ${s.effort} effort` : ''}`).join(' and ')}. One run may call its model many times{kind === 'spike' ? ', and a web page usually takes many steps' : ''}.</li>
                <li>Each seat reads your direction, the question with its rounds, your marks and notes, and what is already settled for this game. It returns {resultWord[kind]}.</li>
                <li>Longest it can run: {facts.limits.seatMinutes[kind]} minutes for a seat once it has started, {facts.limits.runMinutes} minutes for the whole run. At most {facts.limits.atOnce} seats work at once on this computer.</li>
                <li>It uses the accounts the command-line programs are signed in with on this computer{Object.values(facts.clis).some((x) => x.apiKey) ? ' (one of them with an API key, which is billed per use)' : ' (your own Claude and ChatGPT sign-ins)'}.</li>
                <li>Poof can not say the price beforehand.</li>
              </ul>
              <Past p={chosen} />
            </div>
          ) : null}
          <div className={c.actions}>
            {armed && ready ? (
              <>
                <button type="button" className={`${ui.btn} ${ui.primary}`} data-testid="hall-council-start" onClick={() => { void start(); }}>Yes, start {count(runs, 'CLI run')}</button>
                <button type="button" className={`${ui.btn} ${ui.bordered}`} onClick={() => setArmed(0)}>Not yet</button>
              </>
            ) : (
              <button type="button" className={`${ui.btn} ${ui.bordered}`} data-testid="hall-council-review" disabled={!ready} onClick={() => setArmed(clock())}>{sending ? 'Sending…' : 'Start this council…'}</button>
            )}
            {!ready && !sending ? <span className={ui.by}>{!chosen || !works ? 'Choose a council first.' : 'Write your direction first.'}</span> : null}
          </div>
        </>
      ) : null}
      {said ? <p role="alert" className={c.why}>{said}</p> : null}
    </section>
  );
}
