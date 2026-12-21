/** The Desk surfaces of `asset` and `audio`: what they say when there is something to see or hear, and when not. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import type { DeskContext } from '@/components/floor/l2/L2Page';
import AssetPage from '@/components/floor/l2/asset';
import AudioPage from '@/components/floor/l2/audio';
import { hiddenSides } from '@/components/floor/l2/asset/LineUp';
import { cropStyle } from '@/components/floor/l2/asset/Stage';
import { checkReason, fitScale, stepZoom } from '@/components/floor/l2/asset/words';
import { audioFigures, borrowedWords, cueState, dbWords, leadOf, lengthWords, silence } from '@/components/floor/l2/audio/words';
import { fixtureSource } from '@/components/floor/data/floorSource';
import type { AssetItem, Picture } from '@/lib/floor/model/l2/asset';
import type { AudioItem, Take } from '@/lib/floor/model/l2/audio';

afterEach(cleanup);
beforeEach(() => { vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} })); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function desk(item: AssetItem | AudioItem, key: string) {
  const open = vi.fn();
  const ctx: DeskContext = {
    source: fixtureSource, gameId: 'g', room: 'props', page: { gameId: 'g', kind: item.kind, key, from: { node: 'props', id: key }, item } as DeskContext['page'],
    dir: null, media: (p) => `/m/${p}`, open, dialog: vi.fn(), sources: vi.fn(), close: vi.fn(),
  };
  return { ctx, open };
}
const pic = (path: string, over: Partial<Picture> = {}): Picture => ({ path, name: path, bytes: 2048, w: 100, h: 50, format: 'PNG', alpha: true, ...over });
const asset = (over: Partial<AssetItem> = {}): AssetItem => ({
  kind: 'asset', l1: { node: 'props', id: 'props-1', name: 'Net' }, title: 'Net', state: 'done', collection: { id: 'props', label: 'Props', count: 2 },
  picture: pic('net.png'), siblings: [{ key: 'props-1', name: 'Net', picture: pic('net.png') }, { key: 'props-2', name: 'Bell', picture: pic('bell.png') }],
  checks: [{ label: 'Art', state: 'done', measured: true }, { label: 'In engine', state: 'unknown', measured: false }], ...over,
}) as AssetItem;
const take = (id: string, over: Partial<Take> = {}): Take => ({ id, name: id, path: `${id}.ogg`, bytes: 1000, durationS: 1.5, peaks: [10, 90, 30], ...over });
const audio = (over: Partial<AudioItem> = {}): AudioItem => ({
  kind: 'audio', l1: { node: 'sfx', id: 'sfx-1', name: 'Bells' }, title: 'Bells', state: 'done', collection: { id: 'sfx', label: 'Sounds', count: 1 }, takes: [], ...over,
}) as AudioItem;
const role = (c: HTMLElement, r: string) => c.querySelector<HTMLElement>(`[data-role="${r}"]`);
const button = (c: HTMLElement, name: string) => [...c.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent)?.includes(name)) as HTMLButtonElement;

describe('AssetPage', () => {
  it('stages the picture, switches the ground and opens a sibling', () => {
    const { ctx, open } = desk(asset(), 'props-1');
    const { container } = render(<AssetPage ctx={ctx} item={asset()} />);
    expect(role(container, 'asset-stage')?.querySelector('img')?.getAttribute('src')).toBe('/m/net.png');
    fireEvent.click(button(container, 'Dark'));
    expect(role(container, 'asset-stage')?.getAttribute('data-ground')).toBe('dark');
    fireEvent.click(button(container, 'Line-up'));
    fireEvent.click(button(role(container, 'asset-lineup') as HTMLElement, 'Bell'));
    expect(open).toHaveBeenCalledWith('asset', 'props-2');
  });

  it('puts another file of a set on the stage and the own picture back', () => {
    const item = asset({ sets: [{ key: 'numbered', label: 'Numbered set', how: 'By number.', pictures: [pic('net_1.png'), pic('net_2.png')] }] });
    const { container } = render(<AssetPage ctx={desk(item, 'props-1').ctx} item={item} />);
    const sets = role(container, 'asset-sets') as HTMLElement;
    fireEvent.click(button(sets, 'net_2.png'));
    expect(role(container, 'asset-stage')?.querySelector('img')?.getAttribute('src')).toBe('/m/net_2.png');
    fireEvent.click(button(sets, "this record's picture"));
    expect(role(container, 'asset-stage')?.querySelector('img')?.getAttribute('src')).toBe('/m/net.png');
  });

  it('plays the drawings of a sheet and stops', () => {
    vi.useFakeTimers();
    const cell = (index: number) => pic('sheet.png', { name: `Drawing ${index + 1} of 2`, cell: { index, show: [index / 2, 0, (index + 1) / 2, 1] } });
    const item = asset({ sets: [{ key: 'frames', label: 'Drawings in this file', how: 'Grid.', pictures: [cell(0), cell(1)] }] });
    const { container } = render(<AssetPage ctx={desk(item, 'props-1').ctx} item={item} />);
    const at = () => role(container, 'asset-stage')?.querySelector('img')?.style.left;
    fireEvent.click(button(container, 'Play the 2 drawings'));
    expect(at()).toBe('0%');
    act(() => { vi.advanceTimersByTime(300); });
    expect(at()).toBe('-100%');
    fireEvent.click(button(container, 'Stop'));
    act(() => { vi.advanceTimersByTime(2000); });
    expect(at()).toBe('-100%');
    vi.useRealTimers();
  });

  it('says a kept copy is a copy, and says when there is no picture', () => {
    const kept = asset({ named: 'art/net.png', picture: pic('kept/net.png', { kept: true, at: '2026-12-20' }) });
    const a = render(<AssetPage ctx={desk(kept, 'props-1').ctx} item={kept} />);
    expect(a.container.textContent).toContain('You are looking at a kept copy');
    expect(a.container.textContent).toContain('20 Dec 2026');
    cleanup();
    const none = asset({ picture: undefined, state: 'todo' });
    const b = render(<AssetPage ctx={desk(none, 'props-1').ctx} item={none} />);
    expect(role(b.container, 'asset-empty')?.textContent).toContain('No picture yet');
    expect(role(b.container, 'asset-stage')).toBeNull();
  });

  it('zoom steps, fit and reasons', () => {
    expect(fitScale(100, 50, 350, 350)).toBe(3);
    expect(fitScale(1000, 500, 500, 500)).toBe(0.5);
    expect(fitScale(0, 0, 500, 500)).toBe(1);
    expect(stepZoom(1, 1)).toBe(2);
    expect(stepZoom(0.4, -1)).toBe(0.25);
    expect(cropStyle(undefined)).toBeUndefined();
    const it1 = asset({ uses: [{ name: 'Yard', kind: 'scene', path: 'yard.tscn' }] });
    expect(checkReason(it1, it1.checks[0])).toBeUndefined();
    expect(checkReason(it1, it1.checks[1])).toBe('Nobody has confirmed it on screen. 1 project file names this picture.');
  });
});

describe('the line-up', () => {
  it('counts what lies outside the view', () => {
    const row = [0, 100, 200, 300, 400].map((left) => ({ left, width: 80 }));
    expect(hiddenSides(row, 0, 250)).toEqual({ left: 0, right: 2 });
    expect(hiddenSides(row, 150, 250)).toEqual({ left: 2, right: 1 });
    expect(hiddenSides(row, 0, 600)).toEqual({ left: 0, right: 0 });
  });
});

describe('AudioPage', () => {
  it('plays the file whose tile is pressed', async () => {
    const play = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const item = audio({ takes: [take('bell_1', { group: 'Bell' }), take('bell_2', { group: 'Bell' })], cues: [{ id: 'bell', name: 'Bell', stated: 3, found: 2 }] });
    const { container, rerender } = render(<AudioPage ctx={desk(item, 'sfx-1').ctx} item={item} />);
    expect(role(container, 'audio-now')?.querySelector('audio')?.getAttribute('src')).toBe('/m/bell_1.ogg');
    expect(role(container, 'audio-cue')?.textContent).toContain('2 of 3 files');
    fireEvent.click(button(container, 'Play bell_2'));
    await act(async () => { await new Promise((r) => setTimeout(r, 40)); });
    expect(role(container, 'audio-now')?.querySelector('audio')?.getAttribute('src')).toBe('/m/bell_2.ogg');
    expect(play).toHaveBeenCalledTimes(1);
    // A step to the next record and back opens silent.
    const other = audio({ takes: [take('gun_1')] });
    rerender(<AudioPage ctx={desk(other, 'sfx-2').ctx} item={other} />);
    rerender(<AudioPage ctx={desk(item, 'sfx-1').ctx} item={item} />);
    expect(role(container, 'audio-now')?.querySelector('audio')?.getAttribute('src')).toBe('/m/bell_1.ogg');
    expect(play).toHaveBeenCalledTimes(1);
  });

  it('shows a design without pretending there is a sound', () => {
    const item = audio({ state: 'partial', design: { figures: [{ label: 'Tempo', value: '96 BPM' }], layers: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }], parts: [{ id: 'drums', name: 'Drums', on: { high: 0.8 } }], moves: [{ name: 'Up', from: 'Low', to: 'High', bars: 2, seconds: 5 }] } });
    const { container } = render(<AudioPage ctx={desk(item, 'sfx-1').ctx} item={item} />);
    expect(container.querySelector('audio')).toBeNull();
    expect(role(container, 'audio-silent')?.textContent).toContain('Designed, no sound yet');
    expect([...(role(container, 'audio-matrix')?.querySelectorAll('td') ?? [])].map((t) => t.textContent)).toEqual(['silent', '80%']);
    expect(role(container, 'audio-moves')?.textContent).toContain('2 bars \u00b7 5 s');
  });

  it('offers kept recordings as unclaimed', () => {
    const item = audio({ recordings: [take('bout')], code: [{ path: 'src/a.ts', name: 'A', lines: 10, makes: [{ name: 'ringLow' }] }] });
    const { container } = render(<AudioPage ctx={desk(item, 'sfx-1').ctx} item={item} />);
    expect(role(container, 'audio-recordings')?.textContent).toContain('No record says which sounds they hold');
    expect(role(container, 'audio-code')?.textContent).toContain('Ring low');
  });

  it('counts temporary voices and borrowed files apart from finished ones', () => {
    const line = (id: string, voice: 'final' | 'temporary' | 'none') => ({ id, speaker: 'Fen', text: id, voice, ...(voice === 'none' ? {} : { take: id }) });
    const voices = audio({ state: 'partial', takes: [take('a', { temp: true }), take('b')], script: [line('a', 'temporary'), line('b', 'final'), line('c', 'none')] });
    expect(audioFigures(voices).slice(0, 3)).toEqual([{ label: 'Lines written', value: 3 }, { label: 'Final voice', value: '1 / 3' }, { label: 'Temporary voice', value: 1 }]);
    const shared = audio({ moments: 15, takes: [take('a'), take('b', { shared: true }), take('c', { shared: true })] });
    expect(audioFigures(shared).map((f) => f.value)).toEqual([1, 2, '1.5 s', 15]);
    expect(borrowedWords(shared)).toBe('2 more files belong to other sounds. They are here because this one plays them too.');
    expect(borrowedWords(voices)).toBeUndefined();
  });

  it('says why a sound is partial', () => {
    const item = audio({ state: 'partial', why: 'Placeholders of 20 seconds stand in for the final sounds.', takes: [take('a')] });
    const { container } = render(<AudioPage ctx={desk(item, 'sfx-1').ctx} item={item} />);
    expect(container.textContent).toContain('Placeholders of 20 seconds');
  });

  it('words', () => {
    expect(lengthWords(0.384)).toBe('0.38 s');
    expect(lengthWords(23.5)).toBe('23.5 s');
    expect(lengthWords(270)).toBe('4:30');
    expect(leadOf('Short and whole.')).toBe('Short and whole.');
    expect(leadOf(`A vast arena bed (generated) - ${'deep hum, '.repeat(12)}`)).toBe('A vast arena bed (generated)');
    expect(dbWords(-15.6)).toBe('\u221215.6 dB');
    expect(cueState({ id: 'x', name: 'X', found: 0, stated: 2 }).state).toBe('missing');
    // Reusing other sounds is neither done nor missing.
    expect(cueState({ id: 'x', name: 'X', found: 0, plays: [{ name: 'y' }] })).toEqual({ state: 'n/a', text: 'No file of its own; it reuses other sounds' });
    expect(silence(audio({ state: 'todo' })).title).toBe('No sound yet');
  });
});
