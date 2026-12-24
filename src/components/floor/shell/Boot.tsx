'use client';

/**
 * What the Floor Plan shows before its data (lane SHELL): the frame and the shape of the layer the address names,
 * never an empty coloured page; and what it shows when the data cannot be read, with a way to try again.
 *
 * `FloorBoot` is also the page's very first paint: the server cannot know the address or the last theme, so an inline
 * script (`PAINT_SCRIPT`) sets both on this element while the HTML is still being read. It renders on the server and
 * during hydration only; React never creates it.
 */
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import '../tokens/tokens.generated.css';
import b from './Boot.module.css';
import { retryReads } from '../data/floorSource';
import { UI_TIMEOUTS } from '@/lib/constants';
import { useCopies } from './copies/client';
import { DamagedNotice } from './copies/DamagedNotice';
import { PAINT_SCRIPT, applyPaint } from './paint';
import { useFloorAt } from './route';

type Layer = 'plan' | 'room' | 'item' | 'hall';
const cells = (n: number) => Array.from({ length: n }, (_, i) => <i key={i} className={b.cell} />);

function Shape({ layer }: { layer: Layer }) {
  if (layer === 'plan') return <div className={b.plan}>{cells(17)}</div>;
  return <>{cells(layer === 'room' ? 9 : layer === 'item' ? 4 : 2)}</>;
}

/** The shape of one layer over the page (the plan's data is still being read, or a record's). */
export function LayerSkeleton({ layer, word }: { layer: Layer; word: string }) {
  // Counted from the last time it was asked for: another place, or a press on Try again.
  const [tries, setTries] = useState(0);
  const asked = `${word}|${tries}`;
  const [slowFor, setSlowFor] = useState('');
  useEffect(() => {
    const t = setTimeout(() => setSlowFor(asked), UI_TIMEOUTS.floorReadSlow);
    return () => clearTimeout(t);
  }, [asked]);
  const slow = slowFor === asked;
  return (
    <div className={`${b.box} ${layer === 'plan' ? '' : b[layer]}`} role="status" aria-busy="true" data-testid="floor-loading">
      <Shape layer={layer} />
      {slow ? (
        <p className={b.word} data-slow>
          This is taking longer than usual.
          <button type="button" className={b.again} onClick={() => { retryReads(); setTries((n) => n + 1); }}>Try again</button>
        </p>
      ) : <p className={b.word}>{word}</p>}
    </div>
  );
}

const never = () => () => {};

export function FloorBoot({ gameId }: { gameId?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const at = useFloorAt();
  const parsing = useSyncExternalStore(never, () => false, () => true);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.visibility = '';
    return gameId ? applyPaint(gameId, el) : undefined;
  }, [gameId]);
  return (
    <div ref={ref} className={b.root} data-floor-theme="universal" data-testid="floor-boot" data-layer={at.layer} suppressHydrationWarning>
      {parsing && <script suppressHydrationWarning dangerouslySetInnerHTML={{ __html: PAINT_SCRIPT }} />}
      <div className={b.top}><span className={b.logo} aria-hidden="true" />poof</div>
      <div style={{ position: 'relative' }} role="status" aria-busy="true">
        {(['plan', 'room', 'item', 'hall'] as const).map((l) => (
          <div key={l} data-shape={l} className={`${b.box} ${b.shape} ${l === 'plan' ? '' : b[l]}`} aria-hidden="true"><Shape layer={l} /></div>
        ))}
        <p className={b.word}>Opening the Floor Plan{'\u2026'}</p>
      </div>
      <div className={b.foot} />
    </div>
  );
}

/** A failure in plain words; the technical text is one press away, for the agent who fixes it. */
export function plainReason(error: string, databaseOk = false): string {
  if (/no fixture|HTTP 404|not found|unknown game/i.test(error)) return 'Poof has no plan for this game yet. An agent working on the game writes it.';
  if (/did not answer within/i.test(error)) return 'The Poof server took too long to answer. Check that it is running, then try again.';
  if (/failed to fetch|network|load failed|offline/i.test(error)) return 'The Poof server did not answer. Check that it is running, then try again.';
  // "Nothing is lost" is said only when the database was looked at and is whole.
  return `Poof could not read this game\u2019s plan.${databaseOk ? ' Nothing is lost: the plan is read from the game\u2019s own files.' : ''}`;
}

export function FloorError({ title, error, onRetry }: { title: string; error: string; onRetry: () => void }) {
  const copies = useCopies();
  const database = copies.status?.database.state;
  return (
    <div className={b.error} role="alert" data-testid="floor-error">
      <h2>{title || 'This game'} did not open</h2>
      {database === 'damaged' ? <DamagedNotice copies={copies} /> : <p>{plainReason(error, database === 'ok')}</p>}
      <button type="button" className={b.retry} onClick={onRetry}>Try again</button>
      <details><summary>What the server said</summary><code>{error}</code>{database === 'damaged' && <code>{copies.status?.database.said}</code>}</details>
    </div>
  );
}
