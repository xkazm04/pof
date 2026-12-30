'use client';

/**
 * Cast: per speaker in the queue, the cast voice and its candidates with their previews; "Design new
 * voice from bible" adds candidates; Cast is the owner's click (gated with the page token).
 */
import { useState } from 'react';
import { StatusTag } from '@/components/ui/StatusTag';
import { MicroLabel } from '@/components/ui/MicroLabel';
import { InlineErrorRetry } from '@/components/ui/InlineErrorRetry';
import { RoomButton } from '@/components/workroom/controls';
import type { EditCost, QueueEntry, VoiceRow } from '@/lib/voice/types';
import { useVoiceApi } from './voiceApi';
import { costWords, fmtMs, lines, useCastCosts } from './voiceRoomData';
import { VoiceAudio } from './voiceAudio';
import { VoiceProfile } from './voiceProfile';
import { NO_CLONE_NOTE } from './noCloneNote';
import { useRun } from './runs';

/** Speakers in first-appearance (play) order. Exported for tests. */
export function speakersInOrder(queue: readonly QueueEntry[]): string[] {
  return [...new Set(queue.map((q) => q.speaker))];
}

/** `audition`: the page shows takes in this voice beside the card; one heard through counts as its preview does. `cost`: what casting it un-proves. */
export function VoiceCard({ v, gate, audition, cost, onChanged }: { v: VoiceRow; gate: string | null; audition?: 'heard' | 'unheard'; cost?: EditCost; onChanged: () => void }) {
  const api = useVoiceApi();
  const [error, setError] = useState<string | null>(null);
  const cast = async () => {
    setError(null);
    const r = await api.post<unknown>('/voices/cast', { voiceId: v.id }, gate);
    if (r.ok) onChanged(); else setError(r.error);
  };
  const preview = v.previews[0];
  // With a preview or an audition, casting unlocks once one was played through (as Approve does for a take): no unheard cast.
  const [heard, setHeard] = useState(false);
  const mustListen = (!!preview || !!audition) && !heard && audition !== 'heard';
  return (
    <li data-testid="voice-candidate" data-voice={v.id} data-status={v.status}
      style={{ listStyle: 'none', display: 'grid', alignContent: 'start', gap: 4, padding: 6, border: `1px solid ${v.status === 'cast' ? 'var(--accent)' : 'var(--line)'}`, borderRadius: 6 }}>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        <StatusTag level={v.status === 'cast' ? 'ok' : 'warn'} word={v.status} />
        <strong style={{ fontSize: 15 }}>{v.name}</strong>
        <MicroLabel mono tone="muted">{v.source}{v.providerVoiceId ? ` · ${v.providerVoiceId}` : ' · not created yet'}</MicroLabel>
      </div>
      {preview
        ? <VoiceAudio src={api.previewAudio(v.id, true)} fallbackSrc={api.previewAudio(v.id)}
            fallbackNote="Could not master it at the game's level: playing the design preview as delivered."
            label={`Preview of ${v.name}, at the game's voice level`} onHeard={() => setHeard(true)} />
        : <span style={{ fontSize: 14, color: 'var(--ink-3)' }}>No preview (stock voice): judge it by its takes.</span>}
      {preview && <MicroLabel mono tone="muted">preview {fmtMs(preview.durationMs)}</MicroLabel>}
      {v.designPrompt && (
        <details>
          <summary style={{ fontSize: 14, color: 'var(--ink-3)', cursor: 'pointer' }}>Design prompt</summary>
          <p style={{ fontSize: 14, margin: 0 }}>{v.designPrompt}</p>
        </details>
      )}
      {v.status === 'cast' && <VoiceProfile v={v} gate={gate} onChanged={onChanged} />}
      {v.status !== 'cast' && costWords(cost) && <span data-testid="voice-cast-cost" style={{ fontSize: 14, color: 'var(--partial-ink)' }}>{costWords(cost)}</span>}
      {v.status !== 'cast' && <RoomButton testId="voice-cast-btn" disabled={!gate || mustListen} onClick={() => void cast()}>{cost?.unproves ? `Cast it and un-prove ${lines(cost.unproves)}` : 'Cast this voice'}</RoomButton>}
      {v.status !== 'cast' && mustListen && <span style={{ fontSize: 14, color: 'var(--ink-3)' }}>Cast unlocks once you have played {!preview ? 'one of its auditions' : audition ? 'the preview or an audition' : 'the preview'} through.</span>}
      {error && <span role="alert" style={{ fontSize: 14, color: 'var(--signal-bad-ink)' }}>{error}</span>}
    </li>
  );
}

function SpeakerCast({ speaker, voices, costs, gate, onChanged }: { speaker: string; voices: VoiceRow[]; costs: Record<string, EditCost>; gate: string | null; onChanged: () => void }) {
  const api = useVoiceApi();
  const [{ busy, msg }, start] = useRun(`design:${api.base}:${speaker}`);
  const design = () => start(async () => {
    const r = await api.post<{ voices: VoiceRow[]; chars: number }>('/voices', { action: 'design', characterId: speaker, n: 3 });
    if (!r.ok) return { ok: false, text: r.error };
    onChanged(); // the room's reload: it outlives this tab
    return { ok: true, text: `${r.data.voices.length} candidates designed · ${r.data.chars} chars` };
  });
  const cast = voices.find((v) => v.status === 'cast');
  return (
    <section data-testid="voice-cast-speaker" data-speaker={speaker} style={{ display: 'grid', gap: 6, padding: 9, border: '1px solid var(--line)', borderRadius: 6 }}>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        <strong style={{ fontFamily: 'var(--font-label)', color: 'var(--ink)' }}>{speaker}</strong>
        <MicroLabel mono tone="muted">{cast ? `cast: ${cast.name}` : 'no voice cast'} · {voices.length} voices</MicroLabel>
        <span style={{ marginLeft: 'auto' }}>
          <RoomButton testId="voice-design" disabled={busy} onClick={design}>{busy ? 'Designing…' : 'Design new voice from bible'}</RoomButton>
        </span>
      </div>
      {msg && <span role={msg.ok ? 'status' : 'alert'} style={{ fontSize: 14, color: msg.ok ? 'var(--signal-ok)' : 'var(--signal-bad-ink)' }}>{msg.text}</span>}
      {voices.length > 0 && (
        <ul style={{ margin: 0, padding: 0, display: 'grid', gap: 6, gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))' }}>
          {voices.map((v) => <VoiceCard key={v.id} v={v} gate={gate} cost={costs[v.id]} onChanged={onChanged} />)}
        </ul>
      )}
    </section>
  );
}

export function VoiceCast({ queue, voices, gate, onChanged }: { queue: QueueEntry[]; voices: VoiceRow[]; gate: string | null; onChanged: () => void }) {
  const { read, reload } = useCastCosts();
  const changed = () => { reload(); onChanged(); };
  return (
    <div data-testid="voice-cast" style={{ display: 'grid', gap: 9, alignContent: 'start' }}>
      <p data-testid="voice-gate-note" role="note" style={{ margin: 0, fontSize: 15, color: 'var(--ink)', padding: 6, borderLeft: '3px solid var(--partial-ink)' }}>
        {NO_CLONE_NOTE} Casting is your click here; nothing headless casts a voice.
      </p>
      {read.kind === 'error' && <InlineErrorRetry dense message={`What a cast would un-prove is not known (${read.reason})`} onRetry={reload} />}
      {speakersInOrder(queue).map((s) => (
        <SpeakerCast key={s} speaker={s} voices={voices.filter((v) => v.characterId === s)} costs={read.kind === 'ready' ? read.data.casts : {}} gate={gate} onChanged={changed} />
      ))}
    </div>
  );
}
