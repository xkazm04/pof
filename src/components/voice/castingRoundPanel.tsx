'use client';

/**
 * A casting round as a list: the open round takes every verdict as a toggle and sends the whole round with ONE
 * submit (all voices judged; at most one Cast). Submitted rounds render as compact, folded history.
 */
import { MicroLabel } from '@/components/ui/MicroLabel';
import { StatusTag } from '@/components/ui/StatusTag';
import { RoomButton } from '@/components/workroom/controls';
import type { RoundView } from '@/lib/voice/castingDb';
import { useRoundDraft } from './castingDraft';
import { declinedSaid } from './castingRule';
import { costWords, useCastCosts } from './voiceRoomData';
import { CastingRow } from './castingRow';

const when = (ms: number) => new Date(ms).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

function RoundHead({ r, compact }: { r: RoundView; compact?: boolean }) {
  const { round } = r;
  return (
    <div style={{ display: 'grid', gap: 4 }}>
      <div style={{ display: 'flex', gap: 10, alignItems: 'baseline', flexWrap: 'wrap' }}>
        <span style={{ fontFamily: 'var(--font-label)', fontSize: compact ? '15px' : 20, fontWeight: 700, color: 'var(--ink)' }}>Round {round.roundNo}</span>
        <StatusTag level={round.status === 'cast' ? 'ok' : round.status === 'open' ? 'warn' : 'bad'} word={round.status === 'open' ? 'your verdicts' : round.status} />
        <MicroLabel mono tone="muted">{when(round.createdAt)} · {r.candidates.length} voices</MicroLabel>
      </div>
      {!compact && <p style={{ margin: 0, fontSize: 15, color: 'var(--ink)', maxWidth: '80ch', lineHeight: 1.5 }}>{round.brief}</p>}
    </div>
  );
}

export function OpenRound({ r, gate, onChanged, lineageName }: {
  r: RoundView; gate: string | null; onChanged: () => void; lineageName: (id: string) => string | null;
}) {
  const d = useRoundDraft(r, gate, onChanged);
  const { read } = useCastCosts();
  const cost = d.castId && read.kind === 'ready' ? costWords(read.data.casts[d.castId]) : null;
  const castLabel = d.castId ? r.candidates.find((c) => c.voice.id === d.castId)?.candidate.label : null;
  const counts = (['cast', 'iterate', 'decline'] as const).map((p) => [p, Object.values(d.draft.picks).filter((x) => x === p).length] as const).filter(([, n]) => n);
  return (
    <section data-testid="casting-round" data-round={r.round.roundNo} data-status="open" style={{ display: 'grid', gap: 12 }}>
      <RoundHead r={r} />
      <details>
        <summary style={{ fontSize: 14, color: 'var(--ink-3)', cursor: 'pointer' }}>What every voice says</summary>
        <p style={{ margin: '4px 0 0', fontSize: 15, fontStyle: 'italic', color: 'var(--ink)', maxWidth: '80ch' }}>&ldquo;{r.round.sampleText}&rdquo;</p>
      </details>
      <ul style={{ margin: 0, padding: 0, display: 'grid', borderTop: '1px solid var(--line)' }}>
        {r.candidates.map((c, i) => (
          <CastingRow key={c.voice.id} c={c} index={i} pick={d.draft.picks[c.voice.id] ?? null} note={d.draft.notes[c.voice.id] ?? ''}
            heard={d.draft.heard.includes(c.voice.id)} onPick={(p) => d.pick(c.voice.id, p)} onNote={(v) => d.note(c.voice.id, v)} onHeard={() => d.heard(c.voice.id)}
            lineage={c.candidate.parentVoiceId ? lineageName(c.candidate.parentVoiceId) : null} busy={d.busy} />
        ))}
      </ul>
      <div data-testid="casting-submit-bar" style={{ display: 'flex', gap: 12, alignItems: 'stretch', flexWrap: 'wrap' }}>
        <textarea aria-label="Comment for the next round" value={d.draft.comment} onChange={(e) => d.comment(e.target.value)} rows={2} data-testid="casting-round-note" readOnly={d.busy} maxLength={4000}
          placeholder={d.castId ? 'Optional: what made this the one' : 'Comment for the next round: where to move (younger, more metallic, keep #2 but faster…)'}
          className="focus-ring-inset" style={{ flex: '1 1 360px', fontSize: 15, padding: '8px 10px', borderRadius: 6, border: '1px solid var(--line)', background: 'transparent', color: 'var(--ink)', resize: 'vertical', fontFamily: 'inherit' }} />
        <div style={{ display: 'grid', gap: 6, alignContent: 'center', flex: 'none' }}>
          <RoomButton testId="casting-submit" disabled={!d.ready} onClick={() => void d.submit()}>
            {d.busy ? 'Sending…' : castLabel ? `Cast “${castLabel}” and submit` : 'Submit round'}
          </RoomButton>
          <MicroLabel mono tone="muted">
            {d.judged}/{d.total} judged{counts.length ? ` · ${counts.map(([p, n]) => `${n} ${p}`).join(' · ')}` : ''}
          </MicroLabel>
        </div>
      </div>
      {castLabel && d.unmarked ? <span data-testid="casting-declined" style={{ fontSize: 14, color: 'var(--ink-3)' }}>{declinedSaid(d.unmarked)}</span> : null}
      <span role="status" data-testid="casting-cost" style={{ fontSize: 15, color: 'var(--partial-ink)' }}>{cost ?? ''}</span>
      {d.error && <span role="alert" style={{ fontSize: 15, color: 'var(--signal-bad-ink)' }}>{d.error}</span>}
    </section>
  );
}

export function PastRound({ r, lineageName }: { r: RoundView; lineageName: (id: string) => string | null }) {
  return (
    <details data-testid="casting-round" data-round={r.round.roundNo} data-status={r.round.status} open={r.round.status === 'cast'}
      style={{ borderTop: '1px solid var(--line)', paddingTop: 8 }}>
      <summary style={{ cursor: 'pointer', listStyle: 'revert' }}><span style={{ display: 'inline-block', verticalAlign: 'middle' }}><RoundHead r={r} compact /></span></summary>
      <div style={{ display: 'grid', gap: 8, marginTop: 8 }}>
        <p style={{ margin: 0, fontSize: 14, color: 'var(--ink-3)' }}>{r.round.brief}</p>
        <ul style={{ margin: 0, padding: 0, display: 'grid' }}>
          {r.candidates.map((c, i) => <CastingRow key={c.voice.id} c={c} index={i} pick={null} note="" heard readOnly
            lineage={c.candidate.parentVoiceId ? lineageName(c.candidate.parentVoiceId) : null} />)}
        </ul>
        {r.round.ownerNote && <p style={{ margin: 0, fontSize: 15, color: 'var(--ink)' }}><strong>Your comment:</strong> {r.round.ownerNote}</p>}
      </div>
    </details>
  );
}
