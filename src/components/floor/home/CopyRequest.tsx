'use client';

/** The request the owner gives to the agent that works on the game, with a button that copies it. */
import { useId, useState } from 'react';
import s from './HomeNotice.module.css';

/** The request the owner gives to the agent that works on the game. */
export const BRING_IN = 'Bring this game into Poof. Read docs/agents/bring-a-game-into-poof.md in my Poof folder and follow it: write pof.game.json with me, register the folder, then fill the Floor Plan.';

/** `folder`: the game's, when Poof already knows it; the request then names it. */
export function CopyRequest({ folder }: { folder?: string }) {
  const [state, setState] = useState<'' | 'copied' | 'failed'>('');
  const heading = useId();
  const request = folder ? `${BRING_IN} The game\u2019s folder is ${folder}` : BRING_IN;
  const copy = async () => { try { await navigator.clipboard.writeText(request); setState('copied'); } catch { setState('failed'); } };
  return (
    <section aria-labelledby={heading}>
      <h2 id={heading}>Ask your agent</h2>
      <p>Open Claude Code in the folder of your game and paste this:</p>
      <p className={s.request}>{request}</p>
      <div className={s.row}>
        <button type="button" className={s.solid} onClick={() => { void copy(); }}>Copy the request</button>
        <span role="status">{state === 'copied' ? 'Copied.' : state === 'failed' ? 'The browser did not allow copying. Select the text above.' : ''}</span>
      </div>
    </section>
  );
}
