'use client';

/**
 * "Generate k takes": a delivery direction, k (1-5), the voice (default: cast, else newest candidate)
 * and the model. eleven_v3 sends the direction as audio tags; multilingual_v2 records it but delivers
 * through the voice settings only. Generation adds pending takes; it never sets a verdict. Before the paid press it says
 * about how many characters it costs, and when no take of it could be approved.
 */
import { useEffect, useRef, useState } from 'react';
import { MicroLabel } from '@/components/ui/MicroLabel';
import { RoomButton, RoomTextarea } from '@/components/workroom/controls';
import { useKeptText } from '@/components/workroom/keptText';
import { profileLost, type VoiceRow } from '@/lib/voice/types';
import { useVoiceApi } from './voiceApi';
import { useRun } from './runs';
import { TAKE_MODELS, type LineKey } from './voiceRoomData';

const SELECT = { fontSize: 15, padding: '4px 6px', border: '1px solid var(--line)', borderRadius: 4, background: 'var(--surface)', color: 'var(--ink)' };

/** Why no take of this press could be approved as things stand (`staleReason` decides it later), or null. */
export function neverApproved(voices: readonly VoiceRow[], target: VoiceRow | undefined, model: string | null): string | null {
  const cast = voices.find((v) => v.status === 'cast');
  if (!target) return null;
  if (!cast) return `These are auditions: nobody is cast for this speaker. They count once ${target.name} is cast.`;
  if (target.id !== cast.id) return `No take of this can be approved: ${cast.name} is cast for this speaker, not ${target.name}.`;
  if (cast.profileUnreadable) return profileLost(cast.name);
  const profile = cast.takeProfile;
  return profile && model && model !== profile.model ? `No take of this can be approved: the take profile of ${cast.name} says ${profile.model}, not ${model}.` : null;
}

export function VoiceGenerate({ line, text, voices, onGenerated }: {
  line: LineKey; text: string; voices: VoiceRow[]; onGenerated: () => void;
}) {
  const api = useVoiceApi();
  const [direction, setDirection, clearDirection] = useKeptText(`direction:${api.base}:${line.questId}/${line.lineId}`);
  const [k, setK] = useState(3);
  const [voiceId, setVoiceId] = useState('');
  // null = the voice's take profile (else the provider default); only a model the owner picks is sent as an override.
  const [model, setModel] = useState<string | null>(null);
  // Kept per line, not per form: a change of line or tab and back still shows the run, then what came of it.
  const [{ busy, msg }, start] = useRun(`takes:${api.base}:${line.questId}/${line.lineId}`);
  const wasBusy = useRef(busy);
  useEffect(() => {
    if (wasBusy.current && !busy) onGenerated();
    wasBusy.current = busy;
  }, [busy, onGenerated]);

  const target = voices.find((v) => v.id === voiceId) ?? voices.find((v) => v.status === 'cast') ?? [...voices].sort((a, b) => b.createdAt - a.createdAt)[0];
  const profile = target?.takeProfile ?? null;
  const vain = neverApproved(voices, target, model);
  const run = () => start(async () => {
    const r = await api.post<{ takes: unknown[]; chars: number; stopped?: string }>('/takes', {
      ...line, n: k, direction, voiceId: voiceId || undefined, settings: model ? { model } : {},
    });
    if (!r.ok) return { ok: false, text: r.error };
    if (r.data.stopped) return { ok: false, text: r.data.stopped };
    clearDirection(direction);
    return { ok: true, text: `${r.data.takes.length} takes generated · ${r.data.chars} chars` };
  });

  return (
    <div data-testid="voice-generate" style={{ display: 'grid', gap: 6, padding: 9, border: '1px dashed var(--line)', borderRadius: 6 }}>
      <MicroLabel mono uppercase tone="muted">Generate takes</MicroLabel>
      <RoomTextarea rows={2} value={direction} onChange={setDirection} label="Delivery direction" maxLength={1000} placeholder="whispered, panicking, fast" testId="voice-direction" />
      <div style={{ display: 'flex', gap: 9, flexWrap: 'wrap', alignItems: 'end' }}>
        <label style={{ display: 'grid', gap: 2, fontSize: 14, color: 'var(--ink-3)' }}>
          Takes
          <select data-testid="voice-k" value={k} onChange={(e) => setK(Number(e.target.value))} style={SELECT}>
            {[1, 2, 3, 4, 5].map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label style={{ display: 'grid', gap: 2, fontSize: 14, color: 'var(--ink-3)' }}>
          Voice
          <select data-testid="voice-voice" value={voiceId} onChange={(e) => setVoiceId(e.target.value)} style={SELECT}>
            <option value="">cast, else newest candidate</option>
            {voices.map((v) => <option key={v.id} value={v.id}>{v.name} ({v.source}, {v.status})</option>)}
          </select>
        </label>
        <label style={{ display: 'grid', gap: 2, fontSize: 14, color: 'var(--ink-3)' }}>
          Model
          <select data-testid="voice-model" value={model ?? profile?.model ?? 'eleven_v3'} onChange={(e) => setModel(e.target.value)} style={SELECT}>
            {TAKE_MODELS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
          </select>
        </label>
        <RoomButton testId="voice-generate-run" disabled={busy || voices.length === 0} onClick={run}>
          {busy ? 'Generating…' : `Generate ${k} ${k === 1 ? 'take' : 'takes'}`}
        </RoomButton>
        <span data-testid="voice-generate-cost" style={{ fontSize: 14, color: 'var(--ink-3)', alignSelf: 'center' }}>about {text.length * k} characters</span>
      </div>
      {vain && <span role="status" data-testid="voice-generate-vain" style={{ fontSize: 14, color: 'var(--partial-ink)' }}>{vain}</span>}
      <span data-testid="voice-generate-profile" style={{ fontSize: 14, color: 'var(--ink-3)' }}>{profile ? `Takes default to ${target?.name}'s take profile: ${profile.model}, speed ${profile.speed}, stability ${profile.stability}, style ${profile.style}.` : target?.profileUnreadable ? '' : 'No take profile on this voice: provider defaults.'}</span>
      {voices.length === 0 && <span style={{ fontSize: 14, color: 'var(--partial-ink)' }}>No voice for this speaker yet: design one in Cast first.</span>}
      {msg && <span role={msg.ok ? 'status' : 'alert'} style={{ fontSize: 14, color: msg.ok ? 'var(--signal-ok)' : 'var(--signal-bad-ink)' }}>{msg.text}</span>}
    </div>
  );
}
