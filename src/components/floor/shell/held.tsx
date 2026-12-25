'use client';

/**
 * A layer, the header or the footer behind its own boundary, so only the broken part goes. Another place or another game
 * clears the fault; "Try again" reads the game anew. A dialog that throws is closed instead, and the page says so.
 */
import { Component, memo, type ComponentType, type FunctionComponent, type ReactNode } from 'react';
import { logger } from '@/lib/logger';
import { encodeAt } from '@/lib/floor/url';
import { invalidateFloor } from '../data/floorSource';
import { SurfaceBoundary } from '../shared/SurfaceBoundary';
import { useCurrentGame } from './currentGame';
import { useFloorAt } from './route';
import { sayOnPage } from './Toast';

function guard<P extends object>(what: string, Part: FunctionComponent<P>, bar: boolean) {
  return function Held(props: P) {
    const at = useFloorAt();
    const game = useCurrentGame();
    return (
      <SurfaceBoundary of={`${game ?? ''}|${encodeAt(at) ?? ''}`} what={what} bar={bar} onRetry={() => { if (game) invalidateFloor(game); }}>
        <Part {...props} />
      </SurfaceBoundary>
    );
  };
}

/** A layer. Memoised inside and out: moving between places does not redraw a layer whose props did not change. */
export const held = <P extends object>(what: string, Part: FunctionComponent<P>) => memo(guard<P>(what, memo(Part), false));

/** The header or the footer: its card is one line, in its own row. */
export const heldBar = <P extends object>(what: string, Part: FunctionComponent<P>) => guard(what, Part, true);

export const DIALOG_CLOSED = 'That window could not be shown, so it was closed. Nothing you recorded was changed.';

export class ClosingBoundary extends Component<{ onClose: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() { return { failed: true }; }

  componentDidCatch(error: unknown) {
    logger.error('[floor] a dialog stopped while drawing:', error);
    this.props.onClose();
    sayOnPage(DIALOG_CLOSED);
  }

  render() { return this.state.failed ? null : this.props.children; }
}

/** A dialog that takes `onClose`, behind {@link ClosingBoundary}. */
export function closing<P extends { onClose: () => void }>(Dialog: ComponentType<P>): ComponentType<P> {
  return function Closing(props: P) {
    return <ClosingBoundary onClose={props.onClose}><Dialog {...props} /></ClosingBoundary>;
  };
}
