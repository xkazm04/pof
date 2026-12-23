'use client';

/** The selected line: text, speaker, the speaker's voice bible (collapsible), its takes and the generate form. */
import { MicroLabel } from '@/components/ui/MicroLabel';
import { StatusTag } from '@/components/ui/StatusTag';
import { LoadingRow } from '@/components/ui/LoadingRow';
import { InlineErrorRetry } from '@/components/ui/InlineErrorRetry';
import type { GateState } from '@/components/workroom/gate';
import { LINE_STATE } from './voiceQueue';
import { VoiceTake } from './voiceTake';
import { VoiceGenerate } from './voiceGenerate';
import { VoiceLineContext } from './voiceLineContext';
import { useLineDetail, type LineKey } from './voiceRoomData';

export function VoiceLine({ sel, gate, onChanged }: {
  sel: LineKey | null; gate: GateState; onChanged: () => void;
}) {
  const { read, reload } = useLineDetail(sel);
  if (!sel) return <p data-testid="voice-line" style={{ color: 'var(--ink-3)' }}>Pick a line from the queue.</p>;
  if (read.kind === 'loading') return <LoadingRow variant="inline" label="Reading the line…" />;
  if (read.kind === 'error') return <InlineErrorRetry message={`line unavailable (${read.reason})`} onRetry={reload} />;
  const d = read.data;
  const s = LINE_STATE[d.line.state];
  const nameOf = (voiceId: string) => d.voices.find((v) => v.id === voiceId)?.name ?? voiceId.slice(0, 8);
  const changed = () => { reload(); onChanged(); };
  return (
    <section data-testid="voice-line" data-line={d.line.lineId} style={{ display: 'grid', gap: 9, alignContent: 'start', minWidth: 0 }}>
      {read.stale && <InlineErrorRetry dense message={`This line may be out of date (${read.stale})`} onRetry={reload} />}
      <header style={{ display: 'grid', gap: 4 }}>
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <MicroLabel mono uppercase tone="muted">{d.line.questId} · {d.line.lineId}</MicroLabel>
          <StatusTag level={s.level} word={s.word} />
        </div>
        <strong style={{ fontFamily: 'var(--font-label)', color: 'var(--ink)' }}>{d.line.speaker}</strong>
        <blockquote style={{ margin: 0, fontSize: 16, color: 'var(--ink)', lineHeight: 1.5 }}>{d.line.text}</blockquote>
        {d.line.purpose.length > 0 && <MicroLabel mono tone="muted">purpose: {d.line.purpose.join(', ')}</MicroLabel>}
        <VoiceLineContext line={d.line} />
      </header>
      <details data-testid="voice-bible">
        <summary style={{ cursor: 'pointer', fontSize: 15, color: 'var(--ink)' }}>Voice bible: {d.line.speaker}</summary>
        {d.bible
          ? <pre style={{ whiteSpace: 'pre-wrap', fontSize: 14, fontFamily: 'var(--font-label)', maxHeight: 320, overflow: 'auto' }}>{d.bible}</pre>
          : <p style={{ color: 'var(--partial-ink)', fontSize: 14 }}>No voice bible at games/gtai/voices/{d.line.speaker}.md</p>}
      </details>
      <VoiceGenerate line={sel} voices={d.voices} onGenerated={changed} />
      <MicroLabel mono uppercase tone="muted">Takes ({d.takes.length})</MicroLabel>
      {d.takes.length === 0
        ? <p style={{ color: 'var(--ink-3)', fontSize: 15 }}>No takes yet for this line.</p>
        : (
          <ul style={{ margin: 0, padding: 0, display: 'grid', gap: 6 }}>
            {d.takes.map((take) => <VoiceTake key={take.id} take={take} voiceName={nameOf(take.voiceId)} gate={gate} onChanged={changed} />)}
          </ul>
        )}
    </section>
  );
}
