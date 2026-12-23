'use client';

/**
 * One board card: chrome (title — the host's view label when the model's title was refused —, caption, pin,
 * remove) around the view's own body. A highlighted card gets an accent edge and a word, never a new place.
 * The body sits in a crash boundary: a view that throws while rendering takes down its own card, not the board.
 */
import { Component, type ReactNode } from 'react';
import { Pin, PinOff, X } from 'lucide-react';
import { MicroLabel } from '@/components/ui/MicroLabel';
import { Tooltip } from '@/components/ui/Tooltip';
import { logger } from '@/lib/logger';
import type { LabTheme } from '@/components/layout-lab/theme';
import { STUDIO_VIEW_LABEL, type StudioCard } from '@/lib/studio/studioTypes';

/** Crash containment for ONE card (the PanelCrashBoundary idea, worded for the board). */
export class StudioCardBoundary extends Component<{ t: LabTheme; label: string; children: ReactNode }, { error: Error | null }> {
  state: { error: Error | null } = { error: null };
  static getDerivedStateFromError(error: Error) { return { error }; }
  componentDidCatch(error: Error) { logger.error(`[StudioCardBoundary] ${this.props.label} card crashed:`, error); }
  render() {
    const { t, label, children } = this.props;
    const { error } = this.state;
    if (!error) return children;
    return (
      <div data-testid="studio-card-crash" role="alert" style={{ display: 'grid', gap: 'var(--lab-s1)', fontSize: 'var(--lab-fs-xs)' }}>
        <span style={{ color: t.bad, fontWeight: 700 }}>✕ This {label} card could not draw</span>
        <span style={{ color: t.text }}>{error.name}: {error.message}. The rest of the board is unaffected; remove the card or ask the assistant to show it again.</span>
        <button type="button" className="focus-ring" onClick={() => this.setState({ error: null })}
          style={{ justifySelf: 'start', background: 'none', border: 'none', padding: 0, color: t.muted, textDecoration: 'underline', cursor: 'pointer', fontSize: 'var(--lab-fs-xs)' }}>
          Try again
        </button>
      </div>
    );
  }
}

const chromeBtn = (t: LabTheme, disabled: boolean) => ({
  width: 28, height: 28, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', background: 'transparent',
  border: `1px solid ${t.line}`, borderRadius: 'var(--lab-r-sm)', color: t.ink, cursor: disabled ? 'not-allowed' : 'pointer', opacity: disabled ? 0.55 : 1,
});

export function StudioCardFrame({ t, card, wide, controlsOff, onPin, onRemove, children }: {
  t: LabTheme; card: StudioCard; wide: boolean;
  /** Why the owner controls are off (no gate token yet, closed thread); null = on. */
  controlsOff: string | null;
  onPin: () => void; onRemove: () => void; children: ReactNode;
}) {
  const off = controlsOff !== null;
  return (
    <article data-testid="studio-card" data-card={card.id} data-view={card.view} data-span={card.span}
      data-highlighted={card.highlighted ? 'true' : 'false'} data-pinned={card.pinned ? 'true' : 'false'}
      aria-label={card.title}
      style={{
        gridColumn: `span ${wide ? card.span : 12}`, minWidth: 0, display: 'flex', flexDirection: 'column',
        background: t.panel, border: `1px solid ${card.highlighted ? t.ink : t.line}`, borderRadius: 'var(--lab-r-md, 8px)',
        boxShadow: card.highlighted ? `inset 4px 0 0 ${t.ink}` : undefined,
      }}>
      <header style={{ display: 'flex', alignItems: 'flex-start', gap: 'var(--lab-s2)', padding: 'var(--lab-s3) var(--lab-s3) var(--lab-s2) var(--lab-s4)' }}>
        <div style={{ flex: 1, minWidth: 0, display: 'grid', gap: 2 }}>
          <span style={{ display: 'flex', alignItems: 'baseline', gap: 'var(--lab-s2)', flexWrap: 'wrap' }}>
            <h3 style={{ margin: 0, fontSize: 'var(--lab-fs-sm)', color: t.inkDeep, overflowWrap: 'anywhere' }}>{card.title}</h3>
            {card.highlighted && <MicroLabel mono uppercase tone="muted">highlighted</MicroLabel>}
            {card.title !== STUDIO_VIEW_LABEL[card.view] && <MicroLabel tone="muted">{STUDIO_VIEW_LABEL[card.view]}</MicroLabel>}
          </span>
          {card.caption && <p data-testid="studio-card-caption" style={{ margin: 0, fontSize: 'var(--lab-fs-xs)', color: t.muted, overflowWrap: 'anywhere' }}>{card.caption}</p>}
        </div>
        <Tooltip multiline content={controlsOff ?? (card.pinned ? 'Pinned: the assistant cannot remove it. Click to unpin' : 'Pin: keep the assistant from removing it')}>
        <button type="button" className="focus-ring" data-testid="studio-card-pin" aria-pressed={card.pinned} disabled={off}
          aria-label={card.pinned ? `Unpin ${card.title}` : `Pin ${card.title}`}
          onClick={onPin} style={{ ...chromeBtn(t, off), background: card.pinned ? t.accentBg : 'transparent' }}>
          {card.pinned ? <PinOff size={14} aria-hidden /> : <Pin size={14} aria-hidden />}
        </button>
        </Tooltip>
        <Tooltip multiline content={controlsOff ?? 'Remove (undoable)'}>
        <button type="button" className="focus-ring" data-testid="studio-card-remove" disabled={off}
          aria-label={`Remove ${card.title}`} onClick={onRemove} style={chromeBtn(t, off)}>
          <X size={14} aria-hidden />
        </button>
        </Tooltip>
      </header>
      <div style={{ padding: '0 var(--lab-s4) var(--lab-s4)', minWidth: 0, maxHeight: 560, overflow: 'auto' }}>
        <StudioCardBoundary t={t} label={STUDIO_VIEW_LABEL[card.view]}>{children}</StudioCardBoundary>
      </div>
    </article>
  );
}
