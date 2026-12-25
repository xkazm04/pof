/** Shared types of the plan surface. */
import type { FloorL0 } from '@/lib/floor/types';
import type { HallKind } from '@/lib/floor/url';

export type DemoAgent = NonNullable<FloorL0['hall']['workingAgents']['demo']>['agents'][number];

/** The derived flags of a room: a recorded problem only the owner can move, or one an agent holds. */
export interface RoomFlags { needs: boolean; asks: number; held: number }

/** What waits for the owner, as the Hall's own queue lists it: how many entries, and the first one. */
export interface HallWaiting {
  count: number;
  top?: { kind: HallKind; id: string; name: string };
  /** Story holes only the owner can close. They are no Hall items and are not in `count` (`hall/HoleLine.tsx`). */
  holes?: number;
  /** Lore is stored and can not be read, so nobody knows about holes. */
  loreUnread?: boolean;
}

/** What a footer honesty chip filters the plan to. */
export type Lens = string | null;
