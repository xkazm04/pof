'use client';

/**
 * What the lab shell lends the Floor Plan's header, so the Floor Plan shows ONE header (lane SHELL, 2026-12-21): the
 * way to the game's other views, what is running, the engine bridge and the More menu. The lab builds the parts from
 * its own components (`LayoutLab`); the header only gives them a place and its tokens. `null` = no lab around (a
 * test, or a view that is leaving): the header then shows its own controls alone.
 */
import { createContext, useContext, type ReactNode } from 'react';

export interface FloorHost {
  openStudio: () => void;
  openProduction: () => void;
  /** What is running right now (the lab's `ActivityChip`). */
  activity: ReactNode;
  /** The engine bridge, only for a game that has one. */
  bridge: ReactNode;
  /** The game's own work rooms (Night, Art, Decisions...), when it has any. */
  rooms?: ReactNode;
  /** The More menu: catalog search, one-shot, the other pages. */
  more: ReactNode;
}

export const FloorHostContext = createContext<FloorHost | null>(null);
export const useFloorHost = (): FloorHost | null => useContext(FloorHostContext);
