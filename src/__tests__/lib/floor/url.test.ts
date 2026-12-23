import { describe, expect, it } from 'vitest';
import { decodeAt, encodeAt, floorHref, gameInAddress, parseFloorAddress, withGame, type FloorAddress } from '@/lib/floor/url';

const round = (a: FloorAddress) => {
  const href = floorHref(a);
  const r = parseFloorAddress(href.slice(href.indexOf('?')));
  return { href, back: r.ok ? r.data : r.error };
};

describe('Floor Plan URL contract', () => {
  it('encodes the address of every layer', () => {
    expect(floorHref({ gameId: 'rtai', at: { layer: 'plan' } })).toBe('/?g=rtai');
    expect(floorHref({ gameId: 'rtai', at: { layer: 'room', room: 'characters' } })).toBe('/?g=rtai&at=characters');
    expect(floorHref({ gameId: 'rtai', at: { layer: 'item', room: 'characters', kind: 'character', key: 'rivet' } }))
      .toBe('/?g=rtai&at=characters/character:rivet');
    expect(floorHref({ gameId: 'rtai', at: { layer: 'hall' } })).toBe('/?g=rtai&at=hall');
    expect(floorHref({ gameId: 'castra-clausa', at: { layer: 'hall', item: { kind: 'decision', id: 'castra-clausa:play.genre' } } }))
      .toBe('/?g=castra-clausa&at=hall/decision:castra-clausa:play.genre');
  });

  it('round-trips keys that contain / and : and characters that need encoding', () => {
    const cases: FloorAddress[] = [
      { gameId: 'rtai', at: { layer: 'item', room: 'enemies', kind: 'character', key: 'enemies/swat' } },
      { gameId: 'rtai', at: { layer: 'item', room: 'quests', kind: 'questmap', key: 'quest:collect-call' } },
      { gameId: 'pof', at: { layer: 'item', room: 'economy', kind: 'economy', key: 'decision:systems.economy' } },
      { gameId: 'rtai', at: { layer: 'item', room: 'codex', kind: 'thread', key: 'th-voices are #1 & "dead"' } },
      { gameId: 'rtai', at: { layer: 'hall', item: { kind: 'voice', id: 'rtai:voice:dock-guard' } } },
    ];
    for (const a of cases) expect(round(a).back).toEqual(a);
  });

  it('decodes the plan when at is absent and ignores other parameters', () => {
    const r = parseFloorAddress('?v=cockpit&g=pof&room=voice');
    expect(r).toEqual({ ok: true, data: { gameId: 'pof', at: { layer: 'plan' } } });
    expect(decodeAt(null)).toEqual({ ok: true, data: { layer: 'plan' } });
  });

  it('refuses malformed addresses with a reason', () => {
    expect(parseFloorAddress('?v=cockpit').ok).toBe(false);
    expect(parseFloorAddress('?g=Bad Id').ok).toBe(false);
    for (const at of ['Characters', 'characters/rivet', 'characters/character:', 'characters/:rivet', 'characters/wand:x', 'hall/agent:x']) {
      const r = decodeAt(at);
      expect(r.ok, at).toBe(false);
    }
  });

  it('names a game in an address and leaves the place, its step and the list as they were written', () => {
    expect(withGame('', 'rtai')).toBe('?g=rtai');
    expect(withGame('?v=cockpit&g=pof&at=quests/quest:a%20b&step=voice&f=art:done&f=audio:done', 'rtai')).toBe('?g=rtai&at=quests/quest:a%20b&step=voice&f=art:done&f=audio:done');
    expect([gameInAddress('?g=rtai&at=hall'), gameInAddress('?at=hall'), gameInAddress('?g=Bad%20Id')]).toEqual(['rtai', null, null]);
  });

  it('an address of the old cockpit still reads, and what it carried beside the place is ignored', () => {
    expect(parseFloorAddress('?v=cockpit&g=rtai&fp=2')).toEqual({ ok: true, data: { gameId: 'rtai', at: { layer: 'plan' } } });
    expect(floorHref({ gameId: 'rtai', at: { layer: 'room', room: 'quests' } })).not.toContain('fp=');
    expect(encodeAt({ layer: 'plan' })).toBeNull();
  });
});
