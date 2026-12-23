'use client';

/**
 * The conversation column of one thread: its state notice (preparing, failed, stopped by the fence, interrupted,
 * closed), the transcript, and the composer — Enter sends, Shift+Enter is a new line. While a turn runs the composer
 * gives way to Stop, which ends the turn AND puts the board back where the turn began. Close lives behind the "…"
 * menu with a confirmation. Every act here is an owner act: gated, and off (with the reason) without a token.
 */
import { useId, useState, type KeyboardEvent, type ReactNode } from 'react';
import { MoreHorizontal, Square } from 'lucide-react';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { LoadingRow } from '@/components/ui/LoadingRow';
import { MicroLabel } from '@/components/ui/MicroLabel';
import { Tooltip } from '@/components/ui/Tooltip';
import { Button } from '@/components/layout-lab/ui/Button';
import { Textarea } from '@/components/layout-lab/ui/Field';
import { useHeaderPopover } from '@/components/layout-lab/hooks/useHeaderPopover';
import type { LabTheme } from '@/components/layout-lab/theme';
import { useUnsent } from '@/hooks/useUnsent';
import type { Result } from '@/types/result';
import { STUDIO_MESSAGE_MAX, type StudioControl, type StudioThread } from '@/lib/studio/studioTypes';
import type { StudioSession } from './studioSession';
import { StudioTranscript } from './studioTranscript';
import { THREAD_STATE } from './studioThreads';

function Notice({ t, tone, testId, children }: { t: LabTheme; tone: 'bad' | 'warn' | 'muted'; testId: string; children: ReactNode }) {
  const color = tone === 'bad' ? t.bad : tone === 'warn' ? t.warn : t.muted;
  return (
    <div data-testid={testId} role={tone === 'muted' ? 'status' : 'alert'}
      style={{ display: 'grid', gap: 'var(--lab-s2)', padding: 'var(--lab-s3)', border: `1px solid ${color}`, borderLeft: `4px solid ${color}`, borderRadius: 'var(--lab-r-sm)', fontSize: 'var(--lab-fs-sm)', color: t.text }}>
      {children}
    </div>
  );
}

function StateNotice({ t, th, offReason, busy, onClear }: { t: LabTheme; th: StudioThread; offReason: string | null; busy: boolean; onClear: () => void }) {
  switch (th.state) {
    case 'preparing': return <LoadingRow variant="inline" label="Preparing the workspace…" />;
    case 'failed': return <Notice t={t} tone="bad" testId="studio-failed"><strong>✕ The workspace could not be prepared.</strong><span>{th.reason ?? 'No reason was recorded.'}</span></Notice>;
    case 'breached': return (
      <Notice t={t} tone="bad" testId="studio-breached">
        <strong>✕ Stopped: the last turn changed something outside its branch.</strong>
        <span>{th.reason ?? 'No reason was recorded.'} The check runs after each turn, so look at what changed before continuing.</span>
        <Tooltip content={offReason} multiline><Button data-testid="studio-clear-breach" variant="solid" disabled={offReason !== null || busy} onClick={onClear} style={{ justifySelf: 'start' }}>Clear and continue</Button></Tooltip>
      </Notice>
    );
    case 'interrupted': return <Notice t={t} tone="warn" testId="studio-interrupted"><span>⚠ The server lost this turn{th.reason ? ` (${th.reason})` : ''}. Send a message to continue.</span></Notice>;
    case 'closed': return <Notice t={t} tone="muted" testId="studio-closed"><span>This thread is closed. Its branch {th.branch} is kept; the conversation is read-only.</span></Notice>;
    default: return null;
  }
}

export function StudioChat({ t, session, connected, gateReason, send, control }: {
  t: LabTheme; session: StudioSession; connected: boolean;
  /** Why owner acts are off (no gate token yet); null = on. */
  gateReason: string | null;
  send: (text: string) => Promise<Result<unknown, string>>;
  control: (body: StudioControl) => Promise<Result<unknown, string>>;
}) {
  const composerId = useId();
  // Each thread keeps its own unsent message: it is never carried into another one.
  const [text, setText, forgetText] = useUnsent(session.thread ? `studio-message:${session.thread.gameId}:${session.thread.slug}` : null, '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { open: menu, toggle, close, panelRef, wrapperProps } = useHeaderPopover();
  const [confirmClose, setConfirmClose] = useState(false);
  const th = session.thread;
  if (!th) return <LoadingRow variant="inline" label="Reading the thread…" />;
  const running = th.state === 'running';
  const canSend = th.state === 'idle' || th.state === 'interrupted';
  const st = THREAD_STATE[th.state];

  const act = async (p: Promise<Result<unknown, string>>): Promise<boolean> => {
    setBusy(true); setError(null);
    const r = await p;
    setBusy(false);
    if (!r.ok) setError(r.error);
    return r.ok;
  };
  const submit = async () => {
    const body = text.trim();
    if (!body || !canSend || gateReason || busy) return;
    if (await act(send(body))) forgetText();
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); void submit(); }
  };

  return (
    <section data-testid="studio-chat" aria-label="Conversation" style={{ display: 'flex', flexDirection: 'column', gap: 'var(--lab-s3)', minHeight: 0, height: '100%' }}>
      <header style={{ display: 'flex', alignItems: 'flex-start', gap: 'var(--lab-s2)' }}>
        <div style={{ flex: 1, minWidth: 0, display: 'grid', gap: 2 }}>
          <h2 style={{ margin: 0, fontSize: 'var(--lab-fs-md, 16px)', color: t.inkDeep, overflowWrap: 'anywhere' }}>{th.title}</h2>
          <MicroLabel mono tone="muted">{th.branch} · {st?.word ?? th.state}{running && !connected ? ' · reconnecting to the live stream…' : ''}</MicroLabel>
        </div>
        {th.state !== 'closed' && (
          <span {...wrapperProps} style={{ position: 'relative', flexShrink: 0 }}>
            <Button data-testid="studio-thread-menu" aria-label="Thread actions" aria-haspopup="menu" aria-expanded={menu} onClick={toggle} style={{ padding: 'var(--lab-s1)' }}>
              <MoreHorizontal size={16} aria-hidden />
            </Button>
            {menu && (
              <div ref={panelRef} tabIndex={-1} role="menu" style={{ position: 'absolute', right: 0, top: '100%', zIndex: 2, background: t.panel, border: `1px solid ${t.line}`, borderRadius: 'var(--lab-r-sm)', padding: 'var(--lab-s1)' }}>
                <Tooltip multiline content={running ? 'Stop the turn first' : gateReason}>
                <Button role="menuitem" data-testid="studio-close-thread" disabled={running || gateReason !== null}
                  onClick={() => { close(); setConfirmClose(true); }}>Close thread…</Button>
                </Tooltip>
              </div>
            )}
          </span>
        )}
      </header>
      <StateNotice t={t} th={th} offReason={gateReason} busy={busy} onClear={() => void act(control({ action: 'clear-breach' }))} />
      <div style={{ flex: 1, minHeight: 0, overflow: 'auto' }}>
        <StudioTranscript t={t} messages={session.messages} live={session.live} refused={session.refused} running={running} />
      </div>
      {error && <span role="alert" data-testid="studio-chat-error" style={{ fontSize: 'var(--lab-fs-xs)', color: t.bad }}>Not done: {error}</span>}
      {running && (
        <Tooltip content={gateReason ?? 'Stop the turn and put the board back where it began'} multiline>
          <Button data-testid="studio-stop" variant="solid" disabled={gateReason !== null || busy}
            onClick={() => void act(control({ action: 'stop' }))} style={{ justifySelf: 'start', alignSelf: 'flex-start' }}>
            <Square size={12} aria-hidden />Stop
          </Button>
        </Tooltip>
      )}
      {th.state !== 'closed' && !running && (
        <div style={{ display: 'grid', gap: 'var(--lab-s1)' }}>
          <label htmlFor={composerId}><MicroLabel mono uppercase tone="muted">Message</MicroLabel></label>
          <Textarea id={composerId} data-testid="studio-composer" rows={3} value={text} maxLength={STUDIO_MESSAGE_MAX} disabled={!canSend}
            placeholder={canSend ? 'Enter sends · Shift+Enter for a new line' : 'Not available in this state'} onChange={(e) => setText(e.target.value)} onKeyDown={onKey} />
          <span style={{ display: 'flex', alignItems: 'center', gap: 'var(--lab-s2)', flexWrap: 'wrap' }}>
            <Button data-testid="studio-send" variant="solid" disabled={!canSend || !text.trim() || busy || gateReason !== null} onClick={() => void submit()}>{busy ? 'Sending…' : 'Send'}</Button>
            {gateReason && <span role="status" style={{ fontSize: 'var(--lab-fs-xs)', color: t.muted }}>{gateReason}</span>}
          </span>
        </div>
      )}
      <ConfirmDialog open={confirmClose} onClose={() => setConfirmClose(false)} title="Close this thread?"
        description={`The worktree is removed; the branch ${th.branch} and the conversation are kept. A closed thread cannot take new messages.`}
        confirmLabel="Close thread" busyLabel="Closing…"
        onConfirm={async () => { const r = await control({ action: 'close' }); if (!r.ok) throw new Error(r.error); }} />
    </section>
  );
}
