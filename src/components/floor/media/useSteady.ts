'use client';

/** The address a player keeps: a new version of the SAME file waits until it stops playing; another file does not. */
import { useState } from 'react';
import { fileOf } from '../data/mediaWatch';

export function useSteady(src: string, playing: boolean): string {
  const [kept, setKept] = useState(src);
  const hold = playing && fileOf(kept) === fileOf(src);
  if (!hold && kept !== src) setKept(src);
  return hold ? kept : src;
}
