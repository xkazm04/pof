'use client';

/**
 * The Studio view — design sessions with the assistant (spark game-cockpit Phase B, 2026-12-13). Three columns:
 * the game's design threads (left), the board the assistant composes from PoF's own views (centre), and the
 * conversation (right). Below ~1200 px the conversation becomes a drawer over the board's right edge; below
 * ~720 px the threads sit above the board. A game that declares no `studio` (no game repo to branch) says so and
 * offers nothing to click. Wire contract: `@/lib/studio/studioTypes`; doc: `docs/architecture/studio.md`.
 */
import { useState } from 'react';
import { MessagesSquare, X } from 'lucide-react';
import { EmptyState } from '@/components/ui/EmptyState';
import { MicroLabel } from '@/components/ui/MicroLabel';
import { useViewportWidth } from '@/hooks/useViewportWidth';
import { builtInGame } from '@/lib/games/registry';
import type { GameId } from '@/lib/games/types';
import { studioUrls, type StudioControl } from '@/lib/studio/studioTypes';
import type { LabTheme } from './theme';
import { Button } from './ui/Button';
import { LAB_TABBAR_SCOPE } from './game/cockpit/cockpitTabs';
import { useDecisionsGate } from './game/decisions/decisionsData';
import { sendControl, sendMessage, threadsOf, useStudioRead } from './studio/studioData';
import { useStudioSession } from './studio/useStudioSession';
import { StudioThreads } from './studio/studioThreads';
import { StudioBoardView } from './studio/studioBoard';
import { StudioChat } from './studio/studioChat';

/** Viewport widths where the layout changes shape. */
export const STUDIO_WIDE = 1200;
const STUDIO_STACK = 720;
const BOARD_SPANS = 900;

const COLUMN = { minHeight: 0, overflow: 'auto', padding: 'var(--lab-s4)' } as const;

function StudioRoom({ t, gameId }: { t: LabTheme; gameId: GameId }) {
  const threads = useStudioRead(studioUrls.threads(gameId), threadsOf);
  const [picked, setPicked] = useState<string | null>(null);
  const [drawer, setDrawer] = useState(false);
  const width = useViewportWidth();
  const gate = useDecisionsGate(gameId);
  const list = threads.read.kind === 'ok' ? threads.read.data : [];
  const selected = picked ?? list.find((x) => x.state !== 'closed')?.slug ?? list[0]?.slug ?? null;
  const { session, error, connected, reread } = useStudioSession(gameId, selected);

  // The selected thread's live state wins over the list's last read.
  const live = session.thread;
  const listRead = threads.read.kind === 'ok' && live
    ? { ...threads.read, data: threads.read.data.map((x) => (x.slug === live.slug ? live : x)) }
    : threads.read;
  const gateReason = gate.token ? null : gate.error ? `No owner token (${gate.error}).` : 'Getting the owner token…';
  const controlsOff = gateReason ?? (live?.state === 'closed' ? 'This thread is closed.' : null);
  const control = async (body: StudioControl) => {
    const r = await sendControl(gameId, selected ?? '', body, gate.token ?? '');
    reread();
    if (body.action === 'close') threads.reread();
    return r;
  };
  const send = async (text: string) => {
    const r = await sendMessage(gameId, selected ?? '', text, gate.token ?? '');
    reread();
    return r;
  };

  const wide = width >= STUDIO_WIDE;
  const stacked = width < STUDIO_STACK;
  const chat = selected ? <StudioChat t={t} session={session} connected={connected} gateReason={gateReason} send={send} control={control} /> : null;

  return (
    <section data-testid="studio-view" data-layout={wide ? 'wide' : stacked ? 'stacked' : 'drawer'} aria-label="Studio"
      style={{ ...LAB_TABBAR_SCOPE, flex: 1, minHeight: 0, position: 'relative', display: 'grid', color: t.text,
        gridTemplateColumns: wide ? '240px minmax(0, 1fr) 380px' : stacked ? 'minmax(0, 1fr)' : '220px minmax(0, 1fr)',
        gridTemplateRows: stacked ? 'auto minmax(0, 1fr)' : 'minmax(0, 1fr)' }}>
      <div style={{ ...COLUMN, borderRight: stacked ? undefined : `1px solid ${t.line}`, borderBottom: stacked ? `1px solid ${t.line}` : undefined }}>
        <StudioThreads t={t} gameId={gameId} read={listRead} reread={threads.reread} selected={selected} onSelect={(s) => { setPicked(s); setDrawer(true); }} gate={gate} />
      </div>
      <div style={{ ...COLUMN, display: 'grid', gap: 'var(--lab-s3)', alignContent: 'start' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 'var(--lab-s2)' }}>
          <MicroLabel mono uppercase tone="muted">Board{live ? ` · ${live.title}` : ''}</MicroLabel>
          {!wide && selected && (
            <Button data-testid="studio-chat-toggle" aria-expanded={drawer} aria-controls="studio-chat-drawer" onClick={() => setDrawer((d) => !d)}>
              <MessagesSquare size={14} aria-hidden />Conversation
            </Button>
          )}
        </div>
        {error && <span role="alert" data-testid="studio-read-error" style={{ fontSize: 'var(--lab-fs-xs)', color: t.warn }}>Showing what was last read; {error}.</span>}
        {selected
          ? <StudioBoardView t={t} gameId={gameId} slug={selected} board={session.board} gate={gate} controlsOff={controlsOff} wide={width >= BOARD_SPANS} control={control} />
          : <p style={{ margin: 0, fontSize: 'var(--lab-fs-sm)', color: t.muted }}>Start a thread on the left to design something with the assistant.</p>}
      </div>
      {wide && chat && <div style={{ ...COLUMN, borderLeft: `1px solid ${t.line}` }}>{chat}</div>}
      {!wide && chat && drawer && (
        <aside id="studio-chat-drawer" data-testid="studio-chat-drawer" aria-label="Conversation"
          style={{ ...COLUMN, position: 'absolute', top: 0, right: 0, bottom: 0, width: 'min(380px, 100%)', zIndex: 3, background: t.panel, borderLeft: `1px solid ${t.line}`, boxShadow: 'var(--lab-shadow-lg, none)' }}>
          <Button aria-label="Close the conversation drawer" onClick={() => setDrawer(false)} style={{ float: 'right', padding: 'var(--lab-s1)' }}><X size={14} aria-hidden /></Button>
          {chat}
        </aside>
      )}
    </section>
  );
}

export function StudioView({ t, gameId, title }: { t: LabTheme; gameId: GameId; title?: string }) {
  // Studio threads are a built-in game's (`GameDef.studio`); a registered game (WP-H1) declares none yet.
  const game = builtInGame(gameId);
  if (!game?.studio) {
    return (
      <section data-testid="studio-view" data-layout="not-configured" aria-label="Studio" style={{ ...LAB_TABBAR_SCOPE, flex: 1, minHeight: 0, display: 'grid', placeItems: 'center' }}>
        <EmptyState icon={MessagesSquare} title="Studio needs a game repo"
          description={`Studio threads work in branches of a game's own repository; ${game?.title ?? title ?? gameId} declares none, so there is nothing to design against here.`} />
      </section>
    );
  }
  return <StudioRoom t={t} gameId={gameId} />;
}
