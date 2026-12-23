'use client';

/**
 * `/voice?g=<game>&from=<floor place>[&cast=<character>]`: the owner approves takes and casts parts here. It is the
 * room the old cockpit held; the human gate is unchanged (`voiceRoom.tsx`).
 */
import { Workroom, type WorkroomFrame } from '@/components/workroom/Workroom';
import { VoiceGame } from './voiceApi';
import { VoiceRoom } from './voiceRoom';

export function VoicePage({ frame, dataId, reason, cast }: {
  frame: WorkroomFrame;
  /** The id the voice store is kept under; null with a `reason`. */
  dataId: string | null; reason: string | null;
  /** `cast=` as the server read it, for the first render. */
  cast: string | null;
}) {
  return (
    <Workroom frame={frame} name="Voice" reason={reason}>
      {dataId && <VoiceGame gameId={dataId}><VoiceRoom cast={cast} /></VoiceGame>}
    </Workroom>
  );
}
