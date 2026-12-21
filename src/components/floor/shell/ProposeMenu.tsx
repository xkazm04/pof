'use client';

/**
 * Propose area: a request to the agent that manages the game's structure (owner decision 3: derived default + agent
 * override). The write op does not exist yet (port WP7), so the panel says it is simulated and sends nothing; Send
 * only confirms, in words, what would be asked. A free lot pins where the area should go.
 */
import { useEffect, useRef, useState } from 'react';
import m from './Popover.module.css';

export interface ProposeAt { left: number; top: number; lot?: { x: number; y: number } }

export function ProposeMenu({ at, onClose, onSent }: { at: ProposeAt; onClose: () => void; onSent: (what: string) => void }) {
  const [text, setText] = useState('');
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { field.current?.focus(); }, []);
  const send = () => { if (text.trim()) onSent(text.trim()); };
  return (
    <div className={m.menu} role="dialog" aria-label="Propose an area" style={{ left: at.left, top: at.top }} onPointerDown={(e) => e.stopPropagation()}>
      <h2>Propose an area</h2>
      <p>{at.lot ? `For the free lot at ${at.lot.x}, ${at.lot.y}. ` : ''}The structure agent decides where it goes; nothing already placed moves. A proposed area carries no number.</p>
      <span className={m.sim}>Simulated: nothing is sent until the structure op exists (WP7)</span>
      <textarea ref={field} className={m.field} value={text} placeholder="What area is missing? (e.g. Photo mode: players make the marketing shots)"
        aria-label="The area to propose" onChange={(e) => setText(e.target.value)} />
      <div className={m.actions}>
        <button type="button" className={m.quiet} onClick={onClose}>Cancel</button>
        <button type="button" className={m.solid} disabled={!text.trim()} onClick={send}>Ask the agent</button>
      </div>
    </div>
  );
}
