'use client';

/**
 * A one-line player for a casting row: play/pause, a seekable progress bar, the time, and a "heard" tick once
 * played through (`castingRule.ts`; Cast stays locked until then). A hidden <audio> does the work, so the room's
 * exclusive-playback listener still pauses the other rows. On a load error it falls back once to `fallbackSrc`
 * (the provider original) and says so; a second failure is shown, never a silent dead button.
 */
import { useRef, useState } from 'react';
import { Check, Pause, Play } from 'lucide-react';
import { Noted } from '@/components/ui/Noted';
import { Tooltip } from '@/components/ui/Tooltip';
import { playedThrough } from './castingRule';

/** Preview speeds: 1.2x is the most a take's speed setting allows; 1.5x shows what a faster description must reach. */
const RATES = [1, 1.1, 1.2, 1.5];

const clock = (s: number) => (Number.isFinite(s) ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}` : '–:––');

export function CastingPlayer({ src, fallbackSrc, label, heard, onHeard }: {
  src: string; fallbackSrc?: string; label: string; heard: boolean; onHeard: () => void;
}) {
  const ref = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(Number.NaN);
  const [fellBack, setFellBack] = useState(false);
  const [failed, setFailed] = useState(false);
  const [rate, setRate] = useState(1);
  const cycleRate = () => {
    const next = RATES[(RATES.indexOf(rate) + 1) % RATES.length];
    setRate(next);
    if (ref.current) { ref.current.defaultPlaybackRate = next; ref.current.playbackRate = next; ref.current.preservesPitch = true; }
  };
  const toggle = () => {
    const a = ref.current;
    if (!a) return;
    if (a.paused) void a.play().catch(() => setFailed(true)); else a.pause();
  };
  const seek = (e: React.MouseEvent<HTMLDivElement>) => {
    const a = ref.current;
    if (!a || !Number.isFinite(a.duration)) return;
    const r = e.currentTarget.getBoundingClientRect();
    a.currentTime = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * a.duration;
  };
  const pct = Number.isFinite(dur) && dur > 0 ? (pos / dur) * 100 : 0;
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
      <audio ref={ref} preload="metadata" src={fellBack && fallbackSrc ? fallbackSrc : src} aria-label={label}
        onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={(e) => { setPlaying(false); if (playedThrough(e.currentTarget, true)) onHeard(); }}
        onLoadedMetadata={(e) => setDur(e.currentTarget.duration)}
        onTimeUpdate={(e) => { const a = e.currentTarget; setPos(a.currentTime); if (playedThrough(a)) onHeard(); }}
        onError={() => { if (fallbackSrc && !fellBack) setFellBack(true); else setFailed(true); }} />
      <button type="button" className="focus-ring" onClick={toggle} aria-label={`${playing ? 'Pause' : 'Play'} ${label}`} data-testid="casting-play"
        style={{ width: 30, height: 30, flex: 'none', display: 'grid', placeItems: 'center', borderRadius: '50%', cursor: 'pointer',
          border: '1px solid var(--accent)', background: playing ? 'var(--accent)' : 'transparent', color: playing ? 'var(--on-accent)' : 'var(--accent)' }}>
        {playing ? <Pause size={14} /> : <Play size={14} style={{ marginLeft: 2 }} />}
      </button>
      <div role="slider" aria-label={`Seek ${label}`} aria-valuemin={0} aria-valuemax={Math.round(dur || 0)} aria-valuenow={Math.round(pos)} tabIndex={-1} onClick={seek}
        style={{ flex: 1, minWidth: 60, height: 6, borderRadius: 3, background: 'var(--line)', cursor: 'pointer', position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', inset: 0, width: `${pct}%`, background: 'var(--accent)', borderRadius: 3 }} />
      </div>
      <span style={{ fontFamily: 'var(--font-label)', fontSize: 14, color: 'var(--ink-3)', flex: 'none', minWidth: 74, textAlign: 'right' }}>
        {clock(pos)} / {clock(dur)}
      </span>
      <Tooltip multiline content="Preview speed (pitch kept). A take can run up to 1.2x; faster than that has to come from the voice description">
      <button type="button" className="focus-ring" onClick={cycleRate} data-testid="casting-rate" aria-label={`Preview speed ${rate}x for ${label}`}
        style={{ flex: 'none', minWidth: 40, padding: '2px 6px', borderRadius: 4, cursor: 'pointer', fontFamily: 'var(--font-label)', fontSize: 14,
          border: `1px solid ${rate === 1 ? 'var(--line)' : 'var(--accent)'}`, background: rate === 1 ? 'transparent' : 'var(--tint)', color: rate === 1 ? 'var(--ink-3)' : 'var(--ink)' }}>
        {rate}x
      </button>
      </Tooltip>
      <Tooltip content={heard ? 'Heard through' : 'Not heard through yet'}>
      <span role="img" aria-label={heard ? 'Heard through' : 'Not heard through yet'}
        style={{ flex: 'none', width: 16, display: 'grid', placeItems: 'center', color: heard ? 'var(--signal-ok)' : 'var(--line)' }}>
        <Check size={14} aria-hidden />
      </span>
      </Tooltip>
      {(failed || fellBack) && (
        <Noted note={failed ? null : 'Playing the provider original, not at the game level'}>
        <span role={failed ? 'alert' : 'status'}
          style={{ flex: 'none', fontSize: 14, color: failed ? 'var(--signal-bad-ink)' : 'var(--ink-3)' }}>{failed ? 'no audio' : 'orig.'}</span>
        </Noted>
      )}
    </div>
  );
}
