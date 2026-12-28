'use client';

/**
 * The Hall's hooks: the read (`FloorSource.hall` + `l0` for room labels and pictures + `theme` for its art set), the
 * art resolver (follows the shell's theme switch through the floor root's `data-floor-theme`), the round's one clip
 * clock, and the session: writes through `hallWrites`, the log of what each door recorded, and the notice.
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore, type RefObject } from 'react';
import type { PofTheme } from '@pof-std/contracts';
import type { FloorHall, FloorL0 } from '@/lib/floor/types';
import { CHANGED, sendHallWrite, UNANSWERED, type HallWrite } from '@/lib/floor/hallWrites';
import { FLOOR_THEME_ATTR } from '../tokens/tokens';
import { UI_TIMEOUTS } from '@/lib/constants';
import { invalidateFloor, type FloorSource } from '../data/floorSource';
import type { LogEntry } from './HallDialogs';
import { sampleAsked } from '../shell/sample';
import { hallMemory, isSending, useHallMemory } from './hallMemory';
import type { ClipClock } from './parts';
import { unsentOf } from './reply';
import type { HallReads } from './useGone';

export type HallRead =
  | { kind: 'loading' }
  | { kind: 'error'; message: string }
  | { kind: 'ok'; hall: FloorHall; l0: FloorL0 | null; theme: PofTheme | null };

export function useHallData(source: FloorSource, gameId: string): { read: HallRead; retry: () => void; reads: HallReads } {
  const [read, setRead] = useState<{ key: string; read: HallRead; answered: number; failed: number }>({ key: '', read: { kind: 'loading' }, answered: -1, failed: -1 });
  const key = `${gameId}`;
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    void Promise.all([source.hall(gameId), source.l0(gameId), source.theme(gameId)]).then(([h, l0, th]) => {
      if (!live) return;
      setRead((was) => {
        // A re-read that failed keeps the Hall on the page: the drafts and the session log live in it.
        if (!h.ok) return was.key === key && was.read.kind === 'ok' ? { ...was, failed: tries } : { key, read: { kind: 'error', message: h.error }, answered: was.answered, failed: tries };
        return { key, read: { kind: 'ok', hall: h.data, l0: l0.ok ? l0.data : null, theme: th.ok ? th.data : null }, answered: tries, failed: was.failed };
      });
    });
    return () => { live = false; };
  }, [source, gameId, key, tries]);
  const retry = useCallback(() => { setRead({ key: '', read: { kind: 'loading' }, answered: -1, failed: -1 }); setTries((n) => n + 1); }, []);
  /** Reads again and keeps the Hall on the page meanwhile. */
  const reread = useCallback(() => setTries((n) => n + 1), []);
  return { read: read.key === key ? read.read : { kind: 'loading' }, retry, reads: { asked: tries, answered: read.answered, failed: read.failed, reread } };
}

/** Whether the floor root currently shows the game's own theme (the shell's Theme switch). */
function useThemeOn(rootRef: RefObject<HTMLElement | null>): boolean {
  const subscribe = useCallback((cb: () => void) => {
    const host = rootRef.current?.closest(`[${FLOOR_THEME_ATTR}]`);
    if (!host || typeof MutationObserver === 'undefined') return () => {};
    const mo = new MutationObserver(cb);
    mo.observe(host, { attributes: true, attributeFilter: [FLOOR_THEME_ATTR, 'data-art-set'] });
    return () => mo.disconnect();
  }, [rootRef]);
  const snap = () => {
    const v = rootRef.current?.closest(`[${FLOOR_THEME_ATTR}]`)?.getAttribute(FLOOR_THEME_ATTR);
    return !!v && v !== 'universal';
  };
  return useSyncExternalStore(subscribe, snap, () => false);
}

/** Symbol art by key: the game's art set while its theme is on (and the key is in the set), else the universal one. */
export function useArt(rootRef: RefObject<HTMLElement | null>, source: FloorSource, gameId: string, theme: PofTheme | null, override?: (key: string) => string) {
  const on = useThemeOn(rootRef);
  return useCallback((key: string) => {
    if (override) return override(key);
    const set = theme?.art;
    if (on && set && set.keys.includes(key)) return source.mediaUrl(gameId, `${set.dir}/${key}.webp`);
    return `/floor/art/${key}.webp`;
  }, [on, theme, source, gameId, override]);
}

/**
 * One clock for a round's clips. The players play on their own (a `ClipPlayer` seeks only when its sync group
 * changes, so the group object is stable while nothing is scrubbed); the scrubber seeks every player; Pause and
 * Compare read the instant once from the first playing video (no per-frame clock, no polling).
 */
export function useClipClock(resetKey: string, host: RefObject<HTMLElement | null>): ClipClock {
  const [s, setS] = useState({ key: resetKey, t: 0, playing: false });
  const cur = s.key === resetKey ? s : { key: resetKey, t: 0, playing: false };
  const instant = useCallback(() => {
    const v = host.current?.querySelector('main video');
    return v instanceof HTMLVideoElement && Number.isFinite(v.currentTime) ? v.currentTime : null;
  }, [host]);
  const seek = useCallback((t: number) => setS((p) => ({ ...p, key: resetKey, t: Math.max(0, t) })), [resetKey]);
  const toggle = useCallback((force?: boolean) => setS((p) => {
    const was = p.key === resetKey ? p : { key: resetKey, t: 0, playing: false };
    const playing = force ?? !was.playing;
    // Stopping keeps the instant the clips reached, so C compares at that frame.
    const t = was.playing && !playing ? instant() ?? was.t : was.t;
    return { key: resetKey, t, playing };
  }), [resetKey, instant]);
  const group = useMemo(() => ({ t: cur.t, playing: cur.playing, onSeek: seek, onPlay: toggle }), [cur.t, cur.playing, seek, toggle]);
  return { t: cur.t, playing: cur.playing, seek, toggle, group };
}

export interface HallSession {
  log: readonly LogEntry[];
  sending: boolean;
  notice: string | null;
  flash: (msg: string) => void;
  send: (entryId: string, name: string, action: string, w: HallWrite) => Promise<boolean>;
}

/** Whether a write answers the question (feedback, a request for a new round and leaving it to the agent keep it open). */
const decides = (w: HallWrite) => (w.door === 'status/actions' && w.body.kind !== 'decide-for-me') || (w.door === 'studio/submit' && !!(w.body.pickVariantId || w.body.override || w.body.finish));

/** A picked variant leaves its part to approve; a message sent again leaves the thought as it was. */
const staysOpen = (w: HallWrite) => w.door === 'thoughts' && (w.move === 'review' ? w.body.action === 'pick' : !!w.again);

export function useHallSession(gameId: string): HallSession {
  const held = useHallMemory(gameId);
  const { log } = held;
  const [notice, setNotice] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  const flash = useCallback((msg: string) => {
    setNotice(msg);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setNotice(null), UI_TIMEOUTS.toast);
  }, []);
  const send = useCallback(async (entryId: string, name: string, action: string, w: HallWrite) => {
    const was = hallMemory.of(gameId);
    if (isSending(was)) return false;
    // Sample questions carry the names of real games: an answer to one must not reach a game.
    if (sampleAsked()) { flash('Not recorded · this page shows sample data'); return false; }
    const key = was.log.length + 1;
    const sent = was.drafts[entryId];
    hallMemory.change(gameId, (k) => ({ ...k, log: [{ key, entryId, name, action, says: w.says, decides: decides(w), status: 'sending', at: new Date().toISOString() }, ...k.log] }));
    const r = await sendHallWrite(gameId, w);
    hallMemory.change(gameId, (k) => {
      const drafts = { ...k.drafts };
      // What was sent is no draft any more; words it did not carry, or added while it was on its way, still are.
      if (r.ok && sent && drafts[entryId] === sent) {
        const left = unsentOf(sent, w);
        if (left) drafts[entryId] = left; else delete drafts[entryId];
      }
      return { drafts, log: k.log.map((x) => (x.key === key ? { ...x, status: r.ok ? 'recorded' as const : r.error === UNANSWERED ? 'unanswered' as const : 'refused' as const, result: r.ok ? r.data.summary : r.error, warning: r.ok ? r.data.warning : undefined, stays: staysOpen(w) || (r.ok && !!r.data.warning) } : x)) };
    });
    const lost = !r.ok && r.error === UNANSWERED;
    // The door changed the game (or may have, when its reply was lost): what the session holds of it is read again (the Hall, the plan's figures, the rooms).
    if (r.ok || lost || r.error.startsWith(CHANGED)) invalidateFloor(gameId);
    flash(r.ok ? `Recorded · ${name} · ${r.data.summary}` : lost ? r.error : `Not recorded · ${r.error}`);
    return r.ok;
  }, [gameId, flash]);
  return { log, sending: isSending(held), notice, flash, send };
}
