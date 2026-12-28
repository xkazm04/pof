'use client';

/** The work rooms' button and text box, in the Floor Plan's tokens (`Workroom.module.css`). */
import { useId, type ReactNode } from 'react';
import s from './Workroom.module.css';

/** `active` makes it an on/off toggle (both states are announced); without it, a plain button. `quiet` is a secondary action. */
export function RoomButton({ children, onClick, disabled, testId, active, quiet, end, autoFocus, ariaLabel }: {
  children: ReactNode; onClick?: () => void; disabled?: boolean; testId?: string; active?: boolean; quiet?: boolean;
  /** The full name, where several buttons say the same word; it must contain what the button shows. */
  ariaLabel?: string;
  /** Takes the focus when it appears: only for a button the owner's own press led to. */
  autoFocus?: boolean;
  /** Pushed to the end of its row. */
  end?: boolean;
}) {
  return (
    <button type="button" className={`focus-ring ${s.btn}`} data-quiet={quiet || active !== undefined || undefined} data-end={end || undefined}
      onClick={onClick} disabled={disabled} autoFocus={autoFocus} aria-pressed={active} aria-label={ariaLabel} data-testid={testId}>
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
