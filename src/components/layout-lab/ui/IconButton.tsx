import type { ReactNode } from 'react';
import { Tooltip } from '@/components/ui/Tooltip';

interface IconButtonProps { children: ReactNode; onClick?: () => void; ariaLabel: string; active?: boolean; disabled?: boolean; }

/** A square, icon-only button. Its name shows in the shared Tooltip on hover and on keyboard focus. */
export function IconButton({ children, onClick, ariaLabel, active, disabled }: IconButtonProps) {
  return (
    <Tooltip content={ariaLabel} placement="bottom"><button
      type="button" onClick={onClick} aria-label={ariaLabel} aria-pressed={active} disabled={disabled}
      className="focus-ring"
      style={{
        width: 28, height: 28, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        border: '1px solid var(--lab-line)', borderRadius: 'var(--lab-r-sm)',
        cursor: disabled ? 'not-allowed' : 'pointer', ...(disabled ? { opacity: 0.55 } : {}),
        background: active ? 'var(--lab-accent)' : 'transparent',
        color: active ? 'var(--lab-on-accent)' : 'var(--lab-ink)',
        transition: 'background-color var(--lab-dur-fast) var(--lab-ease)',
      }}
    >
      {children}
    </button></Tooltip>
  );
}
