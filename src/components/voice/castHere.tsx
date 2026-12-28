'use client';

/**
 * On a line whose speaker has no cast voice: that speaker's candidates, heard and cast where the line is. Nothing is
 * cast yet, so a cast here un-proves nothing; the auditions already made in that voice count from then on, with no new
 * render. Casting another voice over one that is cast stays on the Cast tab.
 */
import { useEffect, useRef } from 'react';
import { RoomButton, typingNow } from '@/components/workroom/controls';
import type { VoiceRow } from '@/lib/voice/types';
import { openCasting } from './voiceAddress';
import { VoiceCard } from './voiceCast';

/** Shown on the line; older ones are on the Cast tab. */
const SHOWN = 6;

/** `auditions`: the voices this line has takes in, and whether one was heard. `focus`: the keyboard goes on from here. */
export function CastHere({ speaker, voices, auditions, gate, focus, onChanged }: {
  speaker: string; voices: readonly VoiceRow[]; auditions: ReadonlyMap<string, 'heard' | 'unheard'>; gate: string | null; focus: boolean; onChanged: () => void;
}) {
  const box = useRef<HTMLElement | null>(null);
  useEffect(() => { if (focus && !typingNow()) box.current?.focus(); }, [focus]);
  const newest = [...voices].sort((a, b) => b.createdAt - a.createdAt);
  return (
    <section ref={box} tabIndex={-1} data-testid="voice-cast-here" aria-label={`Cast a voice for ${speaker}`}
      style={{ display: 'grid', gap: 6, padding: 9, border: '1px solid var(--line)', borderLeft: '3px solid var(--partial-ink)', borderRadius: 6 }}>
      <div style={{ display: 'flex', gap: 9, alignItems: 'center', flexWrap: 'wrap', fontSize: 15 }}>
        <span>{voices.length ? `${speaker} has no voice yet. Hear a candidate and cast it here; its auditions of this line count from then on.` : `${speaker} has no voice yet, and there is none to hear.`}</span>
        {voices.length === 0 && <RoomButton quiet testId="voice-ask-voices" onClick={() => openCasting(speaker)}>Ask for voices</RoomButton>}
      </div>
      {voices.length > 0 && (
        <ul style={{ margin: 0, padding: 0, display: 'grid', gap: 6, gridTemplateColumns: 'repeat(auto-fill, minmax(min(260px, 100%), 1fr))' }}>
          {newest.slice(0, SHOWN).map((v) => <VoiceCard key={v.id} v={v} gate={gate} audition={auditions.get(v.id)} onChanged={onChanged} />)}
        </ul>
      )}
      {voices.length > SHOWN && <span style={{ fontSize: 14, color: 'var(--ink-3)' }}>{voices.length - SHOWN} older {voices.length - SHOWN === 1 ? 'one is' : 'ones are'} on the Cast tab.</span>}
    </section>
  );
}
