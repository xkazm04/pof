'use client';

/**
 * The production steps of a catalog record, as its room's table grades them: one figure, one bar, and every step with
 * its state in words and what the last check said. A record without pictures has this as its production story.
 */
import { useEffect, useState } from 'react';
import type { FloorL1 } from '@/lib/floor/types';
import type { DeskContext } from './L2Page';
import { Section, StateFlag, plain, stateLook } from './parts';
import s from './ProductionSteps.module.css';

export interface Step { key: string; label: string; state: string; words?: string }

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** The steps of one row, in pipeline order (a room without step columns has none). */
export function stepsOf(l1: FloorL1 | null | undefined, id: string): Step[] {
  const row = l1?.rows.find((r) => r.id === id);
  if (!row) return [];
  return Object.entries(row.coverage ?? {}).filter(([k]) => k.startsWith('step:')).map(([key, state]) => {
    const said = row.detail?.[key];
    return { key, label: key.slice(5), state, ...(typeof said === 'string' && state !== 'missing' ? { words: cap(said) } : {}) };
  });
}

/** The room's table: held already when the record was opened from it. */
export function useRoomTable(ctx: DeskContext, room: string): FloorL1 | null | undefined {
  const { source, gameId } = ctx;
  const [read, setRead] = useState<{ room: string; l1: FloorL1 | null } | null>(null);
  useEffect(() => {
    let live = true;
    source.l1(gameId, room).then((r) => { if (live) setRead({ room, l1: r.ok ? r.data : null }); }, () => {});
    return () => { live = false; };
  }, [source, gameId, room]);
  return read?.room === room ? read.l1 : source.peek?.l1(gameId, room);
}

export default function ProductionSteps({ steps }: { steps: readonly Step[] }) {
  const done = steps.filter((x) => x.state === 'done').length;
  const begun = steps.filter((x) => x.state === 'partial').length;
  return (
    <Section title="Production steps" count={`${done} of ${steps.length} done${begun ? `, ${begun} started` : ''}`} dataRole="l2-production-steps">
      <div className={s.bar} aria-hidden="true">{steps.map((x) => <i key={x.key} data-s={stateLook(x.state).key} />)}</div>
      <ol className={s.steps}>
        {steps.map((x) => (
          <li key={x.key} data-s={stateLook(x.state).key}>
            <b>{x.label}</b>
            <StateFlag state={x.state} />
            {x.words ? <p title={x.words}>{plain(x.words)}</p> : null}
          </li>
        ))}
      </ol>
    </Section>
  );
}
