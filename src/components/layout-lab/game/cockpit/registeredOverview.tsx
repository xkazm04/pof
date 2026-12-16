'use client';

/**
 * The Cockpit Overview of a REGISTERED game (WP-H1): a game added as data (`pof.game.json` in its own folder) has no
 * pipelines, canon profile or rooms yet, so its Overview is the facts PoF holds about it — engine and its L2 binding,
 * framework, the folder it was registered from — and, when its folder or manifest broke, the reason (listed, never
 * dropped). Status reads through the shared `StatusTag` (glyph + word) and the failure through `InlineErrorRetry`.
 */
import type { CSSProperties, ReactNode } from 'react';
import { InlineErrorRetry } from '@/components/modules/shared/InlineErrorRetry';
import { MicroLabel } from '@/components/ui/MicroLabel';
import { StatusTag } from '@/components/ui/StatusTag';
import { engineStateOf } from '@/lib/games/scope';
import type { GameSummary } from '@/lib/games/gameSummary';
import type { GameDef } from '@/lib/games/types';
import { engineWords } from '../operations/ProjectFacts';

const PAD: CSSProperties = { flex: 1, minHeight: 0, overflow: 'auto', padding: 'var(--lab-s4) var(--lab-s6)', display: 'grid', gap: 'var(--lab-s4)', alignContent: 'start' };
const DD: CSSProperties = { margin: 0, fontSize: 'var(--lab-fs-sm)', color: 'var(--lab-ink-deep)', overflowWrap: 'anywhere' };

function Fact({ label, children, testId }: { label: string; children: ReactNode; testId: string }) {
  return (
    <div style={{ display: 'grid', gap: 2 }}>
      <dt><MicroLabel mono uppercase tone="muted">{label}</MicroLabel></dt>
      <dd data-testid={testId} style={DD}>{children}</dd>
    </div>
  );
}

export function RegisteredGameOverview({ game, summary, onRetry }: { game: GameDef; summary: GameSummary; onRetry: () => void }) {
  if (summary.problem) {
    return (
      <section data-testid="registered-game-overview" data-state="problem" aria-label={`${summary.title} overview`} style={PAD}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 'var(--lab-s2)' }}>
          <StatusTag level="bad" word="unavailable" />
          <span style={DD}>This registered game cannot be read from its folder.</span>
        </div>
        <InlineErrorRetry message={summary.problem} onRetry={onRetry} />
        {summary.root && <dl style={{ margin: 0 }}><Fact label="Registered folder" testId="registered-game-root">{summary.root}</Fact></dl>}
      </section>
    );
  }
  const engine = engineWords(engineStateOf(game));
  return (
    <section data-testid="registered-game-overview" data-state="ok" aria-label={`${game.title} overview`} style={PAD}>
      <dl style={{ margin: 0, display: 'grid', gap: 'var(--lab-s3)' }}>
        <Fact label="Engine" testId="registered-game-engine">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 'var(--lab-s2)', flexWrap: 'wrap' }}>
            <StatusTag level={engine.level} word={engine.word} />{engine.detail}
          </span>
        </Fact>
        <Fact label="Framework" testId="registered-game-framework">{game.framework ?? 'none declared'}</Fact>
        {summary.root && <Fact label="Folder" testId="registered-game-root">{summary.root}</Fact>}
        <Fact label="Pipelines" testId="registered-game-pipelines">None yet: a registered game has no pipelines in PoF.</Fact>
        <Fact label="Rooms" testId="registered-game-rooms">None declared: the Cockpit shows this Overview only.</Fact>
      </dl>
    </section>
  );
}
