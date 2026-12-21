/**
 * The lore room when there is no board to draw: while it is read (the board's own shape, so nothing jumps when it
 * arrives), when it could not be read (with a way to try again), and when no agent has written the game's lore yet.
 * That last one says what lore is, draws the empty board without a single figure, and hands over the request to give
 * an agent.
 */
import { CopyAsk } from './proof';
import { askForLore } from './ask';
import { Symbol } from './LoreMast';
import g from './LoreBoard.module.css';
import s from './LoreStates.module.css';

/** Row lengths of the resting board: shape only, no data behind them. */
const REST = [68, 44, 52, 38, 60, 47, 72, 41, 55, 49, 63, 36, 58, 45, 66, 50, 40, 61, 53, 70, 43, 57];

export function LoreLoading() {
  return (
    <div className={s.loading} role="status">
      <span className={g.sr}>Reading the lore…</span>
      <div className={s.mast} aria-hidden="true"><i className={s.art} /><div><i /><i className={s.title} /></div><b /><b /><b /></div>
      <div className={s.split} aria-hidden="true">
        <div className={s.board}>
          <div className={s.tools}><i /><i /><i /></div>
          <div className={s.band}><span>Reading the lore…</span></div>
          <ol>{REST.map((w, i) => <li key={i}><i style={{ width: `${w}%` }} /><u /></li>)}</ol>
        </div>
        <div className={s.reader}><i className={s.title} />{REST.slice(0, 7).map((w, i) => <i key={i} style={{ width: `${w + 24}%` }} />)}</div>
      </div>
    </div>
  );
}

export function LoreError({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <div className={s.say} data-empty="error" role="alert">
      <h1>The lore could not be read</h1>
      <p>The rest of the Floor Plan is not affected. The server answered: {error}</p>
      <button type="button" className={s.primary} onClick={onRetry}>Try again</button>
    </div>
  );
}

const PARTS: readonly [string, string][] = [
  ['Cast', 'who they are, what they want, what they hide'],
  ['Places', 'what happened there, who is there, how it looks'],
  ['Story line', 'every event in order: written, outlined or missing'],
  ['Threads', 'what is planted, and where it pays off'],
];

export function LoreEmpty({ gameId, heroSrc }: { gameId: string; heroSrc: string }) {
  return (
    <div className={s.empty} data-empty="">
      <div className={s.text}>
        <Symbol src={heroSrc} className={s.symbol} />
        <div className={g['lx-eye']}><i />Story wing · nothing written yet</div>
        <h1 tabIndex={-1}>Codex / lore</h1>
        <p className={s.lead}>Lore is everything your documents say about the story: its people, its places, its threads and its events in order. This room shows how much of it is written and where the holes are.</p>
        <p>No agent has read this game’s documents yet, so there is nothing to count here. That is not the same as nothing written.</p>
        <div className={s.how}>
          <CopyAsk text={askForLore(gameId)} label="Copy the request for your agent" />
          <p>Paste it to the agent that works on this game. It reads your story documents, quotes them, and fills this room (its write is called <code>setLore</code>).</p>
        </div>
      </div>
      <div className={s.ghost} aria-hidden="true">
        <div className={s.gband}><span>What the board will show</span></div>
        {PARTS.map(([name, what]) => (
          <div key={name} className={s.gsec}>
            <div className={s.ghead}><b>{name}</b><span>{what}</span></div>
            {[0, 1, 2].map((i) => <div key={i} className={s.grow}><i /><span>{Array.from({ length: 6 }, (_, k) => <u key={k} />)}</span><em /></div>)}
          </div>
        ))}
      </div>
    </div>
  );
}

