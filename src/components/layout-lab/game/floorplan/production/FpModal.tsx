'use client';

/**
 * The Floor Plan's third layer: a dialog for the detail a hall has no room for (a character's checklists, every item of
 * an inventory group, a run's note, all of a room's decisions). The shared accessible `Modal`, portalled to the body
 * inside `.fp-pop` so it carries the plan's tokens and is never clipped by the plan's containment. The portal target is
 * the themed lab root (`[data-theme]`) around the plan, so the theme and any project-bent tokens reach the dialog.
 */
import { useSyncExternalStore, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Modal } from '@/components/ui/Modal';

const subscribe = () => () => {};

function target(): HTMLElement {
  return document.querySelector<HTMLElement>('.fp')?.closest<HTMLElement>('[data-theme]') ?? document.body;
}

export function FpModal({ open, onClose, title, wide, children }: {
  open: boolean; onClose: () => void; title: string; wide?: boolean; children: ReactNode;
}) {
  const client = useSyncExternalStore(subscribe, () => true, () => false);
  if (!client) return null;
  return createPortal(
    <div className="fp-pop">
      <Modal open={open} onClose={onClose} title={title} className={wide ? 'max-w-4xl fp-modal' : 'max-w-2xl fp-modal'}>
        {children}
      </Modal>
    </div>,
    target(),
  );
}
