'use client';

/**
 * The Hall's one line about recordings that wait for a verdict, with the way to the Voice page, where they are heard. It
 * is a line, not an item of the Hall: no key, count or list holds it.
 */
import type { FloorHall } from '@/lib/floor/types';
import { voiceHref } from '@/components/voice/voiceAddress';
import { count } from './format';
import css from './HallApp.module.css';

type Takes = NonNullable<FloorHall['takes']>;

export const takesSaid = ({ lines }: Takes): string => `${count(lines, 'recorded line')} ${lines === 1 ? 'waits' : 'wait'} for your verdict`;

export function TakeLine({ takes, gameId }: { takes: Takes; gameId: string }) {
  return (
    <p className={css.also} data-role="hall-takes">
      <span>{takesSaid(takes)}</span>
      <a href={voiceHref({ gameId, from: { layer: 'hall' } })}>Listen on the Voice page</a>
    </p>
  );
}
