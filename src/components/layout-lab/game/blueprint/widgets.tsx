'use client';
import { useLayoutEffect, useRef, useState, type KeyboardEventHandler, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { IconButton } from '@/components/layout-lab/ui/IconButton';

interface ModalProps {
  title: string;
  close: () => void;
  className?: string;
  extra?: ReactNode;
  children: ReactNode;
  onKeyDown?: KeyboardEventHandler<HTMLDialogElement>;
}

export function Modal({ title, close, className, extra, children, onKeyDown }: ModalProps) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    dialog?.querySelector<HTMLInputElement>('input[role="combobox"]')?.focus();
    return () => dialog?.close();
  }, []);
  return <dialog ref={ref} aria-label={title} className={className} aria-modal="true" onKeyDown={event => { event.stopPropagation(); onKeyDown?.(event); }}
    onCancel={e => { e.preventDefault(); close(); }}>
    <div className="dhead"><div><h2>{title}</h2></div>{extra}
      <IconButton ariaLabel="Close" onClick={close}><X size={18}/></IconButton>
    </div>
    <div className="dcontent">{children}</div>
  </dialog>;
}

interface WindowProps<T> {
  items: readonly T[];
  height: number;
  rowHeight: number;
  columns?: number;
  render: (item: T, index: number) => ReactNode;
  className?: string;
  active?: number;
}

/** Fixed rows with two rows of overscan. Focus can jump past the mounted range in one keystroke. */
export function WindowList<T>({ items, height, rowHeight, columns = 1, render, className, active }: WindowProps<T>) {
  const ref = useRef<HTMLDivElement>(null);
  const [scroll, setScroll] = useState({ active, offset: 0 });
  let { offset } = scroll;
  // A keyboard jump must mount its destination in this render. A scroll event can arrive
  // a frame later, after the parent's focus handler has already tried to reach the row.
  if (scroll.active !== active) {
    if (active !== undefined && active >= 0) {
      const top = Math.floor(active / columns) * rowHeight;
      offset = Math.max(0, Math.min(top, Math.max(offset, top + rowHeight - height)));
    }
    setScroll({ active, offset });
  }
  const rows = Math.ceil(items.length / columns);
  const first = Math.max(0, Math.min(rows - Math.ceil(height / rowHeight), Math.floor(offset / rowHeight)) - 2);
  const start = first * columns;
  const end = start + (Math.ceil(height / rowHeight) + 5) * columns;
  useLayoutEffect(() => {
    const viewport = ref.current;
    if (!viewport || active === undefined || active < 0) return;
    const top = Math.floor(active / columns) * rowHeight;
    const bottom = top + rowHeight;
    if (top < viewport.scrollTop) viewport.scrollTop = top;
    else if (bottom > viewport.scrollTop + height) viewport.scrollTop = bottom - height;
  }, [active, columns, height, rowHeight]);
  return <div ref={ref} className={className} data-window="" style={{ height: Math.min(height, rows * rowHeight), overflow: 'auto' }}
    onScroll={event => setScroll({ active, offset: event.currentTarget.scrollTop })}>
    <div style={{ height: rows * rowHeight, position: 'relative' }}>
      {items.slice(start, end).map((item, i) => <div key={start + i} style={{
        position: 'absolute', top: (first + Math.floor(i / columns)) * rowHeight, height: rowHeight,
        left: (i % columns) * 100 / columns + '%', width: 100 / columns + '%',
      }}>{render(item, start + i)}</div>)}
    </div>
  </div>;
}
