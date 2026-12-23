/** The owner's verdict and note on one voice of the open round. Cast also answers to `data-pick` (P, then Enter). */
import { useState } from 'react';
import type { Take } from './docket';
import type { MatterProps } from './parts';
import { markOf, toggleVoiceMark, VOICE_MARKS, voiceNoteOf } from './voiceReply';
import c from './Casting.module.css';
import ui from './ui.module.css';

export function VoiceVerdict({ t, name, p }: { t: Take; name: string; p: MatterProps }) {
  const { e, q, update, recorded } = p;
  const [noting, setNoting] = useState(false);
  const mark = markOf(q, t);
  const note = voiceNoteOf(q, t);
  return (
    <div className={c.verdicts} role="group" aria-label={`Verdict on ${name}`}>
      {VOICE_MARKS.map(([id, word]) => (
        <button key={id} type="button" className={`${ui.btn} ${ui.bordered}`} aria-pressed={mark === id} aria-label={`${word} ${name}`} disabled={!!recorded}
          {...(id === 'cast' ? { 'data-pick': t.id } : {})} onClick={() => update({ marks: toggleVoiceMark(e, q, t.id, id) })}>
          {word}
        </button>
      ))}
      <button type="button" className={`${ui.btn} ${ui.link}`} aria-expanded={noting || !!note} onClick={() => setNoting(!noting)}>Note</button>
      {noting || note ? (
        <textarea className={c.vnote} rows={1} aria-label={`Note on ${name}`} placeholder="What you heard…" value={note} disabled={!!recorded}
          onChange={(ev) => update({ notes: { ...q.notes, [t.id]: ev.target.value } })} />
      ) : null}
    </div>
  );
}
