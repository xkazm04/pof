'use client';

/**
 * A game's work rooms (Night, Art, Decisions...) as one quiet menu in the Floor Plan's header, where the cockpit's tab
 * bar would be a second header. The trigger carries what waits in all of them; each room carries its own count.
 */
import { useMenuPopover } from '@/components/layout-lab/hooks/useMenuPopover';
import { Button } from '@/components/layout-lab/ui/Button';
import { Tooltip } from '@/components/ui/Tooltip';
import type { TabItem } from '@/components/ui/TabBar';
import type { CockpitTab } from './cockpitTabs';

export function RoomsMenu({ tabs, onOpen }: { tabs: readonly TabItem<CockpitTab>[]; onOpen: (id: CockpitTab) => void }) {
  const { open, close, toggle, panelRef, wrapperProps } = useMenuPopover();
  const waiting = tabs.reduce((n, x) => n + (x.badge?.count ?? 0), 0);
  return (
    <span {...wrapperProps} style={{ position: 'relative', display: 'inline-flex' }}>
      <Tooltip content={open ? null : "The game's work rooms: calls, art, decisions, voice, combat"} placement="bottom" multiline>
      <Button onClick={toggle} aria-haspopup="dialog" aria-expanded={open} data-testid="cockpit-rooms" ariaLabel={`Work rooms of this game${waiting ? `, ${waiting} waiting` : ''}`}
        style={{ fontWeight: 600, background: 'transparent' }}>
        Work rooms{waiting > 0 && <span style={{ color: 'var(--lab-muted)' }}>{waiting}</span>}
      </Button>
      </Tooltip>
      {open && (
        <div ref={panelRef} role="dialog" aria-label="Work rooms" tabIndex={-1} data-testid="cockpit-rooms-panel"
          style={{ position: 'absolute', left: 0, top: 'calc(100% + 8px)', zIndex: 40, minWidth: 220, display: 'grid', gap: 2, padding: 'var(--lab-s2)', background: 'var(--lab-panel)', border: '1px solid var(--lab-line)' }}>
          {tabs.map((x) => (
            <Button key={x.id} onClick={() => { close(); onOpen(x.id); }} data-testid={`cockpit-room-${x.id}`} style={{ border: 0, justifyContent: 'space-between' }}>
              {x.label}{x.badge && <span style={{ color: 'var(--lab-muted)' }}>{x.badge.label}</span>}
            </Button>
          ))}
        </div>
      )}
    </span>
  );
}
