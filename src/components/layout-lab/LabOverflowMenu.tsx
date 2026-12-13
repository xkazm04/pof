'use client';

/**
 * The header's ONE overflow ("More"): everything that is not where-am-I or what-is-running — the full-page
 * jumps to other surfaces, "+ One-shot" and "Legacy shell" — so the header keeps the game, the three views,
 * search and status (spark game-cockpit, 2026-12-13).
 *
 * A header popover (`useHeaderPopover`, the ActivityChip / bridge pattern): the trigger carries
 * `aria-expanded` + `aria-controls`; Escape closes and returns focus to the trigger; an outside click closes;
 * opening moves focus to the first item. Choosing an item closes the panel (the item's own action runs first,
 * so a panel it opens can take focus).
 */
import { useId, type ReactNode } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { useHeaderPopover } from './hooks/useHeaderPopover';
import { Button } from './ui/Button';

export function LabOverflowMenu({ children }: { children: ReactNode }) {
  const panelId = useId();
  const { open, close, toggle, panelRef, wrapperProps } = useHeaderPopover();
  return (
    <span {...wrapperProps} style={{ position: 'relative', display: 'inline-flex' }}>
      <Button onClick={toggle} aria-haspopup="dialog" aria-expanded={open} aria-controls={open ? panelId : undefined}
        data-testid="lab-overflow" ariaLabel="More: one-shot, legacy shell and other pages">
        <MoreHorizontal size={16} aria-hidden style={{ display: 'block' }} /> More
      </Button>
      {open && (
        <div id={panelId} ref={panelRef} role="dialog" aria-label="More" tabIndex={-1} data-testid="lab-overflow-panel"
          onClick={(e) => { if ((e.target as HTMLElement).closest('button')) close(); }}
          style={{
            position: 'absolute', right: 0, top: 'calc(100% + var(--lab-s1))', zIndex: 40, minWidth: 220,
            display: 'grid', gap: 'var(--lab-s1)', padding: 'var(--lab-s2)', background: 'var(--lab-panel)',
            border: '1px solid var(--lab-line)', borderRadius: 'var(--lab-r-md)', boxShadow: 'var(--lab-elev-2)',
          }}>
          {children}
        </div>
      )}
    </span>
  );
}
