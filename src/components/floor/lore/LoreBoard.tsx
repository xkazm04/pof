'use client';

/**
 * Codex / lore L1, the Stripboard (port seam stub, Director): owned by the L2 + lore package. The shell renders it
 * as the L1 of the lore room instead of the generic table; `onOpen` opens an existing L2 (character, zone, questmap).
 */
import type { FloorSource } from '../data/floorSource';

export interface LoreBoardProps {
  source: FloorSource;
  gameId: string;
  room: string;
  onOpen: (room: string, kind: string, key: string) => void;
}

export default function LoreBoard({ room }: LoreBoardProps) {
  return <section data-testid="floor-lore" data-room={room} aria-label="Lore board (not built yet)" />;
}
