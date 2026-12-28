'use client';

import { useState, type ReactNode } from 'react';
import s from '../story/Story.module.css';

/** The first `cap` of `items`, then "Show N more". With `onAll` the caller holds whether all are shown, so a list left and come back to is as it was. */
export function Capped<T>({ items, cap, render, all: held, onAll }: { items: readonly T[]; cap: number; render: (x: T) => ReactNode; all?: boolean; onAll?: (all: boolean) => void }) {
  const [own, setOwn] = useState(false);
  const all = onAll ? !!held : own, setAll = onAll ?? setOwn;
  return (
    <>
      {(all ? items : items.slice(0, cap)).map(render)}
      {items.length > cap && (
        <button type="button" className={s.more} aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show ${items.length - cap} more`}</button>
      )}
    </>
  );
}
