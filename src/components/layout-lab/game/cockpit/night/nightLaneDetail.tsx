'use client';

/**
 * The selected lane, right of the roster: its verdict, what it made (media tabs — one medium at a time, large),
 * what it got and where it is weak, then its calls. The shared calls entry renders the calls alone.
 */
import { useState } from 'react';
import { TabBar } from '@/components/ui/TabBar';
import { MicroLabel } from '@/components/ui/MicroLabel';
import type { LabTheme } from '@/components/layout-lab/theme';
import type { NightCall, NightChoice, NightLane, NightVerdict } from '@/lib/games/nights/nightTypes';
import { DecisionMediaItem } from '../../decisions/decisionMedia';
import { LAB_TABBAR_SCOPE } from '../cockpitTabs';
import { NightCallCard } from './nightCallCard';
import type { NightDraft } from './nightDraft';

const short = (s: string, n = 28) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function NightMedia({ t, lane }: { t: LabTheme; lane: NightLane }) {
  const [pick, setPick] = useState(0);
  if (lane.media.length === 0) return null;
  const at = Math.min(pick, lane.media.length - 1);
  const m = lane.media[at];
  const tabs = lane.media.map((x, i) => ({ id: String(i), label: short(x.caption || `${x.kind} ${i + 1}`) }));
  return (
    <div data-testid="night-media" style={{ display: 'grid', gap: 'var(--lab-s2)', minWidth: 0 }}>
      {tabs.length > 1 && (
        <div style={LAB_TABBAR_SCOPE}>
          <TabBar tabs={tabs} activeId={String(at)} onChange={(id) => setPick(Number(id))} layoutId={`night-media-${lane.id}`} accent="var(--lab-ink)" density="compact" ariaLabel={`${lane.name} media`} />
        </div>
      )}
      <DecisionMediaItem key={at} t={t} media={m} caption={m.caption} maxHeight="56vh" />
    </div>
  );
}

function Bullets({ title, items, testId }: { title: string; items: readonly string[]; testId: string }) {
  if (items.length === 0) return null;
  return (
    <div data-testid={testId} style={{ display: 'grid', gap: 'var(--lab-s1)', flex: '1 1 240px', minWidth: 0 }}>
      <MicroLabel mono uppercase tone="muted">{title}</MicroLabel>
      <ul style={{ margin: 0, paddingLeft: 'var(--lab-s4)', display: 'grid', gap: 'var(--lab-s1)', fontSize: 'var(--lab-fs-sm)', color: 'var(--lab-ink-deep)' }}>
        {items.map((g, i) => <li key={i}>{g}</li>)}
      </ul>
    </div>
  );
}

export function NightCalls({ calls, draft, recorded, onChoose, onNote }: {
  calls: readonly NightCall[]; draft: NightDraft; recorded: ReadonlyMap<string, NightVerdict>;
  onChoose: (key: string, c: NightChoice) => void; onNote: (key: string, note: string) => void;
}) {
  if (calls.length === 0) return <p style={{ margin: 0, fontSize: 'var(--lab-fs-sm)', color: 'var(--lab-muted)' }}>No calls for you here.</p>;
  return (
    <section aria-label="Calls" style={{ display: 'grid' }}>
      <MicroLabel mono uppercase tone="muted">Your calls</MicroLabel>
      {calls.map((c) => (
        <NightCallCard key={c.key} call={c} answer={draft[c.key]} recorded={recorded.get(c.key)}
          onChoose={(ch) => onChoose(c.key, ch)} onNote={(n) => onNote(c.key, n)} />
      ))}
    </section>
  );
}

export function NightLaneDetail({ t, lane, children }: { t: LabTheme; lane: NightLane; children: React.ReactNode }) {
  return (
    <article data-testid="night-lane" data-lane={lane.id} style={{ display: 'grid', gap: 'var(--lab-s4)', minWidth: 0 }}>
      <header style={{ display: 'grid', gap: 'var(--lab-s1)' }}>
        <h3 style={{ margin: 0, fontSize: 'var(--lab-fs-lg)', color: 'var(--lab-ink-deep)' }}>
          {lane.name}
          {lane.commits !== undefined && <span style={{ marginLeft: 'var(--lab-s2)', fontFamily: 'var(--lab-font-mono)', fontSize: 'var(--lab-fs-xs)', color: 'var(--lab-muted)' }}>{lane.commits} {lane.commits === 1 ? 'commit' : 'commits'}</span>}
        </h3>
        {lane.verdict && <p style={{ margin: 0, fontSize: 'var(--lab-fs-sm)', color: 'var(--lab-text)' }}>{lane.verdict}</p>}
      </header>
      <NightMedia key={lane.id} t={t} lane={lane} />
      {(lane.got.length > 0 || lane.weak.length > 0) && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--lab-s5)' }}>
          <Bullets title="Got" items={lane.got} testId="night-got" />
          <Bullets title="Weak" items={lane.weak} testId="night-weak" />
        </div>
      )}
      {children}
    </article>
  );
}
