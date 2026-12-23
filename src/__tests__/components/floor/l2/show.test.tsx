/** The stage of a record and its large view: one thing at a time, or any two side by side. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import type { ReactElement } from 'react';
import type { ModelViewerProps } from '@/components/floor/media/model';

const viewers = vi.hoisted(() => ({ seen: new Map<string, unknown>() }));
vi.mock('@/components/floor/media/model', () => ({ default: (p: ModelViewerProps) => { viewers.seen.set(p.path, p); return <div data-role="model-viewer">{p.name}</div>; } }));

import { fixtureSource } from '@/components/floor/data/floorSource';
import type { DeskContext } from '@/components/floor/l2/L2Page';
import { Asset, magnify, Player } from '@/components/floor/l2/MediaView';
import { Show, shownOn } from '@/components/floor/l2/show';
import { partnerOf, ShowDialog } from '@/components/floor/l2/show/ShowDialog';
import type { Shown } from '@/lib/floor/model/l2/pipelineBlocks';
import type { MediaItem } from '@/lib/floor/types';

const viewer = (path: string) => viewers.seen.get(path) as ModelViewerProps | undefined;
beforeEach(() => { vi.spyOn(HTMLMediaElement.prototype, 'pause').mockReturnValue(undefined); viewers.seen.clear(); vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} })); });
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const model: Shown = { kind: 'model', path: 'a/lamp.glb', name: 'Lamp', caption: 'The game\u2019s own file.', bytes: 1_200_000 };
const second: Shown = { kind: 'model', path: 'previews/a/lamp.blend.glb', of: 'a/lamp.blend', name: 'Source', caption: 'A preview.', bytes: 900_000 };
const film: Shown = { kind: 'video', path: 'c/turn.mp4', name: 'Turntable', caption: 'Kept by Poof.', bytes: 5_000_000 };
const sketch: Shown = { kind: 'picture', path: 'c/sketch.png', name: 'Sketch', caption: 'Kept by Poof.', bytes: 9000 };
const ctx = (item: object = {}) => ({
  source: fixtureSource, gameId: 'g', room: 'r', page: { gameId: 'g', key: 'a', item: { title: 'Pier lamp', l1: { node: 'r', id: 'a', name: 'Pier lamp' }, ...item } }, dir: null,
  media: (p: string, o?: { w?: number }) => `/m/${p}${o?.w ? `?w=${o.w}` : ''}`, open: vi.fn(), dialog: vi.fn(), sources: vi.fn(), close: vi.fn(),
}) as unknown as DeskContext;
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const caption = () => document.querySelector('figcaption')?.textContent;

describe('the stage', () => {
  it('shows the first thing large and the others a press away, with whose each one is', () => {
    render(<Show ctx={ctx()} items={[model, film, sketch]} />);
    expect(viewer('a/lamp.glb')?.roomy).toBeUndefined();
    expect(caption()).toContain('Lamp 3D model \u00B7 1.2 MBThe game\u2019s own file.');
    expect(screen.getAllByRole('button', { name: /, (3D model|Video|Picture)$/ }).map((b) => b.getAttribute('aria-pressed'))).toEqual(['true', 'false', 'false']);
    press('Turntable, Video');
    expect(document.querySelector('video')?.getAttribute('src')).toBe('/m/c/turn.mp4');
    expect(document.querySelector('video')?.getAttribute('poster')).toBe('/m/c/turn.mp4?w=640');
    press('Sketch, Picture');
    expect(document.querySelector('video')).toBeNull();
    expect(caption()).toContain('Sketch Picture');
  });

  it('is only the thing itself when there is one, and offers no pair', () => {
    render(<Show ctx={ctx()} items={[sketch]} />);
    expect(screen.queryByRole('list')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Side by side' })).toBeNull();
  });

  it('opens a large model by a press, so a page does not load it unasked', () => {
    render(<Show ctx={ctx()} items={[{ ...model, bytes: 90_000_000, poster: 'p/lamp.webp' }]} />);
    expect(viewer(model.path)).toBeUndefined();
    expect(document.querySelector('img')?.getAttribute('src')).toBe('/m/p/lamp.webp?w=640');
    press(/^Open the 3D model \(90/);
    expect(viewer(model.path)).toBeDefined();
  });

  it('compares with everything the page can show, of its parts too, once each', () => {
    const c = ctx({ overview: [{ t: 'show', items: [model] }], steps: [{ blocks: [{ t: 'files', items: [{ path: 'c/turn.mp4', name: 'turn.mp4', shown: film }, { path: 'a/lamp.glb', name: 'lamp.glb', shown: model }] }] }] });
    expect(shownOn(c, [model]).map((x) => x.path)).toEqual([model.path, film.path]);
  });
});

describe('side by side', () => {
  const open = (items: Shown[], at = 0) => render(<ShowDialog ctx={ctx()} items={items} at={at} beside={partnerOf(items, at)} />);
  it('puts another one of its kind beside it first, else the next one', () => {
    expect(partnerOf([model, film, second], 0)).toBe(2);
    expect(partnerOf([model, film, sketch], 0)).toBe(1);
    expect(partnerOf([model, film, sketch], 2)).toBe(0);
  });

  it('turns two models together, and draws them to one scale once both sizes are known', () => {
    open([model, film, second]);
    const one = () => screen.getByRole('button', { name: 'One scale' }) as HTMLButtonElement;
    expect(viewer(model.path)?.link).toBe(viewer(second.path)?.link);
    expect(viewer(model.path)?.link).toBeDefined();
    expect(one().disabled).toBe(true);
    const facts = { metres: true } as Parameters<NonNullable<ModelViewerProps['onReady']>>[1];
    act(() => { viewer(model.path)?.onReady?.({ radius: 1, height: 2 }, facts); viewer(second.path)?.onReady?.({ radius: 4, height: 1 }, facts); });
    fireEvent.click(one());
    expect([viewer(model.path)?.frame, viewer(second.path)?.frame]).toEqual([{ radius: 4, height: 2 }, { radius: 4, height: 2 }]);
  });

  it('offers no common scale for a file that does not say its unit', () => {
    open([model, second]);
    act(() => { viewer(model.path)?.onReady?.({ radius: 1, height: 2 }, { metres: true } as never); viewer(second.path)?.onReady?.({ radius: 4, height: 1 }, { metres: false } as never); });
    expect((screen.getByRole('button', { name: 'One scale' }) as HTMLButtonElement).disabled).toBe(true);
  });

  it('chooses each side by name, and names the file a preview was made of', () => {
    open([model, film, sketch, second]);
    expect(document.querySelectorAll('figcaption')[1].textContent).toBe('A preview. a/lamp.blend');
    fireEvent.change(screen.getByRole('combobox', { name: 'On the right' }), { target: { value: '2' } });
    expect(document.querySelectorAll('figcaption')[1].textContent).toContain('c/sketch.png');
    expect(screen.queryByRole('button', { name: 'One scale' })).toBeNull();
    press('Side by side');
    expect(document.querySelectorAll('figure')).toHaveLength(1);
    expect(within(screen.getByRole('combobox', { name: 'Shown' })).getAllByRole('option')).toHaveLength(4);
  });
});

describe('a video or a model among the evidence of a stage', () => {
  const item = (x: Partial<MediaItem>): MediaItem => ({ type: 'model', label: 'Keeper figure', path: 'k/keeper.glb', from: 'game/keeper.blend', bytes: 4000, ...x }) as MediaItem;
  const draw = (el: ReactElement) => render(el).container;
  it('is a still with its mark in the stage, which opens it', () => {
    const c = ctx(), el = draw(<Asset ctx={c} m={item({ type: 'video', path: 'k/walk.mp4', label: 'Keeper walks' })} w={420} />);
    expect(el.querySelector('img')?.getAttribute('src')).toBe('/m/k/walk.mp4?w=420');
    expect(screen.getByRole('img', { name: 'Keeper walks, Video' })).toBeDefined();
    fireEvent.click(el.querySelector('button') as HTMLElement);
    expect(c.dialog).toHaveBeenCalled();
  });
  it('is played or turned where the evidence is large', () => {
    draw(<Player ctx={ctx()} m={item({})} />);
    expect(viewer('k/keeper.glb')?.name).toBe('Keeper figure');
    cleanup();
    const c = ctx();
    magnify(c, item({ type: 'video', path: 'k/walk.mp4', poster: 'k/walk.webp' }));
    draw(vi.mocked(c.dialog).mock.calls[0][1] as ReactElement);
    expect(document.querySelector('video')?.getAttribute('poster')).toBe('/m/k/walk.webp?w=640');
  });
});
