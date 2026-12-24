'use client';

/**
 * The Lore room (L1), its Stripboard (port of the owner-approved prototype's `app/lore.js`, contest floorplan-lore-l1
 * B/1). A film production stripboard: every character, place, thread and faction is a row read against the story
 * events in order, so a hole is a blank in the row's header board or a lifeline that goes dashed where the writing
 * stops. Reads `source.lore()` (and `source.l2Index()` to know which rows open a page); keys only through the keymap
 * (`room` scope, `lore` surface). Unknown is dotted and never counted as missing. It draws the whole room in every
 * state: reading, unreadable, no lore yet, the board, and a row's full record (`<kind>:<id>/record`).
 */
import type { FloorSource } from '../data/floorSource';
import { useFloorKeys } from '../keys';
import { SlowRead } from '../shell/SlowRead';
import { Stripboard } from './Stripboard';
import { useL2Index, useLore } from './load';
import { LoreEmpty, LoreError, LoreLoading } from './LoreStates';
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
  /** The selected row, event, hole or part of the story, as the URL carries it (`at=<room>/<kind>:<key>`). */
  selection?: LoreSelection | null;
  /** Given: the selection is controlled (mirror it into the URL and pass it back as `selection`). */
  onSelect?: (sel: LoreSelection | null) => void;
  /** A symbol's URL from the game's art set (default: the universal set under `/floor/art`). */
  artUrl?: (key: string) => string;
}

function BackKey({ onBack }: { onBack: () => void }) {
  useFloorKeys({ scopes: ['map', 'room'], surfaces: { room: 'lore' } }, { 'lore.back': onBack });
  return null;
}

export default function LoreBoard(props: LoreBoardProps) {
  const { source, gameId } = props;
  const read = useLore(source, gameId);
  const { ix, failed: noPages } = useL2Index(source, gameId);
  const heroSrc = props.artUrl?.('codex') ?? '/floor/art/codex.webp';
  if (read.status === 'ready' && read.lore) return <Stripboard key={gameId} {...props} lore={read.lore} ix={ix} noPages={noPages} heroSrc={heroSrc} />;
  const loading = read.status === 'loading';
  return (
    <section data-testid="floor-lore" data-room={props.room} data-wing="story" className={s.lx} aria-label="Lore" aria-busy={loading || undefined}>
      {props.onBack && <BackKey onBack={props.onBack} />}
      {loading ? <><LoreLoading /><SlowRead what={props.gameId} /></> : read.status === 'error' ? <LoreError error={read.error ?? 'no answer'} onRetry={read.retry} /> : <LoreEmpty gameId={gameId} heroSrc={heroSrc} />}
    </section>
  );
}
