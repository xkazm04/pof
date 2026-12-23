import { describe, expect, it } from 'vitest';
import { workRoomId, workRoomsOf } from '@/lib/workroom/workrooms';

describe('which work rooms a game has', () => {
  it('a game that declares them has both, under its own id', () => {
    expect(workRoomsOf({ dataIds: ['gtai'] })).toEqual({ workRooms: ['voice', 'art'] });
    expect(workRoomId({ dataIds: ['gtai'] }, 'voice')).toBe('gtai');
  });

  it('a registered game bound to the same folder reaches them under the id they are kept in', () => {
    expect(workRoomsOf({ dataIds: ['rtai', 'gtai'] })).toEqual({ workRooms: ['voice', 'art'] });
    expect(workRoomId({ dataIds: ['rtai', 'gtai'] }, 'art')).toBe('gtai');
  });

  it('a game without them has no field at all', () => {
    expect(workRoomsOf({ dataIds: ['castra-clausa'] })).toEqual({});
    expect(workRoomId({ dataIds: ['castra-clausa'] }, 'voice')).toBeNull();
  });
});
