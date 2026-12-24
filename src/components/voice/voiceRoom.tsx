'use client';

/**
 * The Voice room (lane pof-voice): the owner listens and judges here while the `/gta --voice` CLI
 * generates takes. Queue (lines in play order) beside the selected line; Cast (voices per character).
 * Human gated: verdicts and casting are clicks in this page, carrying its gate token. The selected line changes only by
 * the owner's click, and is kept for a reload of the tab.
 */
import { useEffect, useState } from 'react';
import { TabBar } from '@/components/ui/TabBar';
import { MicroLabel } from '@/components/ui/MicroLabel';
import { LoadingRow } from '@/components/ui/LoadingRow';
import { InlineErrorRetry } from '@/components/ui/InlineErrorRetry';
import type { QueueEntry } from '@/lib/voice/types';
import { VoiceQueue, nextToJudge } from './voiceQueue';
import { useExport } from './exportNote';
import { VoiceLine } from './voiceLine';
import { VoiceCast } from './voiceCast';
import { useGateToken } from '@/components/workroom/gate';
import { GateNote } from '@/components/workroom/GateNote';
import { readKeptText, setKeptText } from '@/components/workroom/keptText';
import { CastUnsaved } from './castUnsaved';
import { useVoiceApi } from './voiceApi';
import { useVoiceRoom, type LineKey } from './voiceRoomData';
import { closeCasting, openCasting, useCastParam } from './voiceAddress';
import { VoiceCasting } from './voiceCasting';
import { useExclusivePlayback } from './voiceExclusivePlay';

export { exportNoteText } from './exportNote';

type Tab = 'queue' | 'cast' | 'casting';
const TABS = [{ id: 'queue' as const, label: 'Queue' }, { id: 'cast' as const, label: 'Cast' }, { id: 'casting' as const, label: 'Casting rounds' }];

/** `cast`: the address's `cast=` as the server read it (null = the Casting page is not open). */
export function VoiceRoom({ cast }: { cast: string | null }) {
  const api = useVoiceApi();
  const { read, reload } = useVoiceRoom();
  const gate = useGateToken(`${api.base}/gate`);
  const roomRef = useExclusivePlayback<HTMLElement>();
  const [localTab, setLocalTab] = useState<Exclude<Tab, 'casting'>>('queue');
  // The Casting page is addressable (`?cast=<character>`), so its tab is derived from the address.
  const castParam = useCastParam(cast);
  const tab: Tab = castParam !== null ? 'casting' : localTab;
  const setTab = (next: Tab) => {
    if (next === 'casting') { openCasting(''); return; }
    if (castParam !== null) closeCasting();
    setLocalTab(next);
  };
  const lineKey = `line:${api.base}`;
  const [picked, setPicked] = useState<LineKey | null>(() => keptLine(lineKey));
  useEffect(() => { if (picked) setKeptText(lineKey, JSON.stringify(picked)); }, [lineKey, picked]);
  const { notes, run } = useExport();

  const data = read.kind === 'ready' ? read.data : null;
  // The first visit opens the next line to judge; from then on only a click moves it.
  const first = data?.status.next[0] ?? data?.queue[0];
  if (!picked && first) setPicked({ questId: first.questId, lineId: first.lineId });
  const sel = picked;
  const gone = !!data && !!sel && !data.queue.some((e) => e.questId === sel.questId && e.lineId === sel.lineId);

  return (
    <section ref={roomRef} data-testid="voice-room" aria-label="Voice" style={{ minWidth: 0, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', alignContent: 'start', gap: 12 }}>
      {data && (
        <span data-testid="voice-status" style={{ fontSize: 14, color: 'var(--ink-3)' }}>
          {data.status.proven} / {data.status.total} lines proven · {data.status.chars} characters spent on takes · a line is proven only by your approval
        </span>
      )}
      <GateNote gate={gate} listen />
      <CastUnsaved voices={data?.voices ?? []} />
      <TabBar tabs={TABS} activeId={tab} onChange={setTab} layoutId="voice-room-tabs" accent="var(--accent)" ariaLabel="Voice room sections" />
      {read.kind === 'loading' && <LoadingRow variant="inline" label="Reading the line queue…" />}
      {read.kind === 'error' && <InlineErrorRetry message={`voice room unavailable (${read.reason})`} onRetry={reload} />}
      {read.kind === 'ready' && read.stale && <InlineErrorRetry dense message={`This list may be out of date (${read.stale})`} onRetry={reload} />}
      {data && tab === 'queue' && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12, alignItems: 'start' }}>
          <div style={{ flex: '1 1 300px', minWidth: 0 }}>
            <VoiceQueue queue={data.queue} quests={data.status.quests} selected={sel} onSelect={setPicked} onExport={(q) => void run(q)} exportNotes={notes} />
          </div>
          <div style={{ flex: '2 1 420px', minWidth: 0, display: 'grid', gap: 6, alignContent: 'start' }}>
            <NextToJudge queue={data.queue} sel={sel} onSelect={setPicked} />
            {gone
              ? <p role="status" data-testid="voice-line-gone" style={{ color: 'var(--partial-ink)', fontSize: 15 }}>The line {sel.lineId} of {sel.questId} is no longer in the queue. Pick another line, or use Next to judge.</p>
              : <VoiceLine sel={sel} gate={gate} onChanged={reload} />}
          </div>
        </div>
      )}
      {tab === 'casting' && <VoiceCasting character={castParam || null} gate={gate.token} />}
      {data && tab === 'cast' && <VoiceCast queue={data.queue} voices={data.voices} gate={gate.token} onChanged={reload} />}
    </section>
  );
}

/** The line this tab had open for this game, or null. */
function keptLine(key: string): LineKey | null {
  try {
    const v = JSON.parse(readKeptText(key)) as Partial<LineKey> | null;
    return typeof v?.questId === 'string' && typeof v.lineId === 'string' ? { questId: v.questId, lineId: v.lineId } : null;
  } catch {
    return null;
  }
}

/** Jump to the next line whose takes wait for a verdict (fewer clicks per verdict, not fewer verdicts). */
function NextToJudge({ queue, sel, onSelect }: { queue: QueueEntry[]; sel: LineKey | null; onSelect: (k: LineKey) => void }) {
  const waiting = queue.filter((e) => e.state === 'awaiting-verdict').length;
  const next = nextToJudge(queue, sel);
  return (
    <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
      <MicroLabel mono tone="muted">{waiting} {waiting === 1 ? 'line waits' : 'lines wait'} for your verdict</MicroLabel>
      <button type="button" className="focus-ring" data-testid="voice-next-to-judge" disabled={!next}
        onClick={() => next && onSelect({ questId: next.questId, lineId: next.lineId })}
        style={{ fontSize: 14, padding: '2px 8px', border: '1px solid var(--line)', borderRadius: 4, background: 'transparent', color: next ? 'var(--ink)' : 'var(--ink-3)', cursor: next ? 'pointer' : 'default' }}>
        {next ? `Next to judge: ${next.lineId} →` : 'Nothing else waiting'}
      </button>
    </div>
  );
}
