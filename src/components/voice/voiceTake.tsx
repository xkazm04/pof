'use client';

/**
 * One take: the player, its direction, what was sent, duration/loudness/cost, its verdict — and the
 * owner's Approve / Reject with a note. The verdict is sent ONLY from these click handlers, with the
 * page's gate token; without a token the buttons are disabled and the room says why, once.
 */
import { useState } from 'react';
import { StatusTag } from '@/components/ui/StatusTag';
import { MicroLabel } from '@/components/ui/MicroLabel';
import { Noted } from '@/components/ui/Noted';
import { RoomButton, RoomTextarea } from '@/components/workroom/controls';
import { useKeptText } from '@/components/workroom/keptText';
import type { GateState } from '@/components/workroom/gate';
import type { TakeView } from '@/lib/voice/room';
import { READBACK_FLAG_WER, SILENCE_FLAG_MS, STALE_REASON_WORDS, type TakeVerdict } from '@/lib/voice/types';
import type { StatusLevel } from '@/lib/status-token';
import { readbackStateOf } from '@/lib/voice/readbackState';
import { useVoiceApi } from './voiceApi';
import { fmtLufs, fmtMs, fmtWer } from './voiceRoomData';
import { VoiceAudio } from './voiceAudio';

const VERDICT: Record<TakeVerdict, { level: StatusLevel; word: string }> = {
  pending: { level: 'warn', word: 'pending' },
  approved: { level: 'ok', word: 'approved' },
  rejected: { level: 'bad', word: 'rejected' },
  superseded: { level: 'warn', word: 'superseded' },
};

export function VoiceTake({ take, voiceName, gate, onChanged }: {
  take: TakeView; voiceName: string; gate: GateState; onChanged: () => void;
}) {
  const api = useVoiceApi();
  const [note, setNote, clearNote] = useKeptText(`note:${api.base}:${take.id}`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Approve unlocks only once this take has been HEARD (played to HEARD_FRACTION) in this page: a verdict on
  // audio nobody listened to is the rubber stamp registry `hitl-approval` warns about. A UI affordance, not
  // part of the server gate (that is gate.ts); Reject stays open (a flagged read-back may be reason enough).
  const [heard, setHeard] = useState(false);
  const [raw, setRaw] = useState(false);
  const v = VERDICT[take.verdict];
  const rb = { ...readbackStateOf(take), readbackWer: take.readbackWer };

  const judge = async (verdict: 'approved' | 'rejected', said: string) => {
    setBusy(true);
    setError(null);
    const r = await api.post<unknown>('/takes/verdict', { takeId: take.id, verdict, note: said }, gate.token);
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    clearNote(said);
    onChanged();
  };

  // An audition (the speaker has no cast voice) can be heard and rejected, never approved: cast first.
  const audition = take.reason === 'audition';
  const canJudge = !!gate.token && !busy && (!take.stale || audition);
  return (
    <li data-testid="voice-take" data-take={take.id} data-verdict={take.verdict}
      style={{ listStyle: 'none', display: 'grid', gap: 6, padding: 9, border: '1px solid var(--line)', borderRadius: 6, opacity: take.stale ? 0.7 : 1 }}>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        <StatusTag level={v.level} word={v.word} />
        {audition && <span data-testid="voice-take-audition"><StatusTag level="warn" word="audition" /></span>}
        {take.reason && !audition && <StatusTag level="bad" word={STALE_REASON_WORDS[take.reason]} />}
        <MicroLabel mono tone="muted">{voiceName} · {take.settings.model} · {fmtMs(take.durationMs)} · <Noted note="The provider's level; the player below plays it at the game's voice level unless you switch to the original"><span>delivered {fmtLufs(take.loudnessLufs)}</span></Noted> · {take.chars} chars · {take.maxSilenceMs === null ? 'silence unmeasured' : `longest pause ${fmtMs(take.maxSilenceMs)}`}</MicroLabel>
        {take.maxSilenceMs !== null && take.maxSilenceMs > SILENCE_FLAG_MS && <StatusTag level="warn" word={`long pause ${fmtMs(take.maxSilenceMs)}: listen for a dropout`} />}
        <span data-testid="voice-readback" data-readback={rb.readbackStatus}>
          {rb.readbackStatus === 'failed'
            ? <StatusTag level="bad" word={`read-back failed: ${rb.readbackReason}`} />
            : <MicroLabel mono tone="muted">{rb.readbackStatus === 'off' ? 'read-back off' : rb.readbackWer === null ? 'read-back pending' : `read-back ${fmtWer(rb.readbackWer)} word errors`}</MicroLabel>}
        </span>
        {take.readbackWer !== null && take.readbackWer > READBACK_FLAG_WER && <StatusTag level="warn" word={`read-back differs (${fmtWer(take.readbackWer)}): listen for garbled words`} />}
      </div>
      <VoiceAudio key={raw ? 'raw' : 'game'} src={api.takeAudio(take.id, !raw)} fallbackSrc={raw ? undefined : api.takeAudio(take.id)}
        fallbackNote="Could not master it as the game plays it: playing the provider original (not at the game's level)."
        label={`Take ${take.id.slice(0, 8)}${raw ? ', as delivered' : ', as the game plays it'}`} onHeard={() => setHeard(true)} />
      <button type="button" data-testid="voice-take-listen-mode" onClick={() => setRaw((r) => !r)} aria-pressed={raw}
        style={{ justifySelf: 'start', textAlign: 'left', fontSize: 14, color: 'var(--ink-3)', background: 'none', border: 'none', padding: 0, cursor: 'pointer', textDecoration: 'underline' }}>
        {raw ? 'Hearing the provider original. Hear it as the game plays it' : "Hearing it as the game plays it (game voice level, the speaker's device filter). Hear the provider original"}
      </button>
      <div style={{ fontSize: 15, color: 'var(--ink)' }}>
        <strong>Direction:</strong> {take.direction || <em style={{ color: 'var(--ink-3)' }}>none</em>}
      </div>
      <details>
        <summary style={{ fontSize: 14, color: 'var(--ink-3)', cursor: 'pointer' }}>Sent text, settings and read-back</summary>
        <pre style={{ whiteSpace: 'pre-wrap', fontSize: 14, fontFamily: 'var(--font-label)', margin: 0 }}>
          {take.sentText}{'\n'}stability {take.settings.stability} · style {take.settings.style} · speed {take.settings.speed} · similarity {take.settings.similarityBoost}
          {take.readbackText !== null && `\nheard (local Whisper read-back, words only): ${take.readbackText}`}
        </pre>
      </details>
      {take.verdictNote && <div style={{ fontSize: 14, color: 'var(--ink-3)' }}>Note: {take.verdictNote}</div>}
      {take.verdict !== 'approved' && (!take.stale || audition) && (
        <div style={{ display: 'grid', gap: 6 }}>
          <RoomTextarea rows={2} value={note} onChange={setNote} label="Verdict note" maxLength={2000} placeholder="What works, what to change next round" testId="voice-verdict-note" />
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            <RoomButton testId="voice-approve" disabled={!canJudge || !heard || audition} onClick={() => void judge('approved', note)}>Approve</RoomButton>
            <RoomButton testId="voice-reject" disabled={!canJudge} onClick={() => void judge('rejected', note)}>Reject</RoomButton>
          </div>
          {audition && <span data-testid="voice-audition-note" style={{ fontSize: 14, color: 'var(--partial-ink)' }}>{STALE_REASON_WORDS.audition}. Cast this speaker&apos;s voice on the Cast tab, then approve a take in it.</span>}
          {!heard && !audition && <span data-testid="voice-listen-first" style={{ fontSize: 14, color: 'var(--ink-3)' }}>Approve unlocks once you have played this take through.</span>}
        </div>
      )}
      {take.verdict === 'approved' && (
        <RoomButton testId="voice-unapprove" disabled={!canJudge} onClick={() => void judge('rejected', '')}>Reject this approved take</RoomButton>
      )}
      {error && <span role="alert" style={{ fontSize: 14, color: 'var(--signal-bad-ink)' }}>{error}</span>}
    </li>
  );
}
