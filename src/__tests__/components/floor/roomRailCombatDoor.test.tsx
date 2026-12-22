import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { RoomRail } from '@/components/floor/rooms/rail/RoomRail';

afterEach(cleanup);
const art = () => ({ src: '', fallback: '' }) as never;
const rail = (combatHref?: string) => render(
  <RoomRail current="enemies" group={null} wing="" rooms={[]} plan={null} art={art} graphics={false} onBack={() => undefined} combatHref={combatHref} />,
);

describe('room rail: the Combat lab door', () => {
  it('a room built from the combat lab links to the game\'s /sim page', () => {
    rail('/sim?g=rtai&from=enemies');
    const door = screen.getByTestId('room-combat-lab');
    expect(door.tagName).toBe('A');
    expect(door.getAttribute('href')).toBe('/sim?g=rtai&from=enemies');
    expect(door.textContent).toContain('Combat lab');
  });

  it('any other room has no door', () => {
    rail();
    expect(screen.queryByTestId('room-combat-lab')).toBeNull();
  });
});
