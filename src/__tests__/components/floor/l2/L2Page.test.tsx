import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import L2Page from '@/components/floor/l2/L2Page';
import { fixtureSource, type FloorSource } from '@/components/floor/data/floorSource';
import { floorFixture } from '@/lib/floor/fixtures';

afterEach(cleanup);
beforeEach(() => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
});
afterEach(() => vi.unstubAllGlobals());

async function mount(gameId: string, room: string, kind: string, itemKey: string, source: FloorSource = fixtureSource) {
  const onBack = vi.fn();
  const onOpen = vi.fn();
  const r = render(<div data-floor-theme="universal"><L2Page source={source} gameId={gameId} room={room} kind={kind} itemKey={itemKey} onBack={onBack} onOpen={onOpen} /></div>);
  for (let i = 0; i < 6; i++) await act(async () => { await Promise.resolve(); });
  return { ...r, onBack, onOpen };
}
const roles = (c: HTMLElement, role: string) => [...c.querySelectorAll<HTMLElement>(`[data-role="${role}"]`)];
const key = (k: string) => act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: k, cancelable: true })); });

describe('L2Page: the Proof Sheet', () => {
  it('reads a character: header, five stages left to right in order, each with a state word', async () => {
    const { container } = await mount('rtai', 'characters', 'character', 'rivet');
    expect(roles(container, 'l2-proof-title')[0]?.textContent).toContain('Rivet');
    const stages = roles(container, 'l2-pipeline-stage');
    expect(stages.map((s) => s.getAttribute('data-step'))).toEqual(['lore', 'concept', 'ingame', 'animation', 'voice']);
    for (const s of stages) expect(s.querySelector('[data-s]')?.textContent).toMatch(/Done|Partial|Missing|Unknown|To do|N\/A|Proposed/);
    expect(roles(container, 'l2-stage-head').map((h) => h.textContent)).toEqual(['01Lore', '02Concept', '03In game', '04Motion', '05Voice']);
  });

  it('plays the voice line with its transcript, and a TEMP take is labelled TEMP', async () => {
    const { container } = await mount('rtai', 'characters', 'character', 'rivet');
    const voice = container.querySelector('[data-step="voice"]') as HTMLElement;
    expect(voice.querySelector('[data-role="l2-voice-line"]')?.textContent).toContain('Casting preview');
    const temp = [...voice.querySelectorAll('button')].find((b) => b.textContent === 'TEMP') as HTMLElement;
    fireEvent.click(temp);
    expect(voice.querySelector('[data-role="l2-voice-line"]')?.textContent).toContain('TEMP · In-game line');
    expect(voice.textContent).toContain('\u201COkay.');
  });

  it('says a shared concept sheet is a partial group sheet, and counts drawn reactions', async () => {
    const { container } = await mount('rtai', 'weapons', 'weapon', 'weapons-2');
    const concept = container.querySelector('[data-step="concept"]') as HTMLElement;
    expect(concept.textContent).toContain('Partial');
    expect(concept.textContent).toContain('group sheet');
    expect(concept.textContent).toContain('Group concept');
    expect(roles(container, 'l2-impact-stage').length).toBe(1);
    expect(roles(container, 'l2-proof-title')[0]?.textContent).toContain('Drawn reactions');
    const tabs = [...container.querySelectorAll('nav button')].map((b) => b.textContent);
    expect(tabs.some((t) => t?.startsWith('Frame sheet'))).toBe(true);
    expect(tabs.some((t) => t?.startsWith('Reactions'))).toBe(true);
    expect(tabs).toContain('Stats & mechanics');
  });

  it('Esc goes back to the room; the pager steps peers in the room through onOpen', async () => {
    const { container, onBack, onOpen } = await mount('rtai', 'characters', 'character', 'rivet');
    key('Escape');
    expect(onBack).toHaveBeenCalledTimes(1);
    expect(container.textContent).toContain('01 / 02');
    fireEvent.click(container.querySelector('[aria-label="Next record"]') as HTMLElement);
    expect(onOpen).toHaveBeenCalledWith('characters', 'character', 'dent');
  });

  it('F opens Browse records, Esc closes it before leaving the page', async () => {
    const { container, onBack } = await mount('rtai', 'characters', 'character', 'rivet');
    key('f');
    expect(container.querySelector('dialog')?.getAttribute('aria-label')).toBe('Browse rtai');
    key('Escape');
    expect(container.querySelector('dialog')).toBeNull();
    expect(onBack).not.toHaveBeenCalled();
  });

  it('says so when the record does not exist', async () => {
    const { container } = await mount('rtai', 'characters', 'character', 'nobody');
    expect(container.textContent).toContain('No record of this kind and key');
  });
});

describe('L2Page: maps, quest maps, story pages, graphics', () => {
  it('a zone draws its survey capture, a scale bar, the counts and the Markdown notes', async () => {
    const { container } = await mount('rtai', 'districts', 'zone', 'districts-1');
    const piece = roles(container, 'l2-map-piece')[0];
    expect(piece.querySelector('img')?.getAttribute('src')).toContain('survey');
    expect(piece.textContent).toContain('Survey capture');
    expect(piece.querySelector('[aria-label^="Scale bar"]')).not.toBeNull();
    expect(roles(container, 'l2-map-census')[0]?.textContent).toContain('Enemies');
    expect(roles(container, 'l2-map-notes').length).toBe(1);
    expect(container.textContent).toContain('Size & measures');
  });

  it('an arena is labelled Arena and shows only itself', async () => {
    const { container } = await mount('castra-clausa', 'arena', 'zone', 'arena-1');
    expect(container.querySelector('nav')?.textContent).toContain('Arena');
    expect(container.textContent).not.toContain('Other parts of');
  });

  it('a quest map draws one station per placed node, the unlinked row and a sourced checklist', async () => {
    const { container } = await mount('rtai', 'acts', 'questmap', 'act:prologue');
    const q = floorFixture('rtai').l2.pages.find((p) => p.key === 'act:prologue')?.item;
    if (q?.kind !== 'questmap') throw new Error('fixture');
    const linked = q.nodes.length - (q.unlinked?.length ?? 0);
    expect(roles(container, 'l2-quest-station').length).toBe(linked);
    expect(container.textContent).toContain(`${q.unlinked?.length} nodes`);
    for (const label of ['Plot', 'Built', 'Cast', 'Locality', 'Trigger', 'Tested']) expect(container.textContent).toContain(label);
    expect(container.textContent).toContain('Unknown means nothing measures it, not that it is missing.');
  });

  it('an economy decision reads Question, Decision, Items in it, Settled', async () => {
    const { container } = await mount('rtai', 'economy', 'economy', 'decision:play.loop');
    const heads = [...container.querySelectorAll('[role="heading"]')].map((h) => h.textContent);
    expect(heads).toEqual(['01Question', '02Decision', '03Items in it', '04Settled']);
  });

  it('an achievement draws one stage per owner facet; unknown difficulty is said, not counted missing', async () => {
    const { container } = await mount('rtai', 'achievements', 'achievement', 'ACH_CLOCKED_OUT');
    const heads = [...container.querySelectorAll('[role="heading"]')].map((h) => h.textContent);
    expect(heads).toEqual(['01Icon designed', '02Conditions', '03Difficulty', '04Implemented']);
    expect(container.textContent).toContain('No difficulty is recorded');
    expect(container.textContent).toContain('No picture file');
  });

  it('graphics: the current set, A/B pin, then compare', async () => {
    const { container } = await mount('rtai', 'hud', 'graphics', '_game');
    const pins = [...container.querySelectorAll('button')].filter((b) => b.textContent === 'A / B');
    expect(pins.length).toBeGreaterThan(1);
    fireEvent.click(pins[0]);
    const compare = [...container.querySelectorAll('button')].find((b) => b.textContent === 'Compare') as HTMLElement;
    fireEvent.click(compare);
    expect(container.querySelector('dialog')?.getAttribute('aria-label')).toMatch(/^Compare/);
  });
});
