'use client';

/**
 * What stands where a part of a page could not be drawn: what broke in plain words, what to press, and the technical
 * text folded away with a button that copies it for an agent. It is given everything it says and reads no store and no
 * game data, so it can stand for a whole page that failed (`app/error.tsx`).
 */
import type { ReactNode } from 'react';
import '../tokens/tokens.generated.css';
import '../tokens/fonts.css';
import { CopyButton } from './CopyButton';
import s from './BrokenCard.module.css';

export const NOTHING_CHANGED = 'Nothing you recorded was changed.';

export const actionClass = s.action;

/** The text an agent needs to find the fault: the error, where it was thrown and the page it was on. */
export function technicalText(error: unknown, where: string): string {
  const e = error instanceof Error ? error : new Error(String(error));
  const digest = (e as Error & { digest?: string }).digest;
  const address = typeof window === 'undefined' ? '' : window.location.href;
  return [
    `Poof could not draw ${where}.`,
    address && `Page: ${address}`,
    `${e.name}: ${e.message}`,
    digest && `digest: ${digest}`,
    e.stack?.split('\n').slice(1, 9).map((l) => l.trim()).join('\n'),
  ].filter(Boolean).join('\n');
}

export interface BrokenCardProps {
  title: string;
  children?: ReactNode;
  /** The buttons and links, styled with `actionClass`. */
  actions: ReactNode;
  technical?: string;
  /** `bar` = one line in the place of the header or the footer. */
  bar?: boolean;
}

export function BrokenCard({ title, children, actions, technical, bar }: BrokenCardProps) {
  return (
    <div className={bar ? s.bar : s.box} role="alert" data-role="broken">
      <div className={bar ? s.line : s.card}>
        <h2>{title}</h2>
        {children}
        <div className={s.actions}>{actions}</div>
        {technical && (
          <details>
            <summary>Technical details</summary>
            <div className={s.technical}>
              <CopyButton text={technical} label="Copy for an agent" />
              <pre>{technical}</pre>
            </div>
          </details>
        )}
      </div>
    </div>
  );
}
