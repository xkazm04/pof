'use client';

/**
 * What a view block needs from the page besides its own data: the game (to build image URLs) and the open problems
 * (a checklist line names the problem it waits on by id; the block draws that problem's keynote tag).
 */
import { createContext, useContext } from 'react';
import type { Blocker, ViewImageRef } from '@pof-std/contracts';

export type Density = 'room' | 'hall';

/** `asOf`: the snapshot's instant, so a block can say how old its own data is. */
export interface BlockEnv { gameId: string; blockers: Blocker[]; asOf?: string }

export const BlockEnvContext = createContext<BlockEnv>({ gameId: '', blockers: [] });
export const useBlockEnv = () => useContext(BlockEnvContext);

/** The URL Poof serves a view image from: an imported asset by id, or a path inside the game folder. */
export function imageUrl(gameId: string, ref: ViewImageRef): string {
  const base = `/api/games/${encodeURIComponent(gameId)}/files/image`;
  return 'asset' in ref ? `${base}?asset=${encodeURIComponent(ref.asset)}` : `${base}?path=${encodeURIComponent(ref.path)}`;
}

/** A tag that says the picture is not in the game ("art target", "concept", "mock") is drawn quieter. */
export const isTargetTag = (tag: string | undefined) => !!tag && /target|concept|mock|ref/i.test(tag);
