'use client';

/**
 * One voice of a round as one line: number, player, label (its design description folds out beneath),
 * the verdict toggles (Cast / Iterate / Decline: colour + icon + word, never hue alone) and a one-line note.
 * Read-only for a submitted round: the verdict and note as given.
 */
import { useState } from 'react';
import { Check, ChevronDown, RotateCw, X } from 'lucide-react';
import { Tooltip } from '@/components/ui/Tooltip';
import { TONE } from '@/components/workroom/tone';
import type { CandidateView } from '@/lib/voice/castingDb';
import type { Pick } from './castingDraft';
import { CastingPlayer } from './castingPlayer';
import { CAST_UNHEARD } from './castingRule';
import { useVoiceApi } from './voiceApi';

const PICKS: Array<{ id: Pick; word: string; Icon: typeof Check; tone: 'ok' | 'warn' | 'bad' }> = [
  { id: 'cast', word: 'Cast', Icon: Check, tone: 'ok' },
  { id: 'iterate', word: 'Iterate', Icon: RotateCw, tone: 'warn' },
  { id: 'decline', word: 'Decline', Icon: X, tone: 'bad' },
];

export function VerdictToggles({ value, onPick, castLocked, readOnly }: {
  value: Pick | null; onPick?: (p: Pick) => void; castLocked?: boolean; readOnly?: boolean;
}) {
  return (
    <div role="group" aria-label="Verdict" style={{ display: 'inline-flex', border: '1px solid var(--line)', borderRadius: 6, overflow: 'hidden', flex: 'none' }}>
      {PICKS.map(({ id, word, Icon, tone }, i) => {
        const on = value === id;
        const locked = readOnly || (id === 'cast' && castLocked && !on);
        return (
          <Tooltip key={id} content={id === 'cast' && castLocked && !on ? CAST_UNHEARD : null}>
          <button type="button" className="focus-ring-inset" aria-pressed={on} disabled={locked} data-testid={`casting-${id}`}
            onClick={() => onPick?.(id)}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5, padding: '5px 10px', fontSize: 14, fontWeight: on ? 700 : 500,
              borderLeft: i ? '1px solid var(--line)' : 'none', cursor: locked ? 'default' : 'pointer', opacity: locked && !on ? 0.4 : 1,
              background: on ? `color-mix(in srgb, ${TONE[tone]} 20%, transparent)` : 'transparent', color: on ? 'var(--ink)' : 'var(--ink-3)',
              boxShadow: on ? `inset 0 -2px 0 ${TONE[tone]}` : 'none' }}>
            <Icon size={13} color={on ? TONE[tone] : 'currentColor'} />{word}
          </button>
          </Tooltip>
        );
      })}
    </div>
  );
}

export function CastingRow({ c, index, pick, note, heard, onPick, onNote, onHeard, readOnly, lineage, busy }: {
  c: CandidateView; index: number; pick: Pick | null; note: string; heard: boolean;
  onPick?: (p: Pick) => void; onNote?: (v: string) => void; onHeard?: () => void; readOnly?: boolean; lineage: string | null;
  /** The round is on its way: what is typed now could not be sent with it. */
  busy?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { previewAudio } = useVoiceApi();
  const { voice, candidate } = c;
  return (
    <li data-testid="casting-candidate" data-voice={voice.id} data-verdict={readOnly ? candidate.verdict : pick ?? 'pending'}
      style={{ listStyle: 'none', padding: '8px 12px', borderBottom: '1px solid var(--line)',
        background: index % 2 ? 'color-mix(in srgb, var(--line) 18%, transparent)' : 'transparent' }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <span style={{ fontFamily: 'var(--font-label)', fontSize: 15, color: 'var(--ink-3)', width: 22, flex: 'none' }}>{index + 1}</span>
        <Tooltip content={open ? null : 'Show the design description'}>
        <button type="button" className="focus-ring" onClick={() => setOpen((o) => !o)} aria-expanded={open}
          style={{ flex: '1 1 170px', minWidth: 0, display: 'flex', alignItems: 'center', gap: 4, background: 'none', border: 'none', padding: 0, cursor: 'pointer', textAlign: 'left', color: 'var(--ink)' }}>
          <span style={{ fontWeight: 600, fontSize: 15, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{candidate.label}</span>
          <ChevronDown size={14} color={'var(--ink-3)'} style={{ flex: 'none', transform: open ? 'rotate(180deg)' : 'none' }} />
        </button>
        </Tooltip>
        <div style={{ flex: '2 1 240px', minWidth: 200 }}>
          {voice.previews[0]
            ? <CastingPlayer src={previewAudio(voice.id, true)} fallbackSrc={previewAudio(voice.id)} label={candidate.label} heard={heard || readOnly === true} onHeard={() => onHeard?.()} />
            : <span style={{ fontSize: 14, color: 'var(--signal-bad-ink)' }}>No preview audio</span>}
        </div>
        <VerdictToggles value={readOnly ? (candidate.verdict === 'pending' ? null : candidate.verdict) : pick} onPick={onPick} castLocked={!heard} readOnly={readOnly} />
        {readOnly
          ? <span style={{ flex: '2 1 200px', fontSize: 14, color: candidate.note ? 'var(--ink)' : 'var(--ink-3)' }}>{candidate.note ?? 'no note'}</span>
          : <input aria-label={`Note on ${candidate.label}`} value={note} onChange={(e) => onNote?.(e.target.value)} placeholder="Note: what works, what is off" data-testid="casting-note" readOnly={busy} maxLength={2000}
              className="focus-ring-inset" style={{ flex: '2 1 200px', minWidth: 160, fontSize: 15, padding: '5px 8px', borderRadius: 4, border: '1px solid var(--line)', background: 'transparent', color: 'var(--ink)' }} />}
      </div>
      {open && (
        <p style={{ margin: '6px 0 2px 34px', fontSize: 14, lineHeight: 1.5, color: 'var(--ink)' }}>
          {voice.designPrompt}
          <span style={{ display: 'block', marginTop: 2, fontFamily: 'var(--font-label)', color: 'var(--ink-3)' }}>seed {candidate.seed ?? 'unknown'}{lineage ? ` · iterates on ${lineage}` : ''}</span>
        </p>
      )}
    </li>
  );
}
