'use client';

/**
 * "Generate k takes": a delivery direction, k (1-5), the voice (default: cast, else newest candidate)
 * and the model. eleven_v3 sends the direction as audio tags; multilingual_v2 records it but delivers
 * through the voice settings only. Generation adds pending takes; it never sets a verdict.
 */
import { useState } from 'react';
import { MicroLabel } from '@/components/ui/MicroLabel';
import { RoomButton, RoomTextarea } from '@/components/workroom/controls';
import { useKeptText } from '@/components/workroom/keptText';
import type { VoiceRow } from '@/lib/voice/types';
import { useVoiceApi } from './voiceApi';
import { TAKE_MODELS, type LineKey } from './voiceRoomData';

const SELECT = { fontSize: 15, padding: '4px 6px', border: '1px solid var(--line)', borderRadius: 4, background: 'var(--surface)', color: 'var(--ink)' };

export function VoiceGenerate({ line, voices, onGenerated }: {
  line: LineKey; voices: VoiceRow[]; onGenerated: () => void;
}) {
  const api = useVoiceApi();
  const [direction, setDirection, clearDirection] = useKeptText(`direction:${api.base}:${line.questId}/${line.lineId}`);
  const [k, setK] = useState(3);
  const [voiceId, setVoiceId] = useState('');
  // null = the voice's take profile (else the provider default); only a model the owner picks is sent as an override.
  const [model, setModel] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const target = voices.find((v) => v.id === voiceId) ?? voices.find((v) => v.status === 'cast') ?? [...voices].sort((a, b) => b.createdAt - a.createdAt)[0];
  const profile = target?.takeProfile ?? null;
  const run = async () => {
    setBusy(true);
    setMsg(null);
    const r = await api.post<{ takes: unknown[]; chars: number; stopped?: string }>('/takes', {
      ...line, n: k, direction, voiceId: voiceId || undefined, settings: model ? { model } : {},
    });
    setBusy(false);
    if (!r.ok) { setMsg({ ok: false, text: r.error }); return; }
    if (!r.data.stopped) clearDirection(direction);
    setMsg(r.data.stopped ? { ok: false, text: r.data.stopped } : { ok: true, text: `${r.data.takes.length} takes generated · ${r.data.chars} chars` });
    onGenerated();
  };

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
        <RoomButton testId="voice-generate-run" disabled={busy || voices.length === 0} onClick={() => void run()}>
          {busy ? 'Generating…' : `Generate ${k} takes`}
        </RoomButton>
      </div>
      <span data-testid="voice-generate-profile" style={{ fontSize: 14, color: 'var(--ink-3)' }}>{profile ? `Takes default to ${target?.name}'s take profile: ${profile.model}, speed ${profile.speed}, stability ${profile.stability}, style ${profile.style}. A different model here overrides it (the take is then not current for that voice).` : 'No take profile on this voice: provider defaults.'}</span>
      {voices.length === 0 && <span style={{ fontSize: 14, color: 'var(--partial-ink)' }}>No voice for this speaker yet: design one in Cast first.</span>}
      {msg && <span role={msg.ok ? 'status' : 'alert'} style={{ fontSize: 14, color: msg.ok ? 'var(--signal-ok)' : 'var(--signal-bad-ink)' }}>{msg.text}</span>}
    </div>
  );
}
