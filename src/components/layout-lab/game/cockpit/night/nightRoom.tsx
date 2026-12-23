'use client';

/**
 * The Night room — the owner's morning page, in PoF (it used to be an external HTML page + a copy-verdict
 * button). A night picker (newest first; a night without a page is listed disabled, with why), then the page:
 * the lanes on the left (name, one-line verdict, "2/3 answered") and the selected lane on the right.
 * Answers are drafted across the whole night and sent in ONE submit; changing an already-recorded choice
 * asks first.
 */
import { useId, useState } from 'react';
import { MoonStar } from 'lucide-react';
import { LoadingRow } from '@/components/ui/LoadingRow';
import { EmptyState } from '@/components/ui/EmptyState';
import { MicroLabel } from '@/components/ui/MicroLabel';
import { InlineErrorRetry } from '@/components/ui/InlineErrorRetry';
import type { LabTheme } from '@/components/layout-lab/theme';
import type { NightSummary } from '@/lib/games/nights/nightTypes';
import { cockpitUrls, isNightPage, isNightsList, useApiRead } from '../cockpitData';
import { useDecisionsGate } from '../../decisions/decisionsData';
import { NightPageView } from './nightPageView';

/** A night's line in the picker. Exported for tests. */
export function nightOptionLabel(n: NightSummary): string {
  if (!n.hasPage && n.problem) return `Night ${n.night} · the morning page can not be read`;
  if (!n.hasPage) return `Night ${n.night} — no morning page yet`;
  const open = n.problem ? 'answers can not be read' : n.openCalls === 0 ? 'all answered' : `${n.openCalls} open`;
  return `Night ${n.night} · ${n.lanes} ${n.lanes === 1 ? 'lane' : 'lanes'} · ${open}`;
}

export function NightRoom({ t, gameId, onChanged, initialNight, initialLane }: {
  t: LabTheme; gameId: string; onChanged?: () => void; initialNight?: string; initialLane?: string;
}) {
  const pickerId = useId();
  const list = useApiRead(cockpitUrls.nights(gameId), isNightsList);
  // `initialNight` / `initialLane` (a Studio card's binding) open that page and lane first; the owner can move on.
  const [picked, setPicked] = useState<string | null>(initialNight ?? null);
  const nights = list.read.kind === 'ok' ? list.read.data.nights : [];
  const night = picked ?? nights.find((n) => n.hasPage)?.night ?? null;
  const page = useApiRead(night ? cockpitUrls.night(gameId, night) : null, isNightPage);
  // The human gate (the Decisions room's page token): held here so a page re-read keeps it.
  const gate = useDecisionsGate(gameId);

  if (list.read.kind === 'loading') return <LoadingRow variant="inline" label="Reading the nights…" />;
  if (list.read.kind === 'error') return <InlineErrorRetry message={`nights unavailable (${list.read.message})`} onRetry={list.reread} />;
  const l = list.read.data;
  if (!l.configured) {
    return <EmptyState icon={MoonStar} title="No night roots configured" description={l.reason ?? 'This game declares no night roots.'} />;
  }
  if (nights.length === 0) {
    return <EmptyState icon={MoonStar} title="No nights yet" description={l.reason ?? 'No night root folder was found for this game.'} />;
  }
  return (
    <div data-testid="night-room" style={{ display: 'grid', gap: 'var(--lab-s4)', minWidth: 0 }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 'var(--lab-s2)' }}>
        <label htmlFor={pickerId}><MicroLabel mono uppercase tone="muted">Night</MicroLabel></label>
        <select id={pickerId} data-testid="night-picker" className="focus-ring" value={night ?? ''} onChange={(e) => setPicked(e.target.value)}
          style={{ padding: 'var(--lab-s1) var(--lab-s2)', fontSize: 'var(--lab-fs-sm)', color: 'var(--lab-ink)', background: 'var(--lab-panel)', border: '1px solid var(--lab-line)', borderRadius: 'var(--lab-r-sm)' }}>
          {night === null && <option value="">Pick a night</option>}
          {nights.map((n) => <option key={n.night} value={n.night} disabled={!n.hasPage && !n.problem}>{nightOptionLabel(n)}</option>)}
        </select>
      </div>
      {night === null && <p style={{ margin: 0, fontSize: 'var(--lab-fs-sm)', color: 'var(--lab-muted)' }}>No night has a morning page yet; the runner writes one when a night ends.</p>}
      {night !== null && page.read.kind === 'loading' && <LoadingRow variant="inline" label={`Reading night ${night}…`} />}
      {page.read.kind === 'error' && <InlineErrorRetry message={`night ${night} unavailable (${page.read.message})`} onRetry={page.reread} />}
      {page.read.kind === 'ok' && page.read.stale && <InlineErrorRetry dense message={`This night may be out of date (${page.read.stale})`} onRetry={page.reread} />}
      {page.read.kind === 'ok' && (
        // Keyed on the read: a fresh read (after a submit) restarts the draft from what is now recorded.
        <NightPageView key={`${page.read.data.night}@${page.read.data.readAt}`} t={t} gameId={gameId} page={page.read.data} gate={gate}
          initialLane={page.read.data.night === initialNight ? initialLane : undefined}
          onSubmitted={() => { page.reread(); list.reread(); onChanged?.(); }} />
      )}
    </div>
  );
}
