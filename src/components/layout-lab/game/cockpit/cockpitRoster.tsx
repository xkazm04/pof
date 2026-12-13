'use client';

/**
 * The judging layout the owner chose (2026-11-06): a roster on the left — one line per item — and the selected
 * item's detail on the right. Shared by the Night room (lanes) and the Art room (rounds). The roster is a list
 * of buttons; the selected one carries `aria-current`.
 */
import type { ReactNode } from 'react';

export interface RosterItem {
  id: string;
  title: string;
  /** One quiet line under the title (a verdict, a round's title). */
  line?: string;
  /** A short figure at the right ("2/3 answered", "4/12"). */
  meta?: string;
}

export function CockpitRoster({ label, items, selected, onSelect, children, testId }: {
  label: string; items: readonly RosterItem[]; selected: string | null; onSelect: (id: string) => void; children: ReactNode; testId: string;
}) {
  return (
    <div data-testid={testId} style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--lab-s5)', alignItems: 'start', minWidth: 0 }}>
      <nav aria-label={label} style={{ flex: '0 1 280px', minWidth: 220 }}>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 2, borderLeft: '1px solid var(--lab-line)' }}>
          {items.map((it) => {
            const on = it.id === selected;
            return (
              <li key={it.id}>
                <button type="button" className="focus-ring" aria-current={on ? 'true' : undefined} data-testid={`${testId}-item`} data-id={it.id}
                  onClick={() => onSelect(it.id)}
                  style={{
                    width: '100%', textAlign: 'left', display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', columnGap: 'var(--lab-s2)',
                    padding: 'var(--lab-s2) var(--lab-s3)', marginLeft: -1, cursor: 'pointer', background: on ? 'var(--lab-accent-bg)' : 'transparent',
                    border: 'none', borderLeft: `2px solid ${on ? 'var(--lab-accent)' : 'transparent'}`, color: 'var(--lab-ink-deep)',
                  }}>
                  <span style={{ fontSize: 'var(--lab-fs-sm)', fontWeight: on ? 600 : 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.title}</span>
                  {it.meta && <span style={{ fontFamily: 'var(--lab-font-mono)', fontSize: 'var(--lab-fs-xs)', color: 'var(--lab-muted)' }}>{it.meta}</span>}
                  {it.line && (
                    <span style={{ gridColumn: '1 / -1', fontSize: 'var(--lab-fs-xs)', color: 'var(--lab-muted)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.line}</span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
      <div style={{ flex: '1 1 480px', minWidth: 0, display: 'grid', gap: 'var(--lab-s4)', alignContent: 'start' }}>{children}</div>
    </div>
  );
}
