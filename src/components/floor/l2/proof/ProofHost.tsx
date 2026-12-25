'use client';

/**
 * The proof control outside a record page (the Hall): the small contract `ProofButton` needs, with its own window. The
 * window is the Desk's dialog and holds the keyboard while it is open, so Escape closes it and leaves the page behind.
 */
import { useState, type ReactNode } from 'react';
import { useFloorKeys } from '../../keys';
import DeskDialog from '../DeskDialog';
import type { ProofDesk } from './ProofButton';

type Shown = { title: string; body: ReactNode; variant?: 'loupe' | 'browse' };

function ProofWindow({ title, body, variant, onClose }: Shown & { onClose: () => void }) {
  useFloorKeys({ scopes: ['map', 'dialog'] }, { 'dialog.close': onClose });
  return <DeskDialog title={title} variant={variant} onClose={onClose}>{body}</DeskDialog>;
}

export function useProofDesk(gameId: string, media: ProofDesk['media']): { ctx: ProofDesk; node: ReactNode } {
  const [shown, setShown] = useState<Shown | null>(null);
  return {
    ctx: { gameId, media, dialog: (title, body, variant) => setShown({ title, body, variant }) },
    node: shown ? <ProofWindow {...shown} onClose={() => setShown(null)} /> : null,
  };
}
