'use client';

/**
 * L2 item page, the Desk / Proof Sheet (port seam stub, Director): owned by the L2 + lore package. The shell renders
 * it for `at = { layer: 'item', room, kind, key }`; `onBack` returns to the room.
 */
import type { FloorSource } from '../data/floorSource';

export interface L2PageProps {
  source: FloorSource;
  gameId: string;
  room: string;
  kind: string;
  itemKey: string;
  onBack: () => void;
  onOpen: (room: string, kind: string, key: string) => void;
}

export default function L2Page({ kind, itemKey }: L2PageProps) {
  return <section data-testid="floor-l2" data-kind={kind} data-key={itemKey} aria-label="Item page (not built yet)" />;
}
