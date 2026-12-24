'use client';

/**
 * A Hall dialog opened by a part of a matter (a tile, the compare), not by the Hall's controller. It is drawn outside
 * the Hall's own root, so the Hall treats it as a window over itself: its keys stand back, and Escape reaches the
 * dialog, also when another dialog is open under it. The theme's tokens and the Hall's roles travel with it.
 */
import { createPortal } from 'react-dom';
import { HallDialog, type HallDialogProps } from './HallDialog';
import hall from './HallApp.module.css';

export function OverlayDialog(props: HallDialogProps) {
  const host = document.querySelector('[data-testid="floor-app"]') ?? document.body;
  return createPortal(<div className={hall.root} style={{ display: 'contents' }}><HallDialog {...props} /></div>, host);
}
