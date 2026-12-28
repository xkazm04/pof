'use client';

/**
 * A line's takes, the ones that can still decide it first, and one press that plays every take waiting for a verdict
 * in turn. Each unlocks its own Approve by its own playing. A take keeps its number: the first one made is take 1.
 */
import { useRef, useState } from 'react';
import { MicroLabel } from '@/components/ui/MicroLabel';
import { RoomButton } from '@/components/workroom/controls';
import type { GateState } from '@/components/workroom/gate';
import type { TakeView } from '@/lib/voice/room';
import { useClipRun, type Clip } from './clipRun';
import { VoiceTake } from './voiceTake';

/** An audition is no take of the line yet, but it is what the speaker's voice is chosen by. */
const audition = (t: TakeView): boolean => t.reason === 'audition';
const waits = (t: TakeView): boolean => t.verdict === 'pending' && (!t.stale || audition(t));
/** The approved take, then what waits, then what was judged, then what no longer counts. */
const rank = (t: TakeView): number => (t.stale && !audition(t) ? 3 : t.verdict === 'approved' ? 0 : t.verdict === 'pending' ? 1 : 2);

export interface TakeActions {
  gate: GateState;
  /** Ids of the takes heard as the game plays them since this page opened. */
  heard: ReadonlySet<string>;
  onHeard: (takeId: string) => void;
  onChanged: () => void;
  /** Goes to the next line that waits; null when none does. */
  onNext: (() => void) | null;
}

/** `takes`: newest first. `arrived`: the owner came here by a "next" press, so the keyboard goes on from here. */
export function VoiceTakes({ takes, nameOf, arrived, ...act }: TakeActions & { takes: TakeView[]; nameOf: (voiceId: string) => string; arrived: boolean }) {
  const list = useRef<HTMLUListElement | null>(null);
  const { state, start, stop } = useClipRun();
  const number = new Map(takes.map((t, i) => [t.id, takes.length - i]));
  const shown = [...takes].sort((a, b) => rank(a) - rank(b));
  const waiting = shown.filter(waits);
  /** Takes also arrive by themselves, long after the press that led here: the keyboard goes to those that were there. */
  const [atOnce] = useState(waiting.length > 0);
  const hear = () => {
    const cards = [...(list.current?.children ?? [])] as HTMLElement[];
    start(waiting.flatMap((t): Clip[] => {
      const el = cards.find((c) => c.dataset.take === t.id)?.querySelector('audio');
      return el ? [{ name: `take ${number.get(t.id)}`, el }] : [];
    }));
  };
  const playing = state.kind === 'playing';
  const what = waiting.some(audition) ? 'audition' : 'waiting take';
  return (
    <div style={{ display: 'grid', gap: 6 }}>
      <div style={{ display: 'flex', gap: 9, alignItems: 'center', flexWrap: 'wrap', minHeight: 36 }}>
        <MicroLabel mono uppercase tone="muted">Takes ({takes.length})</MicroLabel>
        {waiting.length > 0 && (
          <RoomButton testId="voice-hear-waiting" autoFocus={arrived && atOnce} onClick={playing ? stop : hear}>
            {playing ? 'Stop' : waiting.length === 1 ? `Hear the ${what}` : `Hear the ${waiting.length} ${what}s`}
          </RoomButton>
        )}
        <span role="status" data-testid="voice-hearing" style={{ fontSize: 14, color: 'var(--ink-3)' }}>
          {playing ? `Playing ${state.name}${state.of > 1 ? ` (${state.n} of ${state.of})` : ''}` : state.kind === 'failed' ? `Stopped: ${state.name} could not be played as the game plays it.` : ''}
        </span>
      </div>
      {takes.length === 0
        ? <p style={{ color: 'var(--ink-3)', fontSize: 15, margin: 0 }}>No takes yet for this line.</p>
        : (
          <ul ref={list} style={{ margin: 0, padding: 0, display: 'grid', gap: 6 }}>
            {shown.map((t) => (
              <VoiceTake key={t.id} take={t} n={number.get(t.id) ?? 0} voiceName={nameOf(t.voiceId)} playing={playing && state.name === `take ${number.get(t.id)}`}
                gate={act.gate} heard={act.heard.has(t.id)} onHeard={() => act.onHeard(t.id)} onChanged={act.onChanged} onNext={act.onNext} />
            ))}
          </ul>
        )}
    </div>
  );
}
