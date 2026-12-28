'use client';

/**
 * What came to the owner's queue since they last looked, per browser and per game: a new question, a new draft or round
 * on an old one, or one that came back. The first visit notes the queue as it stands and marks nothing. A mark stays
 * until the owner has opened the item and gone on to another, or marks all as seen; it never decides what waits.
 */
import { useEffect, useState } from 'react';
import { hallSeen, type HallSeen } from '@/lib/floor/doorSeen';
import { sampleAsked } from '../shell/sample';
import type { Entry } from './docket';
import { at as field } from './json';
import { draftOf } from './reply';

export const SEEN_KEY = 'poof.hall.seen.1:';
const NONE: ReadonlySet<string> = new Set();

/** Short and stable; two texts that meet only leave one mark out. */
function digest(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}

/** What the owner would have to read again when it changes. Where an item stands in the queue is no part of it. */
export function versionOf(e: Entry): string {
  return digest(JSON.stringify([
    e.name, draftOf(e.decision), e.decision?.reason, e.decision?.state === 'asked', e.rounds.at(-1)?.id, e.voiceRounds.at(-1)?.n,
    e.op?.at, e.op?.status, field(e.op, 'updatedAt'), e.choices.map((c) => c.title),
  ]));
}

const noted = (queue: readonly Entry[]): HallSeen => Object.fromEntries(queue.map((e) => [e.id, versionOf(e)]));

function stored(gameId: string): HallSeen | undefined {
  try { return hallSeen(window.localStorage.getItem(SEEN_KEY + gameId) ?? ''); } catch { return undefined; }
}
function store(gameId: string, text: string): void {
  try { window.localStorage.setItem(SEEN_KEY + gameId, text); } catch { /* storage is off or full: every visit is a first one */ }
}

export interface Arrived {
  news: ReadonlySet<string>;
  /** Called while the Hall renders, with the item it shows. */
  look: (e: Entry | undefined) => void;
  markAll: () => void;
}

/** `queue`: what waits and was not answered in this session. */
export function useArrived(gameId: string, queue: readonly Entry[]): Arrived {
  const on = !sampleAsked();
  const [known, setKnown] = useState<HallSeen>(() => (on ? stored(gameId) : undefined) ?? noted(queue));
  const [open, setOpen] = useState<{ id: string; version: string } | null>(null);
  const waits = new Set(queue.map((e) => e.id));
  // What left the queue is forgotten, so the same question is new again when it comes back.
  if (Object.keys(known).some((id) => !waits.has(id))) setKnown(Object.fromEntries(Object.entries(known).filter(([id]) => waits.has(id))));

  const look = (e: Entry | undefined) => {
    const next = e && waits.has(e.id) ? { id: e.id, version: versionOf(e) } : null;
    if (next?.id === open?.id && next?.version === open?.version) return;
    if (open && open.id !== next?.id && waits.has(open.id)) setKnown((k) => ({ ...k, [open.id]: open.version }));
    setOpen(next);
  };

  // The one being read counts as seen for the next visit, and keeps its mark in this one until the owner goes on.
  const text = JSON.stringify({ seen: 1, known: open ? { ...known, [open.id]: open.version } : known });
  useEffect(() => { if (on) store(gameId, text); }, [on, gameId, text]);

  return {
    news: on ? new Set(queue.filter((e) => known[e.id] !== versionOf(e)).map((e) => e.id)) : NONE,
    look, markAll: () => setKnown(noted(queue)),
  };
}
