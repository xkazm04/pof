'use client';

/**
 * `/art?g=<game>&from=<floor place>`: the owner keeps or drops the pictures of an art round here. It is the room the
 * old cockpit held; the human gate is unchanged (`artRoundView.tsx`).
 */
import { Workroom, type WorkroomFrame } from '@/components/workroom/Workroom';
import { ArtRoom } from './artRoom';

export function ArtPage({ frame, dataId, reason }: {
  frame: WorkroomFrame;
  /** The id the rounds are kept under; null with a `reason`. */
  dataId: string | null; reason: string | null;
}) {
  return <Workroom frame={frame} name="Art" reason={reason}>{dataId && <ArtRoom gameId={dataId} />}</Workroom>;
}
