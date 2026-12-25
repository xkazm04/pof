'use client';

/**
 * Propose area: the owner writes what is missing and copies a ready request for the agent that works on the game.
 * Poof has no door that sends it: an area enters the plan through the agent's structure write, which no button may
 * call (owner decision 3: derived default + agent override). So the panel says that first and hands over the text;
 * nothing here pretends to send. A free lot pins where the area should go. The words are kept for this tab, per game,
 * until the request is copied.
 */
import { useEffect, useRef, useState } from 'react';
import m from './Popover.module.css';
import { useFloorKeys } from '../keys';
import { useFocusBack } from './focusBack';
import { readTab, writeTab } from '../shared/tabKept';

export interface ProposeAt { left: number; top: number; lot?: { x: number; y: number } }

/** The text the owner pastes to the agent: what, where, and which write puts it on the plan. */
export function proposeRequest(game: { id: string; title: string }, what: string, lot?: { x: number; y: number }): string {
  return [
    `Propose a new area on the Poof Floor Plan of ${game.title} (game id "${game.id}"): ${what.trim()}`,
    lot ? `Place it on the free lot at column ${lot.x}, row ${lot.y}.` : 'Choose a free lot that suits it; do not move the areas already placed.',
    'Read the current structure first, add the area with the state "proposed" and no numbers, and write it with the status operation setStructure, with this request as the reason.',
  ].join('\n');
}

export function ProposeMenu({ at, game, onClose, onCopied }: { at: ProposeAt; game: { id: string; title: string }; onClose: () => void; onCopied: () => void }) {
  const wordsKey = `pof:propose:${game.id}`;
  const [text, setText] = useState(() => readTab(wordsKey) ?? '');
  const [failed, setFailed] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);
  const made = useRef<HTMLTextAreaElement>(null);
  const focusBack = useFocusBack();
  useEffect(() => {
    const back = focusBack();
    field.current?.focus();
    return back;
  }, [focusBack]);
  useEffect(() => { if (failed) made.current?.select(); }, [failed]);
  useFloorKeys({ scopes: ['dialog'] }, { 'dialog.close': onClose });
  const request = proposeRequest(game, text, at.lot);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(request);
      writeTab(wordsKey, null);
      onCopied();
    } catch { setFailed(true); }
  };
  return (
    <div className={m.menu} role="dialog" aria-label="Propose an area" style={{ left: at.left, top: at.top }} onPointerDown={(e) => e.stopPropagation()}>
      <h2>Propose an area</h2>
      <p>{at.lot ? 'It goes on the free lot you pressed. ' : ''}Poof does not send this. Write what is missing, copy the request, and give it to the agent working on {game.title}: the agent adds the area to the plan.</p>
      <textarea ref={field} className={m.field} value={text} placeholder={'What area is missing?\nPhoto mode: players make the marketing shots'}
        aria-label="The area to propose" onChange={(e) => { setText(e.target.value); writeTab(wordsKey, e.target.value || null); setFailed(false); }} />
      {failed && (
        <>
          <p role="alert">The browser did not allow copying. Copy this text by hand:</p>
          <textarea ref={made} className={m.field} readOnly value={request} aria-label="The request to copy" />
        </>
      )}
      <div className={m.actions}>
        <button type="button" className={m.quiet} onClick={onClose}>Cancel</button>
        <button type="button" className={m.solid} disabled={!text.trim()} onClick={() => { void copy(); }}>Copy request</button>
      </div>
    </div>
  );
}
