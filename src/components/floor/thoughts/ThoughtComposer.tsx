'use client';

/**
 * Send a thought: the owner's words, what kind of thing they are about and who works them. A native modal dialog; the
 * line above the buttons says what Send will do. What is typed and chosen lives in `thoughtMemory`.
 */
import { useEffect, useId, useRef } from 'react';
import type { ThoughtWorker } from '@pof-std/contracts';
import { THOUGHT_KINDS, THOUGHT_KIND_LABEL, THOUGHT_WORKERS } from '@pof-std/contracts/plain';
import s from './Thoughts.module.css';
import { HandedRecords, handedProblem, OtherChoice } from './HandedRecords';
import { kindOfRoom, thoughtMemory, useThoughtMemory } from './thoughtMemory';
import { useFloorKeys } from '../keys';
import { useFocusBack } from '../shell/focusBack';

/** The contract's limit, and how close to it the count appears. */
export const THOUGHT_LIMIT = 4000;
const NEAR = THOUGHT_LIMIT - 400;

const WORKER: Readonly<Record<ThoughtWorker, { name: string; means: string; sends: (game: string) => string }>> = {
  session: {
    name: 'My own session',
    means: 'Your Claude Code session reads it on its next turn in this game\u2019s folder, if Poof\u2019s tools are connected there. It can use the editor you have open.',
    sends: (game) => `Send puts this in the inbox of ${game}. Nothing starts until your session\u2019s next turn.`,
  },
  poof: {
    name: 'Poof\u2019s hidden run',
    means: 'A Claude Code run starts now, in a separate copy of the game. Poof merges it after you approve.',
    sends: (game) => `Send starts a hidden Claude Code run now, on a separate copy of ${game}.`,
  },
};

export function ThoughtComposer({ gameId, title, room, demo, onClose }: { gameId: string; title: string; room?: string; demo?: boolean; onClose: () => void }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const id = useId();
  const k = useThoughtMemory(gameId);
  // With records, the kind is that of the room they come from, wherever the composer is opened.
  const kind = k.kind ?? kindOfRoom(k.records?.room ?? room) ?? 'other';
  const blocked = !!k.records && !!handedProblem(k.records);
  const focusBack = useFocusBack();
  useEffect(() => {
    const d = dlg.current, back = focusBack();
    if (d && !d.open) { if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', ''); }
    field.current?.focus();
    return () => { if (d?.open && typeof d.close === 'function') d.close(); back(); };
  }, [focusBack]);
  useFloorKeys({ scopes: ['dialog'] }, { 'dialog.close': onClose });
  const send = async () => { if (await thoughtMemory.send(gameId, kind)) onClose(); };
  return (
    <dialog ref={dlg} className={s.dialog} aria-labelledby={`${id}-title`} onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === dlg.current) onClose(); }}>
      <form className={s.form} onSubmit={(e) => { e.preventDefault(); if (!demo) void send(); }}>
        <h2 id={`${id}-title`}>Send a thought</h2>
        {demo && <p className={s.problem}>This page shows staged demo data, not a game Poof can write to, so a thought cannot be sent from it.</p>}
        <label className={s.label} htmlFor={`${id}-text`}>What should be made or changed?</label>
        <textarea ref={field} id={`${id}-text`} className={s.text} rows={5} maxLength={THOUGHT_LIMIT} value={k.text} readOnly={k.sending}
          placeholder="A knight who changes sides in act 2, with a sword and a voice of their own"
          onChange={(e) => thoughtMemory.change(gameId, { text: e.target.value, error: null })} />
        {k.text.length >= NEAR && <p className={s.count} role="status">{k.text.length} of {THOUGHT_LIMIT} characters</p>}
        {k.records && !k.text.trim() && <p className={s.says}>{k.records.lore ? 'Write your answer or what should be done, then Send.' : `Write what should be done with ${k.records.items.length === 1 ? 'this record' : 'these records'}, then Send.`}</p>}
        {k.records && !demo && <HandedRecords gameId={gameId} handed={k.records} locked={k.sending} />}
        {k.other && !demo && <OtherChoice gameId={gameId} records={k.records} other={k.other} locked={k.sending} />}
        <fieldset className={s.set}>
          <legend className={s.label}>Kind</legend>
          <div className={s.chips}>
            {THOUGHT_KINDS.map((x) => (
              <label key={x} className={s.chip}>
                <input type="radio" name={`${id}-kind`} checked={x === kind} onChange={() => thoughtMemory.change(gameId, { kind: x })} />
                <span>{THOUGHT_KIND_LABEL[x]}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset className={s.set}>
          <legend className={s.label}>Who works it</legend>
          {THOUGHT_WORKERS.map((w) => (
            <label key={w} className={s.worker}>
              <input type="radio" name={`${id}-worker`} aria-describedby={`${id}-${w}`} aria-label={WORKER[w].name} checked={w === k.worker} onChange={() => thoughtMemory.change(gameId, { worker: w })} />
              <span><b>{WORKER[w].name}</b><small id={`${id}-${w}`}>{WORKER[w].means}</small></span>
            </label>
          ))}
        </fieldset>
        {k.error && <p className={s.problem} role="alert">{k.error}</p>}
        {!demo && <p className={s.says}>{WORKER[k.worker].sends(title)}</p>}
        <div className={s.actions}>
          <button type="button" className={s.quiet} onClick={onClose}>{demo ? 'Close' : 'Cancel'}</button>
          {!demo && <button type="submit" className={s.solid} disabled={!k.text.trim() || k.sending || blocked}>{k.sending ? 'Sending\u2026' : 'Send'}</button>}
        </div>
      </form>
    </dialog>
  );
}
