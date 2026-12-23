'use client';

/**
 * The threads column: one row per design thread (title, a state chip that is glyph + word, never hue alone, and
 * "waiting on you" while the thread has open asks), then "New thread" — a title, the slug it suggests (editable,
 * checked against `STUDIO_SLUG`), and Create (gated POST).
 */
import { useId, useState } from 'react';
import { Plus } from 'lucide-react';
import { StatusDot, type StatusDotState } from '@/components/ui/StatusDot';
import { StatusTag } from '@/components/ui/StatusTag';
import { LoadingRow } from '@/components/ui/LoadingRow';
import { MicroLabel } from '@/components/ui/MicroLabel';
import { InlineErrorRetry } from '@/components/ui/InlineErrorRetry';
import { Button } from '@/components/layout-lab/ui/Button';
import { Input } from '@/components/layout-lab/ui/Field';
import type { LabTheme } from '@/components/layout-lab/theme';
import { useUnsent } from '@/hooks/useUnsent';
import type { GateState } from '@/components/layout-lab/game/cockpit/cockpitData';
import { STUDIO_SLUG, STUDIO_TITLE_MAX, type StudioThread, type StudioThreadState } from '@/lib/studio/studioTypes';
import { createThread, slugFromTitle, type Read } from './studioData';

export const THREAD_STATE: Record<StudioThreadState, { dot: StatusDotState; word: string }> = {
  preparing: { dot: 'progress', word: 'preparing' },
  idle: { dot: 'idle', word: 'ready' },
  running: { dot: 'progress', word: 'working' },
  interrupted: { dot: 'warn', word: 'interrupted' },
  breached: { dot: 'fail', word: 'stopped: fence' },
  closed: { dot: 'pending', word: 'closed' },
  failed: { dot: 'fail', word: 'failed' },
};

interface NewThreadText { title: string; slug: string | null }
const NO_THREAD_TEXT: NewThreadText = { title: '', slug: null };

function NewThread({ t, gameId, gate, taken, onCreated }: { t: LabTheme; gameId: string; gate: GateState; taken: ReadonlySet<string>; onCreated: (slug: string) => void }) {
  const titleId = useId();
  const slugId = useId();
  const [open, setOpen] = useState(false);
  const [kept, keep, forget] = useUnsent(`studio-new-thread:${gameId}`, NO_THREAD_TEXT);
  const { title, slug: slugEdit } = kept;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const slug = slugEdit ?? slugFromTitle(title);
  const problem = !title.trim() ? 'Name the thread.'
    : !STUDIO_SLUG.test(slug) ? 'The short name uses a-z, 0-9 and dashes, 2 to 40 characters.'
      : taken.has(slug) ? `A thread named ${slug} already exists.` : null;

  if (!open) return <Button data-testid="studio-new-thread" onClick={() => setOpen(true)}><Plus size={14} aria-hidden />New thread{title.trim() ? ' · unsaved text' : ''}</Button>;
  const create = async () => {
    if (problem || !gate.token) return;
    setBusy(true); setError(null);
    const r = await createThread(gameId, { slug, title: title.trim() }, gate.token);
    setBusy(false);
    if (!r.ok) { setError(r.error); return; }
    setOpen(false); forget();
    onCreated(slug);
  };
  return (
    <form data-testid="studio-new-thread-form" onSubmit={(e) => { e.preventDefault(); void create(); }} style={{ display: 'grid', gap: 'var(--lab-s2)' }}>
      <label htmlFor={titleId}><MicroLabel mono uppercase tone="muted">Thread</MicroLabel></label>
      <Input id={titleId} data-testid="studio-new-title" value={title} maxLength={STUDIO_TITLE_MAX} placeholder="Bossart's boss fight" autoFocus onChange={(e) => keep({ ...kept, title: e.target.value })} />
      <label htmlFor={slugId}><MicroLabel mono uppercase tone="muted">Short name (branch studio/…)</MicroLabel></label>
      <Input id={slugId} data-testid="studio-new-slug" value={slug} onChange={(e) => keep({ ...kept, slug: e.target.value })} style={{ fontFamily: 'var(--lab-font-mono)' }} />
      {(problem && title) || error ? <span role="alert" data-testid="studio-new-problem" style={{ fontSize: 'var(--lab-fs-xs)', color: error ? t.bad : t.warn }}>{error ? `Not created: ${error}` : problem}</span> : null}
      {!gate.token && <span role="status" style={{ fontSize: 'var(--lab-fs-xs)', color: t.muted }}>{gate.error ? `No owner token (${gate.error}).` : 'Getting the owner token…'}</span>}
      <span style={{ display: 'flex', gap: 'var(--lab-s2)' }}>
        <Button variant="solid" data-testid="studio-new-create" onClick={() => void create()} disabled={!!problem || busy || !gate.token}>{busy ? 'Creating…' : 'Create'}</Button>
        <Button onClick={() => { setOpen(false); setError(null); forget(); }}>Cancel</Button>
      </span>
    </form>
  );
}

export function StudioThreads({ t, gameId, read, reread, selected, onSelect, gate }: {
  t: LabTheme; gameId: string; read: Read<StudioThread[]>; reread: () => void; selected: string | null; onSelect: (slug: string) => void; gate: GateState;
}) {
  const threads = read.kind === 'ok' ? read.data : [];
  return (
    <nav data-testid="studio-threads" aria-label="Design threads" style={{ display: 'grid', gap: 'var(--lab-s3)', alignContent: 'start', minWidth: 0 }}>
      <MicroLabel mono uppercase tone="muted">Threads</MicroLabel>
      {read.kind === 'loading' && <LoadingRow variant="inline" label="Reading the threads…" />}
      {read.kind === 'ok' && read.stale && <InlineErrorRetry dense message={`This list may be out of date (${read.stale})`} onRetry={reread} />}
      {read.kind === 'error' && <InlineErrorRetry dense message={`threads unavailable (${read.message})`} onRetry={reread} />}
      {read.kind === 'ok' && threads.length === 0 && <p style={{ margin: 0, fontSize: 'var(--lab-fs-sm)', color: t.muted }}>No threads yet. Start one for the thing you want to design.</p>}
      <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 2 }}>
        {threads.map((th) => {
          const st = THREAD_STATE[th.state] ?? { dot: 'pending' as const, word: th.state };
          const on = th.slug === selected;
          return (
            <li key={th.slug}>
              <button type="button" className="focus-ring" data-testid="studio-thread" data-slug={th.slug} data-state={th.state} aria-current={on ? 'true' : undefined}
                onClick={() => onSelect(th.slug)}
                style={{ width: '100%', textAlign: 'left', display: 'grid', gap: 2, padding: 'var(--lab-s2) var(--lab-s3)', cursor: 'pointer', color: t.text,
                  background: on ? t.accentBg : 'transparent', border: `1px solid ${on ? t.line : 'transparent'}`, borderRadius: 'var(--lab-r-sm)' }}>
                <span style={{ fontSize: 'var(--lab-fs-sm)', color: t.inkDeep, overflowWrap: 'anywhere' }}>{th.title}</span>
                <span style={{ display: 'flex', alignItems: 'center', gap: 'var(--lab-s2)', flexWrap: 'wrap', fontSize: 'var(--lab-fs-xs)', color: t.muted }}>
                  <StatusDot state={st.dot} size="sm" label={st.word} /><span data-testid="studio-thread-state">{st.word}</span>
                  {th.openAsks > 0 && <StatusTag level="warn" word="waiting on you" />}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <NewThread t={t} gameId={gameId} gate={gate} taken={new Set(threads.map((x) => x.slug))} onCreated={(s) => { reread(); onSelect(s); }} />
    </nav>
  );
}
