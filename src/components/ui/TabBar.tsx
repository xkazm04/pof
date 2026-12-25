'use client';

import { forwardRef, useCallback, useRef, type KeyboardEvent } from 'react';
import { motion, useReducedMotion } from 'framer-motion';

/**
 * Underline-style tab bar — one reusable primitive for the bottom-border tab
 * pattern (active text + a framer-motion sliding underline) that previously
 * lived as three near-identical hand-rolled copies in the Game Director module
 * (`TabButton`, `SubTab`, and the inline regression sub-tabs). Distinct from the
 * filled-pill `SubTabNavigation` in `core-engine/unique-tabs/_shared`.
 *
 * Renders an accessible `role="tablist"` with roving tabindex and arrow / Home /
 * End keyboard navigation, so styling, motion, and focus handling stay
 * consistent across every bar that adopts it.
 */

export interface TabItem<T extends string = string> {
  id: T;
  label: string;
}

export interface TabBarProps<T extends string = string> {
  tabs: ReadonlyArray<TabItem<T>>;
  activeId: T;
  onChange: (id: T) => void;
  /**
   * Unique framer-motion `layoutId` for the sliding underline. Must differ
   * between independent TabBars rendered on the same screen, otherwise the
   * underline animates across them.
   */
  layoutId: string;
  /** Underline + active-tab accent color. */
  accent: string;
  /** Accessible name for the tablist. Defaults to "Tab navigation". */
  ariaLabel?: string;
}

export function TabBar<T extends string = string>({
  tabs,
  activeId,
  onChange,
  layoutId,
  accent,
  ariaLabel = 'Tab navigation',
}: TabBarProps<T>) {
  const buttonsRef = useRef<(HTMLButtonElement | null)[]>([]);
  const hasActive = tabs.some((t) => t.id === activeId);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent, index: number) => {
      let next: number | null = null;
      if (e.key === 'ArrowRight') next = (index + 1) % tabs.length;
      else if (e.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
      else if (e.key === 'Home') next = 0;
      else if (e.key === 'End') next = tabs.length - 1;
      if (next !== null) {
        e.preventDefault();
        buttonsRef.current[next]?.focus();
        onChange(tabs[next].id);
      }
    },
    [tabs, onChange],
  );

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="flex items-center gap-1 border-b border-border"
    >
      {tabs.map((tab, i) => (
        <Tab
          key={tab.id}
          ref={(el) => {
            buttonsRef.current[i] = el;
          }}
          tab={tab}
          active={activeId === tab.id}
          accent={accent}
          layoutId={layoutId}
          // Roving tabindex: only the active tab (or the first when none is
          // active) participates in the tab order.
          tabIndex={activeId === tab.id || (!hasActive && i === 0) ? 0 : -1}
          onSelect={() => onChange(tab.id)}
          onKeyDown={(e) => handleKeyDown(e, i)}
        />
      ))}
    </div>
  );
}

interface TabProps {
  tab: TabItem;
  active: boolean;
  accent: string;
  layoutId: string;
  tabIndex: number;
  onSelect: () => void;
  onKeyDown: (e: KeyboardEvent) => void;
}

const Tab = forwardRef<HTMLButtonElement, TabProps>(function Tab(
  { tab, active, accent, layoutId, tabIndex, onSelect, onKeyDown },
  ref,
) {
  const prefersReduced = useReducedMotion();

  return (
    <button
      ref={ref}
      role="tab"
      aria-selected={active}
      tabIndex={tabIndex}
      onClick={onSelect}
      onKeyDown={onKeyDown}
      className={`focus-ring rounded-sm inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium transition-colors relative ${
        active ? 'text-text' : 'text-text-muted hover:text-text'
      }`}
    >
      {tab.label}
      {active && (
        <motion.span
          layoutId={layoutId}
          className="absolute bottom-0 left-0 right-0 h-0.5 rounded-t"
          style={{ backgroundColor: accent }}
          transition={prefersReduced ? { duration: 0 } : { type: 'spring', stiffness: 500, damping: 35 }}
        />
      )}
    </button>
  );
});
