/** Shared types of the plan surface. */
import type { FloorL0 } from '@/lib/floor/types';

export type DemoAgent = NonNullable<FloorL0['hall']['workingAgents']['demo']>['agents'][number];

/** The derived flags of a room: a recorded problem only the owner can move, or one an agent holds. */
export interface RoomFlags { needs: boolean; asks: number; held: number }

/** What a footer honesty chip filters the plan to. */
export type Lens = string | null;
