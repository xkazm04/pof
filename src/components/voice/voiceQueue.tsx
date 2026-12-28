'use client';

/**
 * The line queue: every line in chronological play order, grouped by quest, each with its state, and a
 * proven/total meter + Export per quest (export writes only proven lines; the server enforces it).
 */
import { StatusTag } from '@/components/ui/StatusTag';
import { Tooltip } from '@/components/ui/Tooltip';
import { MeterBar } from '@/components/ui/MeterBar';
import { MicroLabel } from '@/components/ui/MicroLabel';
import type { LineState, QueueEntry, QuestProgress } from '@/lib/voice/types';
import type { StatusLevel } from '@/lib/status-token';
import type { LineKey } from './voiceRoomData';
import type { ExportNote } from './exportNote';

export const LINE_STATE: Record<LineState, { level: StatusLevel; word: string }> = {
  'no-takes': { level: 'warn', word: 'no takes' },
  'awaiting-verdict': { level: 'warn', word: 'awaiting verdict' },
  'all-rejected': { level: 'bad', word: 'all rejected' },
  proven: { level: 'ok', word: 'proven' },
};

/** Entries grouped by quest, in the queue's own (play) order. Exported for tests. */
export function groupByQuest(entries: readonly QueueEntry[]): Array<{ questId: string; lines: QueueEntry[] }> {
  const out: Array<{ questId: string; lines: QueueEntry[] }> = [];
  for (const e of entries) {
    const last = out[out.length - 1];
    if (last && last.questId === e.questId) last.lines.push(e);
    else out.push({ questId: e.questId, lines: [e] });
  }
  return out;
}

/** The next line with takes waiting for a verdict AFTER `sel` in play order (wrapping), or null when none wait. */
export function nextToJudge(entries: readonly QueueEntry[], sel: LineKey | null): QueueEntry | null {
  const waiting = (e: QueueEntry) => e.state === 'awaiting-verdict';
  const at = sel ? entries.findIndex((e) => e.questId === sel.questId && e.lineId === sel.lineId) : -1;
  return [...entries.slice(at + 1), ...entries.slice(0, at + 1)].find((e) => waiting(e) && !(sel && e.questId === sel.questId && e.lineId === sel.lineId)) ?? null;
}

export function VoiceQueue({ queue, quests, selected, onSelect, onExport, exportNotes }: {
  queue: QueueEntry[]; quests: QuestProgress[]; selected: LineKey | null;
  onSelect: (k: LineKey) => void; onExport: (questId: string) => void; exportNotes: Readonly<Record<string, ExportNote>>;
}) {
  if (queue.length === 0) {
    return <p data-testid="voice-queue" style={{ color: 'var(--ink-3)' }}>No quest lines yet: no ledger quest under games/gtai/quests has lines.</p>;
  }
  const progress = new Map(quests.map((q) => [q.questId, q]));
  return (
    <div data-testid="voice-queue" style={{ display: 'grid', gap: 12, alignContent: 'start' }}>
      {groupByQuest(queue).map((g) => {
        const p = progress.get(g.questId);
        const proven = p?.proven ?? g.lines.filter((l) => l.state === 'proven').length;
        const total = p?.total ?? g.lines.length;
        const note = exportNotes[g.questId];
        return (
          <section key={g.questId} data-testid="voice-quest" data-quest={g.questId} style={{ display: 'grid', gap: 6 }}>
            <header style={{ display: 'grid', gap: 4 }}>
              <div style={{ display: 'flex', gap: 6, alignItems: 'baseline', flexWrap: 'wrap' }}>
                <strong style={{ fontFamily: 'var(--font-label)', color: 'var(--ink)' }}>{p?.title ?? g.questId}</strong>
                <MicroLabel mono tone="muted">{g.questId} · {proven}/{total} proven</MicroLabel>
                <Tooltip content="Writes only the proven lines into the game">
                <button type="button" className="focus-ring" data-testid="voice-export" disabled={note?.busy} onClick={() => onExport(g.questId)}
                  style={{ marginLeft: 'auto', fontSize: 14, padding: '2px 8px', border: '1px solid var(--line)', borderRadius: 4, background: 'transparent', color: note?.busy ? 'var(--ink-3)' : 'var(--ink)', cursor: note?.busy ? 'default' : 'pointer' }}>
                  {note?.busy ? 'Exporting…' : 'Export proven'}
                </button>
                </Tooltip>
              </div>
              <MeterBar value={proven} max={Math.max(1, total)} color="var(--accent)" ariaLabel={`${g.questId} proven lines`} valueText={`${proven} of ${total} proven`} />
              {note && <span role="status" data-testid="voice-export-note" style={{ fontSize: 14, color: 'var(--ink-3)' }}>{note.text}</span>}
            </header>
            <ol style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 2 }}>
              {g.lines.map((l) => {
                const active = selected?.questId === l.questId && selected.lineId === l.lineId;
                const s = LINE_STATE[l.state];
                const notes = [
                  l.lineClass === 'bark' && `Bark: ${l.when.join(', ')}`,
                  l.auditions > 0 && 'The speaker has no cast voice: these takes are auditions and cannot prove the line',
                  l.unscreened > 0 && 'The read-back failed or is off for these takes: nothing screened their words, so listen closely',
                ].filter((x): x is string => Boolean(x));
                return (
                  <li key={l.lineId}>
                    <Tooltip multiline content={notes.length ? notes.map((x) => <span key={x} className="block">{x}</span>) : null}>
                    <button type="button" className="focus-ring-inset" data-testid="voice-queue-line" data-line={l.lineId} aria-current={active ? 'true' : undefined}
                      onClick={() => onSelect({ questId: l.questId, lineId: l.lineId })}
                      style={{ width: '100%', textAlign: 'left', display: 'grid', gap: 2, padding: 6, border: `1px solid ${active ? 'var(--accent)' : 'var(--line)'}`, borderRadius: 4, background: active ? 'var(--tint)' : 'transparent', color: 'var(--ink)', cursor: 'pointer' }}>
                      <span style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
                        <MicroLabel mono tone="muted">{l.speaker}</MicroLabel>
                        <StatusTag level={s.level} word={s.word} />
                        {l.lineClass === 'bark' && <span data-testid="voice-line-class"><MicroLabel mono tone="muted">bark</MicroLabel></span>}
                        {l.takes > 0 && <MicroLabel mono tone="muted">{l.takes} {l.takes === 1 ? 'take' : 'takes'}{l.pending && l.state !== 'proven' ? ` · ${l.pending} pending` : ''}</MicroLabel>}
                        {l.auditions > 0 && <span data-testid="voice-line-audition"><StatusTag level="warn" word={`${l.auditions} audition${l.auditions === 1 ? '' : 's'}`} /></span>}
                        {l.unscreened > 0 && <span data-testid="voice-line-unscreened"><StatusTag level="warn" word={`${l.unscreened} unscreened`} /></span>}
                        {l.flagged > 0 && <span data-testid="voice-line-flagged"><StatusTag level="warn" word={`${l.flagged} flagged`} /></span>}
                      </span>
                      <span style={{ fontSize: 15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{l.text}</span>
                    </button>
                    </Tooltip>
                  </li>
                );
              })}
            </ol>
          </section>
        );
      })}
    </div>
  );
}
