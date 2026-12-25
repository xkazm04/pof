/**
 * The owner's verdict and note on one voice of the open round. Cast also answers to `data-pick` (P, then Enter), and is
 * off until the voice was played through, as on the Voice page (`voice/castingRule.ts`).
 */
import { useState } from 'react';
import { CAST_UNHEARD, useHeard } from '@/components/voice/castingRule';
import type { Take } from './docket';
import type { MatterProps } from './parts';
import { markOf, toggleVoiceMark, VOICE_MARKS, voiceNoteOf } from './voiceReply';
import c from './Casting.module.css';
import ui from './ui.module.css';

export function VoiceVerdict({ t, name, roundId, p }: { t: Take; name: string; roundId: string; p: MatterProps }) {
  const { e, q, update, recorded } = p;
  const [noting, setNoting] = useState(false);
  const mark = markOf(q, t);
  const note = voiceNoteOf(q, t);
  // A cast already marked can still be taken back.
  const locked = !useHeard(roundId).heard.includes(t.id) && mark !== 'cast';
  return (
    <div className={c.verdicts} role="group" aria-label={`Verdict on ${name}`}>
      {VOICE_MARKS.map(([id, word]) => (
        <button key={id} type="button" className={`${ui.btn} ${ui.bordered}`} aria-pressed={mark === id} aria-label={`${word} ${name}`} disabled={!!recorded || (id === 'cast' && locked)}
          {...(id === 'cast' ? { 'data-pick': t.id } : {})} onClick={() => update({ marks: toggleVoiceMark(e, q, t.id, id) })}>
          {word}
        </button>
      ))}
      <button type="button" className={`${ui.btn} ${ui.link}`} aria-expanded={noting || !!note} onClick={() => setNoting(!noting)}>Note</button>
      {locked && !recorded ? <span className={ui.by}>{CAST_UNHEARD} to cast it</span> : null}
      {noting || note ? (
        <textarea className={c.vnote} rows={1} aria-label={`Note on ${name}`} placeholder="What you heard…" value={note} disabled={!!recorded}
          onChange={(ev) => update({ notes: { ...q.notes, [t.id]: ev.target.value } })} />
      ) : null}
    </div>
  );
}
