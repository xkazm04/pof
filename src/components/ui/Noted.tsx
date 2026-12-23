'use client';

import { cloneElement } from 'react';
import type { ComponentProps, ReactElement, ReactNode } from 'react';
import { Tooltip } from './Tooltip';

interface NotedProps {
  /** What the text does not say by itself. Nothing: the text is left as it is. */
  note?: string | null;
  /** One element that shows text and takes no focus (a chip, a figure). A control uses `Tooltip` alone. */
  children: ComponentProps<typeof Tooltip>['children'] & ReactElement<{ className?: string; children?: ReactNode }>;
}

/**
 * A note on text nobody can focus. The note is part of the text for a screen reader, and the shared Tooltip
 * shows it on hover and on a tap, so no label becomes a tab stop only to explain itself.
 */
export function Noted({ note, children }: NotedProps) {
  if (!note) return children;
  return (
    <Tooltip content={note} multiline>
      {/* `relative` keeps the hidden words inside a scrolling column; it sits in a CSS layer, so the element's own position wins. */}
      {cloneElement(children, { className: `${children.props.className ?? ''} relative`.trim() }, children.props.children, <span key="note" className="sr-only">{` (${note})`}</span>)}
    </Tooltip>
  );
}
