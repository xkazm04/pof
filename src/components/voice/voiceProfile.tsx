'use client';

/**
 * A CAST voice's take profile (its render recipe: model, pace, stability, style). Set here by the owner's click
 * (gated with the page token, like Cast); Generate and `voice.mjs takes` default to it, and an approval is bound
 * to it: changing it un-proves the lines whose approved take was rendered with the old recipe, and how many is said before the save.
 */
import { useState } from 'react';
import { MicroLabel } from '@/components/ui/MicroLabel';
import { RoomButton } from '@/components/workroom/controls';
import type { TakeProfile, VoiceRow } from '@/lib/voice/types';
import { useVoiceApi } from './voiceApi';
import { TAKE_MODELS, costWords, lines, useProfileCost } from './voiceRoomData';

const FIELD = { speed: [0.7, 1.2, 0.05], stability: [0, 1, 0.05], style: [0, 1, 0.05] } as const;
const DEFAULTS: TakeProfile = { model: 'eleven_v3', speed: 1, stability: 0.5, style: 0 };

export function VoiceProfile({ v, gate, onChanged }: { v: VoiceRow; gate: string | null; onChanged: () => void }) {
  const api = useVoiceApi();
  const [p, setP] = useState<TakeProfile>(v.takeProfile ?? DEFAULTS);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const edited = JSON.stringify(p) !== JSON.stringify(v.takeProfile ?? null);
  const { read } = useProfileCost(v.id, edited ? p : undefined);
  const cost = edited && read.kind === 'ready' ? read.data.cost : undefined;
  const save = async (profile: TakeProfile | null) => {
    setMsg(null);
    const r = await api.post<{ unproven: number }>('/voices/profile', { voiceId: v.id, profile }, gate);
    if (!r.ok) { setMsg({ ok: false, text: r.error }); return; }
    setMsg({ ok: true, text: `${profile ? 'Profile saved' : 'Profile cleared'}${r.data.unproven ? `: ${r.data.unproven} line${r.data.unproven === 1 ? '' : 's'} un-proved (approved in the old recipe)` : ''}` });
    onChanged();
  };
  const box = { fontSize: 15, padding: '4px 6px', border: '1px solid var(--line)', borderRadius: 4, background: 'var(--surface)', color: 'var(--ink)', width: 76 } as const;
  return (
    <div data-testid="voice-profile" style={{ display: 'grid', gap: 4 }}>
      <MicroLabel mono uppercase tone="muted">Take profile {v.takeProfile ? '' : v.profileUnreadable ? '(can not be read: save it again, or clear it)' : '(none: provider defaults)'}</MicroLabel>
      <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'end' }}>
        <label style={{ display: 'grid', gap: 2, fontSize: 14, color: 'var(--ink-3)' }}>Model
          <select data-testid="voice-profile-model" value={p.model} onChange={(e) => setP({ ...p, model: e.target.value })} style={{ ...box, width: 'auto' }}>
            {TAKE_MODELS.map((m) => <option key={m.id} value={m.id}>{m.id}</option>)}
          </select>
        </label>
        {(['speed', 'stability', 'style'] as const).map((k) => (
          <label key={k} style={{ display: 'grid', gap: 2, fontSize: 14, color: 'var(--ink-3)' }}>{k}
            <input data-testid={`voice-profile-${k}`} type="number" min={FIELD[k][0]} max={FIELD[k][1]} step={FIELD[k][2]} value={p[k]}
              onChange={(e) => setP({ ...p, [k]: Number(e.target.value) })} style={box} />
          </label>
        ))}
        <RoomButton testId="voice-profile-save" disabled={!gate} onClick={() => void save(p)}>{cost?.unproves ? `Save and un-prove ${lines(cost.unproves)}` : 'Save profile'}</RoomButton>
        {(v.takeProfile || v.profileUnreadable) && <RoomButton testId="voice-profile-clear" disabled={!gate} onClick={() => void save(null)}>Clear</RoomButton>}
      </div>
      <span role="status" data-testid="voice-profile-cost" style={{ fontSize: 14, color: 'var(--partial-ink)' }}>
        {!edited ? '' : read.kind === 'error' ? `What this un-proves is not known (${read.reason})` : costWords(cost) ?? ''}
      </span>
      {msg && <span role={msg.ok ? 'status' : 'alert'} style={{ fontSize: 14, color: msg.ok ? 'var(--signal-ok)' : 'var(--signal-bad-ink)' }}>{msg.text}</span>}
    </div>
  );
}
