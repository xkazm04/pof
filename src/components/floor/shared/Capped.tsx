'use client';

import { useState, type ReactNode } from 'react';
import s from '../story/Story.module.css';

/** The first `cap` of `items`, then "Show N more". */
export function Capped<T>({ items, cap, render }: { items: readonly T[]; cap: number; render: (x: T) => ReactNode }) {
  const [all, setAll] = useState(false);
  return (
    <>
      {(all ? items : items.slice(0, cap)).map(render)}
      {items.length > cap && (
        <button type="button" className={s.more} aria-expanded={all} onClick={() => setAll(!all)}>{all ? 'Show fewer' : `Show ${items.length - cap} more`}</button>
      )}
    </>
  );
}
