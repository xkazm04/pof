'use client';

/** The work rooms' button and text box, in the Floor Plan's tokens (`Workroom.module.css`). */
import { useEffect, useId, useRef, type ReactNode } from 'react';
import s from './Workroom.module.css';

/** The owner is writing: nothing that appears by itself may take the keyboard. */
export const typingNow = (): boolean => document.activeElement?.matches('input, textarea, select, [contenteditable="true"]') === true;

/** `active` makes it an on/off toggle (both states are announced); without it, a plain button. `quiet` is a secondary action. */
export function RoomButton({ children, onClick, disabled, testId, active, quiet, end, autoFocus, ariaLabel }: {
  children: ReactNode; onClick?: () => void; disabled?: boolean; testId?: string; active?: boolean; quiet?: boolean;
  /** The full name, where several buttons say the same word; it must contain what the button shows. */
  ariaLabel?: string;
  /** Takes the focus when it appears, unless the owner is writing: only for a button the owner's own press led to. */
  autoFocus?: boolean;
  /** Pushed to the end of its row. */
  end?: boolean;
}) {
  const button = useRef<HTMLButtonElement>(null);
  useEffect(() => { if (autoFocus && !typingNow()) button.current?.focus(); }, [autoFocus]);
  return (
    <button ref={button} type="button" className={`focus-ring ${s.btn}`} data-quiet={quiet || active !== undefined || undefined} data-end={end || undefined}
      onClick={onClick} disabled={disabled} aria-pressed={active} aria-label={ariaLabel} data-testid={testId}>
      {children}
    </button>
  );
}

export function RoomTextarea({ label, value, onChange, rows, placeholder, testId, maxLength }: {
  label: string; value: string; onChange: (v: string) => void; rows: number; placeholder?: string; testId?: string; maxLength?: number;
}) {
  const id = useId();
  return (
    <>
      <label htmlFor={id} className={s.fieldLabel}>{label}</label>
      <textarea id={id} className={`focus-ring-inset ${s.field}`} value={value} onChange={(e) => onChange(e.target.value)} rows={rows}
        placeholder={placeholder} maxLength={maxLength} data-testid={testId} />
    </>
  );
}
