'use client';

/**
 * Keeps a fault in one record's page (or one room) on that page: the Desk's bar, the pager and the rest of the plan go on working,
 * and the card says what stopped. A newer read of the record, or another record, is drawn from the start.
 */
import { Component, type ReactNode } from 'react';
import { logger } from '@/lib/logger';
import s from './MissingRecord.module.css';
import d from './L2Page.module.css';

interface Props { /** What is drawn: the fault is forgotten when it changes. */ of: unknown; name: string; /** What stopped, as the card's heading says it. */ what?: string; backTitle: string; onBack: () => void; /** Reads it again; a dialog has only its way back. */ onRetry?: () => void; children: ReactNode }

export class SurfaceBoundary extends Component<Props, { of: unknown; error: Error | null }> {
  state: { of: unknown; error: Error | null } = { of: this.props.of, error: null };

  static getDerivedStateFromError(error: Error) { return { error }; }
  static getDerivedStateFromProps(props: Props, state: { of: unknown }) { return props.of === state.of ? null : { of: props.of, error: null }; }

  componentDidCatch(error: Error) { logger.error(`[floor] the page of ${this.props.name} stopped while drawing:`, error); }

  render() {
    const { error } = this.state;
    const { name, what, backTitle, onBack, onRetry, children } = this.props;
    if (!error) return children;
    return (
      <div className={s.missing} role="alert" data-role="l2-broken">
        <div className={s.card}>
          <h2>{what ?? (onRetry ? 'This record' : 'This window')} could not be drawn</h2>
          <p>{`The data of \u201C${name}\u201D arrived, but its page stopped while drawing it. Nothing was changed.`}</p>
          <p className={s.why}>{error.message}</p>
          <div className={d.btnLine}>
            {onRetry ? <button type="button" className={d.action} onClick={onRetry}>Try again</button> : null}
            <button type="button" className={d.action} onClick={onBack}>Back to {backTitle}</button>
          </div>
        </div>
      </div>
    );
  }
}
