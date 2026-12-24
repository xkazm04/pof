'use client';

/**
 * A cast that was recorded while saving the voice at the provider failed. The round's form closes with the submit, so
 * the room keeps saying it until the voice has its provider id or the owner dismisses it. The server saves it again at
 * the first take (`ensureProviderVoice` in `@/lib/voice/takes`). Kept in localStorage per game.
 */
import { useMemo, useSyncExternalStore } from 'react';
import { RoomButton } from '@/components/workroom/controls';
import type { VoiceRow } from '@/lib/voice/types';
import { useVoiceApi } from './voiceApi';

interface Unsaved { name: string; message: string }

const listeners = new Set<() => void>();
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const key = (base: string) => `pof:voice-cast-unsaved:${base}`;

function raw(base: string): string {
  try { return localStorage.getItem(key(base)) ?? '{}'; } catch { return '{}'; }
}

function parse(text: string): Record<string, Unsaved> {
  try {
    const v: unknown = JSON.parse(text);
    return v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, Unsaved> : {};
  } catch {
    return {};
  }
}

function change(base: string, edit: (all: Record<string, Unsaved>) => void): void {
  const all = parse(raw(base));
  edit(all);
  try { localStorage.setItem(key(base), JSON.stringify(all)); } catch { /* storage blocked: nothing to keep it in */ }
  listeners.forEach((l) => l());
}

export const rememberUnsaved = (base: string, voiceId: string, name: string, message: string): void =>
  change(base, (all) => { all[voiceId] = { name, message }; });

export function CastUnsaved({ voices }: { voices: readonly VoiceRow[] }) {
  const { base } = useVoiceApi();
  const text = useSyncExternalStore(subscribe, () => raw(base), () => '{}');
  const open = useMemo(() => Object.entries(parse(text)), [text]).filter(([id]) => !voices.find((v) => v.id === id)?.providerVoiceId);
  return (
    <>
      {open.map(([id, u]) => (
        <div key={id} role="alert" data-testid="voice-cast-unsaved" data-voice={id}
          style={{ display: 'flex', gap: 9, alignItems: 'center', flexWrap: 'wrap', padding: 6, borderLeft: '3px solid var(--partial-ink)', fontSize: 15, color: 'var(--ink)' }}>
          <span style={{ flex: '1 1 300px' }}>
            {u.name} is cast, but the voice is not saved at the voice provider yet. It is tried again when the first take is generated; if that fails too, Generate says why.
            <span style={{ display: 'block', fontSize: 14, color: 'var(--ink-3)' }}>{u.message}</span>
          </span>
          <RoomButton quiet testId="voice-cast-unsaved-dismiss" onClick={() => change(base, (all) => { delete all[id]; })}>Dismiss</RoomButton>
        </div>
      ))}
    </>
  );
}
