/** An unsent thought is the owner's words: it survives a reload of the tab, and a sent one does not come back. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';
import { createRef } from 'react';
import { Thoughts, type ThoughtsHandle } from '@/components/floor/thoughts/Thoughts';
import { THOUGHT_MAYBE_SENT, thoughtMemory } from '@/components/floor/thoughts/thoughtMemory';

const json = (body: unknown) => Promise.resolve(new Response(JSON.stringify(body), { status: 200 }));
let answer: () => Promise<Response>;

beforeEach(() => {
  answer = () => json({ success: true, data: { thought: { id: 't-1' } } });
  vi.stubGlobal('fetch', vi.fn((url: string, init?: RequestInit) => {
    if (url.endsWith('/status/gate')) return json({ success: true, data: { token: 'tok' } });
    return init?.method === 'POST' ? answer() : json({ success: false, error: 'offline' });
  }));
});
afterEach(() => { cleanup(); thoughtMemory.forget(); window.sessionStorage.clear(); vi.unstubAllGlobals(); });

const reload = () => act(() => { thoughtMemory.reload(); });
const handed = {
  room: 'characters', roomName: 'Characters', filter: 'Incomplete only', from: 'page' as const, page: { kind: 'enemy', key: 'knight' },
  step: { slug: 'voice', name: 'Voice' }, part: { type: 'node' as const, id: 'n1', name: 'Bark "halt"' },
  items: [{ id: 'knight', name: 'Knight', open: ['Voice'] }],
};

describe('a reload of the tab', () => {
  it('keeps the words, kind, worker and the records with their step and part, per game', () => {
    thoughtMemory.handOver('g1', handed);
    thoughtMemory.change('g1', { text: 'A turncoat knight', kind: 'quest', worker: 'poof' });
    thoughtMemory.change('g2', { text: 'Other game' });
    reload();
    const k = thoughtMemory.of('g1');
    expect([k.text, k.kind, k.worker, k.sending, k.error, k.sent]).toEqual(['A turncoat knight', 'quest', 'poof', false, null, null]);
    expect(k.records).toEqual({ ...handed, out: new Set() });
    expect(thoughtMemory.of('g2').text).toBe('Other game');
  });

  it('still tells a sentence of the page from the words of the owner', () => {
    const about = (id: string) => {
      thoughtMemory.change('g1', { canHand: true });
      thoughtMemory.look('g1', { room: 'quests', roomName: 'Quests', id, name: id, open: [], steps: [], says: `${id} waits.` });
      thoughtMemory.attachOpen('g1');
      return thoughtMemory.of('g1').text;
    };
    expect(about('Rope')).toBe('Rope waits. ');
    reload();
    expect(about('Lamp')).toBe('Lamp waits. ');
    thoughtMemory.change('g1', { text: 'Lamp waits. Leave it out.' });
    reload();
    expect(about('Rope')).toBe('Lamp waits. Leave it out.');
  });

  it('still knows which words a page wrote: they go with the record they were about', () => {
    const about = (id: string, says?: string) => ({ room: 'weapons', roomName: 'Weapons', id, name: id, open: [], steps: [], ...(says ? { says } : {}) });
    const tell = (target: ReturnType<typeof about>) => { thoughtMemory.look('g1', target); thoughtMemory.attachOpen('g1'); thoughtMemory.unlook('g1', target); };
    thoughtMemory.change('g1', { canHand: true });
    tell(about('claw', 'Claw: 22 seconds. '));
    expect(thoughtMemory.of('g1').text).toBe('Claw: 22 seconds. ');
    reload();
    thoughtMemory.change('g1', { canHand: true });
    tell(about('claw'));
    expect(thoughtMemory.of('g1').text).toBe('Claw: 22 seconds. ');
    tell(about('pistol'));
    expect([thoughtMemory.of('g1').text, thoughtMemory.of('g1').records?.items[0].id]).toEqual(['', 'pistol']);
    thoughtMemory.change('g1', { text: 'Louder' });
    tell(about('claw', 'Claw: 22 seconds. '));
    expect(thoughtMemory.of('g1').text).toBe('Louder');
  });

  it('does not offer a sent thought again', async () => {
    const handle = createRef<ThoughtsHandle>();
    render(<Thoughts handle={handle} gameId="g1" title="Ember" />);
    act(() => { thoughtMemory.change('g1', { text: 'Send me' }); });
    await act(async () => { await thoughtMemory.send('g1', 'other'); });
    reload();
    expect([thoughtMemory.of('g1').text, thoughtMemory.of('g1').records]).toEqual(['', null]);
    expect(window.sessionStorage.length).toBe(0);
  });

  it('while a thought is on its way, says that it may have been recorded', async () => {
    answer = () => new Promise<Response>(() => {});
    thoughtMemory.change('g1', { text: 'In the air' });
    void thoughtMemory.send('g1', 'other');
    await act(async () => { await Promise.resolve(); });
    reload();
    const k = thoughtMemory.of('g1');
    expect([k.text, k.sending, k.error]).toEqual(['In the air', false, THOUGHT_MAYBE_SENT]);
    reload();
    expect(thoughtMemory.of('g1').error).toBe(THOUGHT_MAYBE_SENT);
  });

  it('keeps no answer of the server', async () => {
    answer = () => json({ success: false, error: 'the door says no' });
    thoughtMemory.change('g1', { text: 'Refused' });
    await act(async () => { await thoughtMemory.send('g1', 'other'); });
    expect(thoughtMemory.of('g1').error).toBe('the door says no');
    reload();
    expect([thoughtMemory.of('g1').text, thoughtMemory.of('g1').error]).toEqual(['Refused', null]);
  });

  it.each([
    ['text that is no JSON', '{ not'],
    ['an older shape', '{"text":"x"}'],
    ['records that do not read', JSON.stringify({ text: 'x', kind: null, worker: 'session', records: { room: 1 }, other: null, unsure: false })],
  ])('drops %s without a word', (_, stored) => {
    window.sessionStorage.setItem('pof:thought:g9', stored);
    const k = thoughtMemory.of('g9');
    expect([k.text, k.records, k.error]).toEqual(['', null, null]);
  });
});
