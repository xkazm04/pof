import type { ComponentType } from 'react';
import type { LabTheme } from '@/components/layout-lab/theme';
import type { GameId } from '@/lib/games/types';
import type { StudioView, StudioViewParams } from '@/lib/studio/studioTypes';
import type { GateState } from '@/components/layout-lab/game/cockpit/cockpitData';

/** What every card body receives: the lab theme, the game and thread it belongs to, its bound params, the gate. */
export interface CardProps<V extends StudioView> {
  t: LabTheme;
  gameId: GameId;
  slug: string;
  params: StudioViewParams[V];
  gate: GateState;
}

export type CardRenderer<V extends StudioView> = ComponentType<CardProps<V>>;

/** One renderer per view: a view missing here fails the typecheck (the registry is total over `STUDIO_VIEWS`). */
export type CardRegistry = { [V in StudioView]: CardRenderer<V> };
