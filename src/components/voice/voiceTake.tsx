'use client';

/**
 * One take: the player with the owner's Approve / Reject beside it and a note under it, then its direction and,
 * folded, how it was made (what was sent, settings, level, cost, read-back). The verdict is sent ONLY from these
 * click handlers, with the page's gate token; without a token the buttons are disabled and the room says why, once.
 */
import { useEffect, useRef, useState } from 'react';
import { StatusTag } from '@/components/ui/StatusTag';
import { MicroLabel } from '@/components/ui/MicroLabel';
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

export function VoiceTake({ take, n, voiceName, playing, gate, heard, onHeard, onChanged, onNext }: {
  take: TakeView; n: number; voiceName: string; playing?: boolean; gate: GateState;
  heard: boolean; onHeard: () => void; onChanged: () => void; onNext: (() => void) | null;
}) {
  const api = useVoiceApi();
  const [note, setNote, clearNote] = useKeptText(`note:${api.base}:${take.id}`);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Approve unlocks only once this take has been HEARD in this page (`wasHeard`), as the game plays it: a verdict on
  // audio nobody listened to is the rubber stamp registry `hitl-approval` warns about, and the provider original is
  // not what export writes. A UI affordance, not part of the server gate (that is gate.ts); Reject stays open (a
  // flagged read-back may be reason enough).
  const [raw, setRaw] = useState(false);
  const v = VERDICT[take.verdict];
  const rb = { ...readbackStateOf(take), readbackWer: take.readbackWer };

  /** The take is on the page. A late answer must not move an owner who went to another line meanwhile. */
  const here = useRef(true);
  useEffect(() => { here.current = true; return () => { here.current = false; }; }, []);
  const judge = async (verdict: 'approved' | 'rejected', said: string, then?: () => void) => {
    setBusy(true);
    setError(null);
    const r = await api.post<unknown>('/takes/verdict', { takeId: take.id, verdict, note: said }, gate.token);
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    clearNote(said);
    onChanged();
    if (here.current) then?.();
  };

  // An audition (the speaker has no cast voice) can be heard and rejected, never approved: cast first.
  const audition = take.reason === 'audition';
  const canJudge = !!gate.token && !busy && (!take.stale || audition);
  const canApprove = canJudge && heard && !audition;
  /** The owner can still say something about it. */
  const open = take.verdict !== 'approved' && (!take.stale || audition);
  return (
    <li data-testid="voice-take" data-take={take.id} data-verdict={take.verdict} aria-label={`Take ${n}`}
      style={{ listStyle: 'none', display: 'grid', gap: 6, padding: 9, border: `1px solid ${playing ? 'var(--accent)' : 'var(--line)'}`, background: playing ? 'var(--tint)' : undefined, borderRadius: 6, opacity: take.stale && !audition ? 0.7 : 1 }}>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        <strong style={{ fontSize: 15 }}>Take {n}</strong>
        <StatusTag level={v.level} word={v.word} />
        {audition && <span data-testid="voice-take-audition"><StatusTag level="warn" word={`audition: ${voiceName}`} /></span>}
        {take.reason && !audition && <StatusTag level="bad" word={STALE_REASON_WORDS[take.reason]} />}
        <MicroLabel mono tone="muted">{fmtMs(take.durationMs)}</MicroLabel>
        <span data-testid="voice-readback" data-readback={rb.readbackStatus}>
          {rb.readbackStatus === 'failed'
            ? <StatusTag level="bad" word={`read-back failed: ${rb.readbackReason}`} />
            : <MicroLabel mono tone="muted">{rb.readbackStatus === 'off' ? 'read-back off' : rb.readbackWer === null ? 'read-back pending' : `read-back ${fmtWer(rb.readbackWer)} word errors`}</MicroLabel>}
        </span>
        {take.maxSilenceMs !== null && take.maxSilenceMs > SILENCE_FLAG_MS && <StatusTag level="warn" word={`long pause ${fmtMs(take.maxSilenceMs)}: listen for a dropout`} />}
        {take.readbackWer !== null && take.readbackWer > READBACK_FLAG_WER && <StatusTag level="warn" word={`read-back differs (${fmtWer(take.readbackWer)}): listen for garbled words`} />}
      </div>
      <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 260px', minWidth: 0, display: 'grid', gap: 4 }}>
          <VoiceAudio key={raw ? 'raw' : 'game'} src={api.takeAudio(take.id, !raw)} fallbackSrc={raw ? undefined : api.takeAudio(take.id)}
            fallbackNote="Could not master it as the game plays it: playing the provider original (not at the game's level). Approve stays locked, because export could not write this take either."
            label={`Take ${n}${raw ? ', as delivered' : ', as the game plays it'}`} onHeard={(played) => { if (!raw && played === 'src') onHeard(); }} />
        </div>
        {open && onNext && !audition && <RoomButton testId="voice-approve-next" disabled={!canApprove} onClick={() => void judge('approved', note, onNext)}>Approve and next</RoomButton>}
        {open && <RoomButton testId="voice-approve" quiet={!!onNext || audition} disabled={!canApprove} onClick={() => void judge('approved', note)}>Approve</RoomButton>}
        {open && <RoomButton testId="voice-reject" quiet disabled={!canJudge} onClick={() => void judge('rejected', note)}>Reject</RoomButton>}
        {take.verdict === 'approved' && <RoomButton testId="voice-unapprove" quiet disabled={!canJudge} onClick={() => void judge('rejected', '')}>Reject this approved take</RoomButton>}
      </div>
      {open && (
        <div style={{ display: 'flex', gap: 9, alignItems: 'center', whiteSpace: 'nowrap' }}>
          <RoomTextarea rows={1} value={note} onChange={setNote} label="Verdict note" maxLength={2000} placeholder="What works, what to change next round" testId="voice-verdict-note" />
        </div>
      )}
      {audition && <span data-testid="voice-audition-note" style={{ fontSize: 14, color: 'var(--partial-ink)' }}>Approve unlocks once {voiceName} is cast: this speaker has no cast voice yet.</span>}
      <div style={{ display: 'flex', columnGap: 15, rowGap: 4, flexWrap: 'wrap', alignItems: 'baseline', fontSize: 14, color: 'var(--ink-3)' }}>
        <span style={{ fontSize: 15, color: 'var(--ink)' }}><strong>Direction:</strong> {take.direction || <em style={{ color: 'var(--ink-3)' }}>none</em>}</span>
        <button type="button" className="focus-ring" data-testid="voice-take-listen-mode" onClick={() => setRaw((r) => !r)} aria-pressed={raw}
          style={{ textAlign: 'left', fontSize: 14, color: 'var(--ink-3)', background: 'none', border: 'none', padding: 0, cursor: 'pointer', textDecoration: 'underline' }}>
          {raw ? 'Hearing the provider original. Hear it as the game plays it' : 'Hear the provider original'}
        </button>
        {open && !audition && !heard && <span data-testid="voice-listen-first">{raw ? 'Only hearing it as the game plays it unlocks Approve.' : 'Approve unlocks once you have played this take through.'}</span>}
      </div>
      <details>
        <summary style={{ fontSize: 14, color: 'var(--ink-3)', cursor: 'pointer' }}>How it was made</summary>
        <pre style={{ whiteSpace: 'pre-wrap', fontSize: 14, fontFamily: 'var(--font-label)', margin: 0 }}>
          {voiceName} · {take.settings.model} · stability {take.settings.stability} · style {take.settings.style} · speed {take.settings.speed} · similarity {take.settings.similarityBoost}
          {`\n${take.chars} characters · delivered at ${fmtLufs(take.loudnessLufs)} · ${take.maxSilenceMs === null ? 'silence unmeasured' : `longest pause ${fmtMs(take.maxSilenceMs)}`}`}
          {`\nsent: ${take.sentText}`}
          {take.readbackText !== null && `\nheard (local Whisper read-back, words only): ${take.readbackText}`}
        </pre>
      </details>
      {take.verdictNote && <div style={{ fontSize: 14, color: 'var(--ink-3)' }}>Note: {take.verdictNote}</div>}
      {error && <span role="alert" style={{ fontSize: 14, color: 'var(--signal-bad-ink)' }}>{error}</span>}
    </li>
  );
}
