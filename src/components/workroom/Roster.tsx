'use client';

/**
 * The judging layout the owner chose (2026-11-06): a roster on the left, one line per item, and the selected
 * item's detail on the right. The roster is a list of buttons; the selected one carries `aria-current`.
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

export function Roster({ label, items, selected, onSelect, children, testId }: {
  label: string; items: readonly RosterItem[]; selected: string | null; onSelect: (id: string) => void; children: ReactNode; testId: string;
}) {
  return (
    <div data-testid={testId} style={{ display: 'flex', flexWrap: 'wrap', gap: 15, alignItems: 'start', minWidth: 0 }}>
      <nav aria-label={label} style={{ flex: '0 1 280px', minWidth: 220 }}>
        <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 2, borderLeft: '1px solid var(--line)' }}>
          {items.map((it) => {
            const on = it.id === selected;
            return (
              <li key={it.id}>
                <button type="button" className="focus-ring" aria-current={on ? 'true' : undefined} data-testid={`${testId}-item`} data-id={it.id}
                  onClick={() => onSelect(it.id)}
                  style={{
                    width: '100%', textAlign: 'left', display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', columnGap: 6,
                    padding: '6px 9px', marginLeft: -1, cursor: 'pointer', background: on ? 'var(--tint)' : 'transparent',
                    border: 'none', borderLeft: `2px solid ${on ? 'var(--accent)' : 'transparent'}`, color: 'var(--ink)',
                  }}>
                  <span style={{ fontSize: 15, fontWeight: on ? 600 : 400, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.title}</span>
                  {it.meta && <span style={{ fontFamily: 'var(--font-label)', fontSize: 14, color: 'var(--ink-3)' }}>{it.meta}</span>}
                  {it.line && (
                    <span style={{ gridColumn: '1 / -1', fontSize: 14, color: 'var(--ink-3)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{it.line}</span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      </nav>
      <div style={{ flex: '1 1 480px', minWidth: 0, display: 'grid', gap: 12, alignContent: 'start' }}>{children}</div>
    </div>
  );
}
