'use client';

/**
 * Keeps a fault in one part of the Floor Plan (a layer, the header, a record's page, a dialog's content) in that part:
 * the rest goes on working and a card says what stopped. Another place, another record or a newer read is drawn from
 * the start.
 */
import { Component, type ReactNode } from 'react';
import { logger } from '@/lib/logger';
import { navigate } from '../shell/route';
import { BrokenCard, NOTHING_CHANGED, actionClass, technicalText } from './BrokenCard';

interface Props {
  /** What is drawn: the fault is forgotten when it changes. */
  of: unknown;
  /** What stopped, as the card's heading says it. */
  what: string;
  /** The record or game it was drawing, when it has a name to say. */
  name?: string;
  backTitle?: string;
  onBack?: () => void;
  /** Reads it again before it is drawn again. */
  onRetry?: () => void;
  /** A dialog's way back is enough: drawing its content again is not offered. */
  noRetry?: boolean;
  bar?: boolean;
  children: ReactNode;
}

interface State { of: unknown; error: unknown; failed: boolean }

export class SurfaceBoundary extends Component<Props, State> {
  state: State = { of: this.props.of, error: null, failed: false };

  static getDerivedStateFromError(error: unknown) { return { error, failed: true }; }
  static getDerivedStateFromProps(props: Props, state: State) { return props.of === state.of ? null : { of: props.of, error: null, failed: false }; }

  componentDidCatch(error: unknown) { logger.error(`[floor] ${this.props.what} stopped while drawing:`, error); }

  private retry = () => { this.props.onRetry?.(); this.setState({ error: null, failed: false }); };

  /** Leaves the address behind: a fault that comes from it does not come back. */
  private toPlan = () => { navigate({ layer: 'plan' }, 'replace'); };

  render() {
    const { what, name, backTitle, onBack, noRetry, bar, children } = this.props;
    if (!this.state.failed) return children;
    const away = new URLSearchParams(window.location.search).has('at');
    return (
      <BrokenCard bar={bar} title={`${what} could not be shown`} technical={technicalText(this.state.error, name ? `${what} (${name})` : what)}
        actions={(
          <>
            {noRetry ? null : <button type="button" className={actionClass} onClick={this.retry}>Try again</button>}
            {onBack ? <button type="button" className={actionClass} onClick={onBack}>Back to {backTitle}</button> : null}
            {away ? <button type="button" className={actionClass} onClick={this.toPlan}>Open the Floor Plan</button> : null}
          </>
        )}>
        <p>{name ? `Something went wrong while drawing \u201C${name}\u201D.` : 'Something went wrong while drawing it.'} {NOTHING_CHANGED}</p>
      </BrokenCard>
    );
  }
}
