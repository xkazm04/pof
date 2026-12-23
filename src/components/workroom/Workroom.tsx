'use client';

/**
 * The frame of a work room with a page of its own (`/voice`, `/art`): the way back to the place in the Floor Plan it
 * was opened from, the game's name, and the room on one sheet, in the game's own theme (`themeStyle`, read on the
 * server; left out when this browser has the game theme switched off). A page with no room to show says why.
 */
import { useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import '@/components/floor/tokens/tokens.generated.css';
import '@/components/floor/tokens/fonts.css';
import { themeSwitchedOff } from '@/components/floor/shell/paint';
import { FLOOR_PATH, floorHref, type FloorAt } from '@/lib/floor/url';
import type { ThemeStyle } from './themeStyle';
import s from './Workroom.module.css';

export interface WorkroomFrame {
  /** The game the address names; null when it names none. */
  gameId: string | null;
  title: string;
  /** The place in the Floor Plan the page was opened from. */
  from: FloorAt | null;
  theme: ThemeStyle | null;
}

const still = () => () => undefined;

function backTo(from: FloorAt | null): string {
  if (from?.layer === 'hall') return 'Back to the Hall';
  return from && from.layer !== 'plan' ? 'Back to the room' : 'Floor Plan';
}

export function Workroom({ frame, name, reason, children }: {
  frame: WorkroomFrame; name: string;
  /** Why there is no room to show; the page then carries this instead of `children`. */
  reason?: string | null;
  children?: ReactNode;
}) {
  const { gameId, title, from, theme } = frame;
  const plain = useSyncExternalStore(still, themeSwitchedOff, () => false);
  const id = `${name.toLowerCase()}-title`;
  return (
    <main className={s.page} style={(plain ? undefined : theme ?? undefined) as CSSProperties | undefined}
      data-floor-theme={theme && !plain ? 'game' : 'universal'} data-testid={`${name.toLowerCase()}-page`} aria-labelledby={id}>
      <header className={s.head}>
        <a className={s.back} href={gameId ? floorHref({ gameId, at: from ?? { layer: 'plan' } }) : FLOOR_PATH}>← {gameId ? backTo(from) : 'Floor Plan'}</a>
        {title && <span className={s.eyebrow}>{title}</span>}
        <h1 id={id}>{name}</h1>
      </header>
      {reason ? <p className={s.empty} role="alert">{reason}</p> : <div className={s.sheet}>{children}</div>}
    </main>
  );
}
