import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { doorsOf } from '@/components/floor/rooms/model/doors';
import { RoomRail } from '@/components/floor/rooms/rail/RoomRail';
import { floorFixture } from '@/lib/floor/fixtures';
import type { FloorL0 } from '@/lib/floor/types';

afterEach(cleanup);
const art = () => ({ src: '', fallback: '' }) as never;
const plan = (over: Partial<FloorL0> = {}): FloorL0 => ({ ...floorFixture('rtai').l0, ...over });
const ids = (l0: FloorL0 | null, room: string) => doorsOf(l0, 'rtai', room).map((d) => d.id);

describe('the doors of a room', () => {
  it('a room built from the combat lab\'s tables opens the game\'s /sim page', () => {
    const l0 = plan();
    l0.areas = l0.areas.map((a) => (a.id === 'enemies' ? { ...a, source: 'combat lab: enemies.json' } : a));
    expect(doorsOf(l0, 'rtai', 'enemies')).toEqual([expect.objectContaining({ label: 'Combat lab', href: '/sim?g=rtai&from=enemies' })]);
    expect(ids(l0, 'weapons')).toEqual([]);
  });

  it('Story acts and Quests open the Story map, a place of the Floor Plan', () => {
    const door = expect.objectContaining({ label: 'Story map', href: '/?g=rtai&at=story-map', at: { layer: 'room', room: 'story-map' } });
    expect(doorsOf(plan(), 'rtai', 'acts')).toEqual([door]);
    expect(doorsOf(plan(), 'rtai', 'quests')).toEqual([door]);
    expect(ids(plan({ areas: [] }), 'acts')).toEqual([]);
  });

  it('a game with voice and art work reaches both pages from the rooms that need them', () => {
    const l0 = plan({ workRooms: ['voice', 'art'] });
    expect(doorsOf(l0, 'rtai', 'characters').map((d) => d.href)).toEqual(['/voice?g=rtai&from=characters', '/art?g=rtai&from=characters']);
    expect(ids(l0, 'quests')).toEqual(['story-map', 'voice']);
    expect(ids(l0, 'voice-lines')).toEqual(['voice']);
    expect(ids(l0, 'store')).toEqual(['art']);
    expect(ids(l0, 'music')).toEqual([]);
  });

  it('an address naming a room the game does not have shows no door', () => {
    expect(ids(plan({ workRooms: ['voice', 'art'], areas: [] }), 'characters')).toEqual([]);
  });

  it('a game without them, or a plan not read yet, shows no such door', () => {
    expect(ids(plan(), 'characters')).toEqual([]);
    expect(ids(plan({ workRooms: ['voice'] }), 'store')).toEqual([]);
    expect(ids(null, 'characters')).toEqual([]);
  });
});

describe('the rail', () => {
  const rail = (doors?: Parameters<typeof RoomRail>[0]['doors']) => render(
    <RoomRail current="enemies" group={null} wing="" rooms={[]} plan={null} art={art} graphics={false} onBack={() => undefined} doors={doors} />,
  );

  it('draws each door as a link', () => {
    rail(doorsOf(plan({ workRooms: ['voice', 'art'] }), 'rtai', 'characters'));
    const door = screen.getByTestId('room-voice');
    expect([door.tagName, door.getAttribute('href')]).toEqual(['A', '/voice?g=rtai&from=characters']);
    expect(screen.getByTestId('room-art').textContent).toContain('Old picture rounds');
  });

  it('draws none for a room without any', () => {
    const { container } = rail();
    expect(container.querySelectorAll('a')).toHaveLength(0);
  });
});
