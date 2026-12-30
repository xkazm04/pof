'use client';

/**
 * The Voice room (lane pof-voice): the owner listens and judges here while the `/gta --voice` CLI
 * generates takes. Queue (lines in play order) beside the selected line; Cast (voices per character).
 * Human gated: verdicts and casting are clicks in this page, carrying its gate token. The selected line changes only by
 * the owner's click ("Approve and next" is one), and is kept for a reload of the tab.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { TabBar } from '@/components/ui/TabBar';
import { LoadingRow } from '@/components/ui/LoadingRow';
import { InlineErrorRetry } from '@/components/ui/InlineErrorRetry';
import { nextToCast, nextToJudge } from './voiceQueue';
import { VoiceQueueTab } from './voiceQueueTab';
import s from './voiceQueueTab.module.css';
import { useExport } from './exportNote';
import { VoiceLine } from './voiceLine';
import { VoiceScene, sceneOf } from './voiceScene';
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

/** The bar over the open line (`voiceQueueTab.module.css`): a line that starts under it is not in sight. */
const BAR = 48;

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
  const exporting = useExport();
  const [heard, setHeard] = useState<ReadonlySet<string>>(new Set());
  const onHeard = useCallback((id: string) => setHeard((was) => (was.has(id) ? was : new Set(was).add(id))), []);
  /** The owner came to this line by a "next" press: the keyboard goes on there, and `said` tells what that press did. */
  const [arrived, setArrived] = useState(false);
  const [said, setSaid] = useState('');
  /** The scene that is open to be heard. It closes when the owner goes to another scene. */
  const [heardScene, setHeardScene] = useState<string | null>(null);
  const lineRef = useRef<HTMLDivElement>(null);
  /** A line the owner opened is brought into the window. Opening the page and the regular re-read move nothing. */
  const bring = useRef(false);
  useLayoutEffect(() => {
    if (!bring.current) return;
    bring.current = false;
    const top = lineRef.current?.getBoundingClientRect().top ?? 0;
    if (top < BAR || top > window.innerHeight / 2) lineRef.current?.scrollIntoView?.({ block: 'start' });
  }, [picked]);
  /** The open scene stands above the line: opening a line from it, or closing it, brings the line and the keyboard into view. */
  const [fromScene, setFromScene] = useState(0);
  useEffect(() => {
    if (!fromScene) return;
    lineRef.current?.focus({ preventScroll: true });
    lineRef.current?.scrollIntoView?.({ block: 'start' });
  }, [fromScene]);
  const openFromScene = (k: LineKey) => { open(k, 'pick'); setFromScene((n) => n + 1); };
  const open = (k: LineKey, by: 'next' | 'pick', done = '') => {
    if (heardScene && sceneAt(k)?.key !== heardScene) setHeardScene(null);
    bring.current = true;
    setPicked({ questId: k.questId, lineId: k.lineId });
    setArrived(by === 'next');
    setSaid(done);
  };

  const data = read.kind === 'ready' ? read.data : null;
  const sceneAt = (k: LineKey | null) => (data ? sceneOf(data.queue, data.voices, k) : null);
  /** What the owner can settle by ear now: a line that waits for a verdict, then a speaker to cast. */
  const nextStop = (from: LineKey | null) => data && (nextToJudge(data.queue, from) ?? nextToCast(data.queue, data.voices, from));
  // The first visit opens the first of those, else the first unproven line; from then on only a click moves it.
  const first = data && (nextStop(null) ?? data.status.next[0] ?? data.queue[0]);
  if (!picked && first) setPicked({ questId: first.questId, lineId: first.lineId });
  const sel = picked;
  const next = nextStop(sel);
  const scene = sceneAt(sel);
  const gone = !!data && !!sel && !data.queue.some((e) => e.questId === sel.questId && e.lineId === sel.lineId);

  return (
    <section ref={roomRef} data-testid="voice-room" aria-label="Voice" style={{ minWidth: 0, display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', alignContent: 'start', gap: 12 }}>
      {data && (
        <span data-testid="voice-status" style={{ fontSize: 14, color: 'var(--ink-3)' }}>
          {data.status.proven} / {data.status.total} lines proven · {data.status.lostLines > 0 && `${data.status.lostLines} lost ${data.status.lostLines === 1 ? 'its' : 'their'} approval · `}{data.status.chars} characters spent on takes · a line is proven only by your approval
        </span>
      )}
      <GateNote gate={gate} listen />
      <CastUnsaved voices={data?.voices ?? []} />
      <TabBar tabs={TABS} activeId={tab} onChange={setTab} layoutId="voice-room-tabs" accent="var(--accent)" ariaLabel="Voice room sections" />
      {read.kind === 'loading' && <LoadingRow variant="inline" label="Reading the line queue…" />}
      {read.kind === 'error' && <InlineErrorRetry message={`voice room unavailable (${read.reason})`} onRetry={reload} />}
      {read.kind === 'ready' && read.stale && <InlineErrorRetry dense message={`This list may be out of date (${read.stale})`} onRetry={reload} />}
      {data && tab === 'queue' && (
        <VoiceQueueTab data={data} sel={sel} next={next} said={said} onOpen={open} exporting={exporting}>
          {scene && heardScene === scene.key && (
            <VoiceScene key={scene.key} scene={scene} sel={sel} onHeard={onHeard} onOpen={openFromScene} onClose={() => { setHeardScene(null); setFromScene((n) => n + 1); }} />
          )}
          <div ref={lineRef} tabIndex={-1} className={`focus-ring ${s.line}`}>
            {gone
              ? <p role="status" data-testid="voice-line-gone" style={{ color: 'var(--partial-ink)', fontSize: 15 }}>The line {sel.lineId} of {sel.questId} is no longer in the queue. Pick another line, or use Next to judge.</p>
              : <VoiceLine sel={sel} arrived={arrived} gate={gate} heard={heard} onHeard={onHeard} onChanged={reload}
                  onScene={scene && heardScene !== scene.key ? () => setHeardScene(scene.key) : null}
                  onNext={next && sel ? () => open(next, 'next', `${sel.lineId} is proven.`) : null} />}
          </div>
        </VoiceQueueTab>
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
