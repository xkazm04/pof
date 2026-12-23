'use client';

import { cloneElement, isValidElement, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, FocusEvent, PointerEvent, ReactElement, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Z_INDEX } from '@/lib/constants';
import { tooltipPosition } from './tooltipPosition';

interface TooltipProps {
  /**
   * The trigger element. Must be a single React element that passes `aria-describedby`,
   * `onFocus`, `onBlur`, `onPointerEnter`, `onPointerLeave` and `onPointerUp` on to its DOM
   * node (e.g. a button or input). It gets no wrapper, so a swap never moves the layout.
   */
  children: ReactElement<TriggerProps>;
  /** Tooltip body. A plain string stays single-line; pass `multiline` for richer nodes. Nothing to say, no bubble. */
  content: ReactNode;
  /**
   * Allow the bubble to wrap onto multiple lines (capped width, left-aligned).
   * Use for definitions/examples; the default keeps a short label on one line and wraps
   * only what is wider than the window.
   */
  multiline?: boolean;
  /** Which side of the trigger the bubble opens on, if it has room there. Defaults to `top`. */
  placement?: 'top' | 'bottom';
}

interface TriggerProps {
  disabled?: boolean;
  style?: CSSProperties;
  'aria-describedby'?: string;
  onFocus?: (e: FocusEvent) => void;
  onBlur?: (e: FocusEvent) => void;
  onPointerEnter?: (e: PointerEvent) => void;
  onPointerLeave?: (e: PointerEvent) => void;
  onPointerUp?: (e: PointerEvent) => void;
}

/**
 * Where the bubble is attached. An open `<dialog>` covers everything outside it, and the Floor Plan's
 * colours are set on its own root, so the bubble goes inside the nearest of those; else the body.
 */
const HOST_SELECTOR = 'dialog[open], [data-floor-theme]';

/**
 * Accessible tooltip primitive.
 *
 * - Links the trigger to the bubble via `aria-describedby` while it is open, beside any
 *   description the trigger already had. The bubble carries `role="tooltip"`.
 * - Opens on hover, on keyboard focus and on a tap (a second tap, or a tap elsewhere, closes it).
 *   Focus the browser does not mark (a mouse click, a dialog that focuses its first button) stays quiet.
 * - Escape dismisses it, whatever has the focus.
 * - Opens on hover over a disabled control too: that is where "why is this off" is asked.
 * - Portalled and `position: fixed`: a scrolling column cannot clip it, and it follows its
 *   trigger on scroll and resize. It takes no clicks, so it never blocks what is under it.
 */
export function Tooltip({ children, content, multiline = false, placement = 'top' }: TooltipProps) {
  /** The trigger's DOM node while the bubble is open. It comes from the event, so the trigger needs no ref. */
  const [anchor, setAnchor] = useState<Element | null>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const tooltipId = useId();

  // After every render while open: new content can change the bubble's size.
  useLayoutEffect(() => {
    if (anchor) place(bubble.current, anchor, placement);
  });

  useEffect(() => {
    if (!anchor) return;
    const follow = () => place(bubble.current, anchor, placement);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setAnchor(null);
    };
    const onDown = (e: Event) => {
      if (!anchor.contains(e.target as Node)) setAnchor(null);
    };
    // Capture: scroll does not bubble, and a trigger may stop its own keys and presses.
    window.addEventListener('scroll', follow, true);
    window.addEventListener('resize', follow);
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onDown, true);
    return () => {
      window.removeEventListener('scroll', follow, true);
      window.removeEventListener('resize', follow);
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onDown, true);
    };
  }, [anchor, placement]);

  if (!isValidElement(children)) {
    // Fail-soft: render children as-is if not a single element.
    return <>{children}</>;
  }

  const own = children.props;
  const open = anchor && content !== undefined && content !== null && content !== '' ? anchor : null;

  const triggerProps: TriggerProps = {
    'aria-describedby': [own['aria-describedby'], open && tooltipId].filter(Boolean).join(' ') || undefined,
    onFocus: (e) => {
      if (e.target.matches(':focus-visible')) setAnchor(e.currentTarget);
      own.onFocus?.(e);
    },
    onBlur: (e) => {
      setAnchor(null);
      own.onBlur?.(e);
    },
    // A finger "enters" when it lands and "leaves" when it lifts, so touch is read from the tap alone.
    onPointerEnter: (e) => {
      if (e.pointerType !== 'touch') setAnchor(e.currentTarget);
      own.onPointerEnter?.(e);
    },
    onPointerLeave: (e) => {
      if (e.pointerType !== 'touch') setAnchor(null);
      own.onPointerLeave?.(e);
    },
    // A finger that scrolls ends in pointercancel, never here.
    onPointerUp: (e) => {
      if (e.pointerType === 'touch') setAnchor(anchor ? null : e.currentTarget);
      own.onPointerUp?.(e);
    },
    // globals.css takes the pointer away from a disabled control; a disabled one still ignores the click.
    ...(own.disabled ? { style: { ...own.style, pointerEvents: 'auto' } } : {}),
  };

  return (
    <>
      {cloneElement(children, triggerProps)}
      {open && createPortal(
        <div
          ref={bubble}
          id={tooltipId}
          role="tooltip"
          // No transition: with reduced motion every element gets a 0.01 ms one, which drew the first frame in the corner.
          style={{ zIndex: Z_INDEX.tooltip, transition: 'none' }}
          className={[
            'fixed left-0 top-0 w-max pointer-events-none whitespace-normal text-left',
            'bg-surface-hover border border-border-bright rounded text-sm text-text',
            multiline ? 'px-2.5 py-1.5 max-w-[16rem] leading-snug' : 'px-2 py-1 max-w-[calc(100vw-1rem)]',
          ].join(' ')}
        >
          {content}
        </div>,
        open.closest(HOST_SELECTOR) ?? document.body,
      )}
    </>
  );
}

function place(bubble: HTMLElement | null, anchor: Element, placement: 'top' | 'bottom') {
  if (!bubble) return;
  const { clientWidth: width, clientHeight: height } = document.documentElement;
  const at = tooltipPosition(anchor.getBoundingClientRect(), bubble.getBoundingClientRect(), { width, height }, placement);
  bubble.style.left = `${at.left}px`;
  bubble.style.top = `${at.top}px`;
}
