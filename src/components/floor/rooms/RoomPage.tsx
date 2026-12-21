'use client';

/**
 * L1 room page, Punchcard (port seam stub, Director): owned by the rooms package. The shell renders it for
 * `at = { layer: 'room', room }`; `onOpen` opens an L2 item; `onBack` returns to the plan. The lore room renders
 * `LoreBoard` instead (the shell decides).
 */
import type { FloorSource } from '../data/floorSource';

export interface RoomPageProps {
  source: FloorSource;
  gameId: string;
  room: string;
  onOpen: (room: string, kind: string, key: string) => void;
  onBack: () => void;
}

export default function RoomPage({ room }: RoomPageProps) {
  return <section data-testid="floor-room" data-room={room} aria-label="Room (not built yet)" />;
}
