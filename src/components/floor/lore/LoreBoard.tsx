'use client';

/**
 * Codex / lore L1, the Stripboard (port of the owner-approved prototype's `app/lore.js`, contest floorplan-lore-l1
 * B/1). A film production stripboard: every character, place, thread and faction is a 19 px row read against the
 * story events in order, so a hole is a blank in the row's header board or a lifeline that goes dashed where the ink
 * stops. Reads `source.lore()` (and `source.l2Index()` to know which rows open a page); keys only through the keymap
 * (`room` scope, `lore` surface). Unknown is dotted and never counted as missing.
 */
import { useEffect, useMemo, useState } from 'react';
import type { FloorSource } from '../data/floorSource';
import type { FloorL2Index } from '@/lib/floor/types';
import type { Lore } from '@pof-std/contracts';
import { Stripboard } from './Stripboard';
import type { LoreSelection } from './select';
import s from './LoreBoard.module.css';

export type { LoreSelection } from './select';

export interface LoreBoardProps {
  source: FloorSource;
  gameId: string;
  room: string;
  onOpen: (room: string, kind: string, key: string) => void;
  /** Esc when the board has nothing left to clear (search, selection, filters). Absent: the shell's Esc acts. */
  onBack?: () => void;
  /** The selected row, event, hole or stretch, as the URL carries it (`at=<room>/<kind>:<key>`). */
  selection?: LoreSelection | null;
  /** Given: the selection is controlled (mirror it into the URL and pass it back as `selection`). */
  onSelect?: (sel: LoreSelection | null) => void;
  /** A symbol's URL from the game's art set (default: the universal set under `/floor/art`). */
  artUrl?: (key: string) => string;
}

interface Loaded { gameId: string; lore: Lore | null; ix: FloorL2Index | null; error?: string }

export default function LoreBoard(props: LoreBoardProps) {
  const { source, gameId } = props;
  const [data, setData] = useState<Loaded | null>(null);
  useEffect(() => {
    let live = true;
    void Promise.all([source.lore(gameId), source.l2Index(gameId)]).then(([lore, ix]) => {
      if (!live) return;
      setData({ gameId, lore: lore.ok ? lore.data : null, ix: ix.ok ? ix.data : null, ...(lore.ok ? {} : { error: lore.error }) });
    });
    return () => { live = false; };
  }, [source, gameId]);
  const ready = data?.gameId === gameId ? data : null;
  const heroSrc = useMemo(() => props.artUrl?.('codex') ?? '/floor/art/codex.webp', [props]);

  if (!ready) return <section data-testid="floor-lore" data-room={props.room} data-wing="story" className={s.lx} aria-busy="true" aria-label="Codex / lore" />;
  if (!ready.lore) {
    return (
      <section data-testid="floor-lore" data-room={props.room} data-wing="story" className={s.lx} aria-label="Codex / lore">
        <div className={s.empty} data-empty="">
          <b>Codex / lore</b>
          {ready.error
            ? `The lore could not be read: ${ready.error}.`
            : 'No agent has written this game\u2019s lore yet, so nothing is measured here: no row, no count. An agent fills this room with the setLore op.'}
        </div>
      </section>
    );
  }
  return <Stripboard key={gameId} {...props} lore={ready.lore} ix={ready.ix} heroSrc={heroSrc} />;
}
