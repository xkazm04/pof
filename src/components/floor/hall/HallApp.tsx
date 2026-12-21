'use client';

/**
 * The Hall, Match Cut (port seam stub, Director): owned by the Hall package. The shell renders it for
 * `at = { layer: 'hall', item? }`; `onExit` returns to the plan; `onOpen` opens a room or item on the plan.
 */
import type { FloorSource } from '../data/floorSource';
import type { HallKind } from '@/lib/floor/url';

export interface HallAppProps {
  source: FloorSource;
  gameId: string;
  item?: { kind: HallKind; id: string };
  onSelect: (item: { kind: HallKind; id: string } | null) => void;
  onExit: () => void;
  onOpen: (room: string, kind?: string, key?: string) => void;
}

export default function HallApp({ item }: HallAppProps) {
  return <section data-testid="floor-hall" data-item={item ? `${item.kind}:${item.id}` : ''} aria-label="The Hall (not built yet)" />;
}
