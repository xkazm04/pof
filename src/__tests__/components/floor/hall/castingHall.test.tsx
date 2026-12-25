/**
 * Casting a voice from the Hall with data shaped as `buildVoice` really sends it: the one write carries a verdict for
 * every voice, goes to the round's game with the Voice room's own token, and the store takes it. No route, no provider.
 */
import Database from 'better-sqlite3';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import HallApp from '@/components/floor/hall/HallApp';
import { fixtureSource } from '@/components/floor/data/floorSource';
import { buildDocket, queueOf } from '@/components/floor/hall/docket';
import { tabsOf } from '@/components/floor/hall/queue';
import { hallMemory } from '@/components/floor/hall/hallMemory';
import { floorFixture } from '@/lib/floor/fixtures';
import { floorGame } from '@/lib/floor/read/game';
import { buildVoice } from '@/lib/floor/read/hall/voice';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { createVoiceDb } from '@/lib/voice/voice-db';
import { createCastingDb, submitRound, type SubmittedVerdict } from '@/lib/voice/castingDb';

const NOW = new Date('2026-12-21T12:00:00.000Z');
const G = 'gtai';
let db: Database.Database;
let calls: { url: string; headers: Record<string, string>; body?: { roundId: string; verdicts: SubmittedVerdict[]; note?: string } }[];
let warning: string | null;

beforeAll(() => { Element.prototype.scrollIntoView = Element.prototype.scrollIntoView ?? (() => {}); });
beforeEach(() => {
  db = new Database(':memory:');
  ensureStatusTables(db); createVoiceDb(db); createCastingDb(db);
  calls = []; warning = null;
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string>, ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}) });
    return new Response(JSON.stringify({ success: true, data: init?.method === 'POST' ? { warning } : { token: 'voice-t' } }));
  }));
});
afterEach(() => { cleanup(); hallMemory.forget(); window.sessionStorage.clear(); vi.unstubAllGlobals(); db.close(); });

function seed(status: string, game = G) {
  db.prepare("INSERT INTO voice_cast_rounds (id, gameId, characterId, roundNo, brief, sampleText, model, status, ownerNote, createdAt, closedAt) VALUES ('rd-1', ?, 'kerf', 1, 'brief', 'Hello.', 'm', ?, NULL, 0, NULL)").run(game, status);
  ['A', 'B', 'C'].forEach((l, i) => {
    db.prepare("INSERT INTO voice_voices (id, gameId, characterId, name, providerVoiceId, source, designPrompt, previews, status, createdAt, updatedAt) VALUES (?, ?, 'kerf', ?, NULL, 'designed', 'gravel', '[]', 'candidate', 0, 0)").run(`vo-${i + 1}`, game, `Kerf ${l}`);
    db.prepare("INSERT INTO voice_cast_candidates (voiceId, roundId, label, seed, parentVoiceId, verdict, note, verdictAt) VALUES (?, 'rd-1', ?, NULL, NULL, 'pending', NULL, NULL)").run(`vo-${i + 1}`, `Kerf ${l}`);
  });
}

async function open(game = G) {
  const g = floorGame(game, { db, now: NOW, root: null, snapshot: null });
  if (!g.ok) throw new Error('no game');
  const hall = { ...floorFixture('rtai').hall, gameId: game, decisions: [], explorations: [], operations: [], voice: buildVoice(g.data).voice };
  const source = { ...fixtureSource, hall: async () => ({ ok: true as const, data: hall }) };
  const onOpen = vi.fn();
  const view = render(<HallApp source={source} gameId={game} item={{ kind: 'voice', id: `${game}:voice:kerf` }} onSelect={vi.fn()} onExit={vi.fn()} onOpen={onOpen} />);
  await waitFor(() => expect(view.container.querySelector('[data-role="hall-reply-bar"]')).not.toBeNull());
  return view.container;
}
const says = (c: HTMLElement) => c.querySelector('[data-testid="hall-says"]')?.textContent ?? '';
const confirmBtn = (c: HTMLElement) => c.querySelector('[data-testid="hall-confirm"]') as HTMLButtonElement | null;
const click = (c: HTMLElement, label: string) => act(async () => { fireEvent.click(c.querySelector(`[aria-label="${label}"]`)!); });
const posted = () => calls.filter((x) => x.body);
/** The owner plays a voice to its end: the recording's own events and ranges, no sound. */
const hear = (c: HTMLElement, ...ids: string[]) => {
  for (const id of ids) {
    const audio = c.querySelector(`[data-sample="${id}"] audio`)!;
    Object.defineProperty(audio, 'duration', { configurable: true, value: 10 });
    Object.defineProperty(audio, 'played', { configurable: true, value: { length: 1, start: () => 0, end: () => 10 } });
    fireEvent.ended(audio);
  }
};
const castBtn = (c: HTMLElement, name: string) => c.querySelector(`[aria-label="Cast ${name}"]`) as HTMLButtonElement;

it('one cast: the unmarked voices are said and sent as declined, to the round\'s game, and the store takes it', async () => {
  seed('open');
  const c = await open();
  expect(says(c)).toContain('3 voices still open');
  expect(confirmBtn(c)!.disabled).toBe(true);
  act(() => { hear(c, 'vo-1', 'vo-2'); });
  await click(c, 'Cast Kerf A');
  await click(c, 'Cast Kerf B'); // only one is cast
  expect(c.querySelector('[aria-label="Cast Kerf A"]')?.getAttribute('aria-pressed')).toBe('false');
  expect(says(c)).toBe('Enter casts "Kerf B" for Kerf and closes round 1. The 2 voices you did not mark are sent as declined. Casting also saves the voice at the voice provider.');
  warning = 'cast recorded, but saving it as a provider voice failed';
  await act(async () => { fireEvent.click(confirmBtn(c)!); });
  await waitFor(() => expect(c.querySelector('[role="alert"]')?.textContent).toContain('saving it as a provider voice failed'));
  expect(calls[0].url).toBe('/api/games/gtai/voice/gate');
  expect(posted()).toHaveLength(1);
  expect(posted()[0].url).toBe('/api/games/gtai/voice/casting/submit');
  expect(posted()[0].headers['x-voice-gate']).toBe('voice-t');
  const body = posted()[0].body!;
  expect(body.verdicts.map((v) => `${v.voiceId}:${v.verdict}`).sort()).toEqual(['vo-1:decline', 'vo-2:cast', 'vo-3:decline']);
  expect(submitRound(db, body.roundId, body.verdicts, body.note ?? null).ok).toBe(true);
});

it('nobody cast: every voice is marked first, and the notes go with the round', async () => {
  seed('open');
  const c = await open();
  await click(c, 'Iterate Kerf A');
  await click(c, 'Decline Kerf B');
  expect(says(c)).toContain('1 voice still open');
  await click(c, 'Decline Kerf C');
  expect(says(c)).toBe('Enter closes round 1 with nobody cast: 1 to iterate, 2 declined. A note for the next round helps.');
  await act(async () => { fireEvent.click(c.querySelector('[data-option="vo-1"] button[aria-expanded="false"]:not([aria-label])')!); });
  fireEvent.change(c.querySelector('[aria-label="Note on Kerf A"]')!, { target: { value: 'Slower' } });
  const bar = c.querySelector('[data-role="hall-reply-bar"] textarea')!;
  act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'n', bubbles: true })); });
  expect(document.activeElement).toBe(bar); // not the note on a voice above it
  fireEvent.change(bar, { target: { value: 'More gravel' } });
  await act(async () => { fireEvent.click(confirmBtn(c)!); });
  await waitFor(() => expect(posted()).toHaveLength(1));
  const body = posted()[0].body!;
  expect(body.note).toBe('More gravel');
  expect(body.verdicts.find((v) => v.voiceId === 'vo-1')).toEqual({ voiceId: 'vo-1', verdict: 'iterate', note: 'Slower' });
  expect(submitRound(db, body.roundId, body.verdicts, body.note ?? null).ok).toBe(true);
});

it('a closed round says why and offers no Confirm', async () => {
  seed('closed');
  const c = await open();
  expect(says(c)).toBe('Round 1 is closed, so there is nothing to send.');
  expect(confirmBtn(c)).toBeNull();
  expect(c.querySelector('[aria-label="Cast Kerf A"]')).toBeNull();
});

it('a game whose voices cannot be written says so', async () => {
  seed('open', 'pof');
  const c = await open('pof');
  expect(says(c)).toContain('cannot write the voices of this game');
  expect(confirmBtn(c)).toBeNull();
});

it('the Character file link works with the live reader\'s l1.id', async () => {
  seed('open');
  const g = floorGame(G, { db, now: NOW, root: null, snapshot: null });
  if (!g.ok) throw new Error('no game');
  const voice = buildVoice(g.data).voice.map((v) => ({ ...v, l1: { node: 'characters', id: 'kerf' } }));
  const source = { ...fixtureSource, hall: async () => ({ ok: true as const, data: { ...floorFixture('rtai').hall, gameId: G, decisions: [], explorations: [], operations: [], voice } }) };
  const onOpen = vi.fn();
  const { container: c } = render(<HallApp source={source} gameId={G} item={{ kind: 'voice', id: `${G}:voice:kerf` }} onSelect={vi.fn()} onExit={vi.fn()} onOpen={onOpen} />);
  await waitFor(() => expect(c.textContent).toContain('Character file'));
  const link = [...c.querySelectorAll('button')].find((b) => b.textContent === 'Character file ')
    ?? [...c.querySelectorAll('button')].find((b) => b.textContent?.startsWith('Character file'))!;
  expect(link.disabled).toBe(false);
  fireEvent.click(link);
  expect(onOpen).toHaveBeenCalledWith('characters', 'character', 'kerf');
});

it('blind listening keeps the name out of the reply bar and its button', async () => {
  seed('open');
  const c = await open();
  act(() => { hear(c, 'vo-2'); });
  await click(c, 'Cast Kerf B');
  await act(async () => { fireEvent.click([...c.querySelectorAll('button')].find((b) => b.textContent?.includes('Blind listen'))!); });
  const bar = () => c.querySelector('[data-role="hall-reply-bar"]')!.textContent ?? '';
  expect(bar()).not.toContain('Kerf B');
  expect(confirmBtn(c)!.textContent).toContain('Cast Take R1 · 2');
  expect(says(c)).toContain('Enter casts "Take R1 · 2" for Kerf');
  await act(async () => { fireEvent.click([...c.querySelectorAll('button')].find((b) => b.textContent?.includes('Reveal names'))!); });
  expect(confirmBtn(c)!.textContent).toContain('Cast Kerf B');
});

it('an open round on a character who already has a voice waits for the owner, and says who is cast', async () => {
  seed('open');
  db.prepare("INSERT INTO voice_voices (id, gameId, characterId, name, providerVoiceId, source, designPrompt, previews, status, createdAt, updatedAt) VALUES ('old', ?, 'kerf', 'Old Kerf', NULL, 'designed', 'calm', '[]', 'cast', 0, 0)").run(G);
  const g = floorGame(G, { db, now: NOW, root: null, snapshot: null });
  if (!g.ok) throw new Error('no game');
  const d = buildDocket({ ...floorFixture('rtai').hall, gameId: G, decisions: [], explorations: [], operations: [], voice: buildVoice(g.data).voice }, null);
  const e = d.byId.get(`${G}:voice:kerf`)!;
  expect(e).toMatchObject({ waiting: true, state: 'Your verdicts', sub: 'Cast: Old Kerf · Round 1 · 3 voices to judge' });
  expect(queueOf(d, new Set()).map((x) => x.id)).toEqual([e.id]);
  expect(tabsOf(d, new Set()).find((t) => t.id === 'queue')?.count).toBe(1);
  const c = await open();
  expect(c.querySelector('[data-testid="hall-cast-meanwhile"]')?.textContent).toBe('Cast now: Old Kerf. Round 1 waits for your verdicts.');
});

it('asking from the Hall goes to the voice store\'s door with the page token, and says it starts nothing', async () => {
  seed('closed');
  const c = await open();
  const ask = c.querySelector('[data-testid="casting-ask"]')!;
  expect(ask.textContent).toContain('An agent prepares the voices; nothing is generated by this click.');
  fireEvent.change(ask.querySelector('textarea')!, { target: { value: 'More gravel' } });
  const button = [...ask.querySelectorAll('button')].find((b) => b.textContent === 'Ask for voices') as HTMLButtonElement;
  await waitFor(() => expect(button.disabled).toBe(false));
  await act(async () => { fireEvent.click(button); });
  await waitFor(() => expect(posted()).toHaveLength(1));
  expect(posted()[0].url).toBe('/api/games/gtai/voice/casting/request');
  expect(posted()[0].headers['x-voice-gate']).toBe('voice-t');
  expect(posted()[0].body).toEqual({ characterId: 'kerf', direction: 'More gravel' });
});

it('an open round offers no asking', async () => {
  seed('open');
  const c = await open();
  expect(c.querySelector('[data-testid="casting-ask"]')).toBeNull();
});

it('no voice is cast unheard: the button and the P key wait until it was played through, the other verdicts do not', async () => {
  seed('open');
  const c = await open();
  expect(castBtn(c, 'Kerf A').disabled).toBe(true);
  expect(c.querySelector('[data-option="vo-1"]')?.textContent).toContain('Play it through first to cast it');
  expect((c.querySelector('[aria-label="Decline Kerf A"]') as HTMLButtonElement).disabled).toBe(false);
  // P on the voice that is playing, before it has played through.
  const audio = c.querySelector('[data-sample="vo-1"] audio')!;
  act(() => { fireEvent.play(audio); });
  act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', bubbles: true })); });
  expect(c.querySelector('[data-role="hall-notice"]')?.textContent).toContain('Play it through first');
  expect(castBtn(c, 'Kerf A').getAttribute('aria-pressed')).toBe('false');
  act(() => { hear(c, 'vo-1'); });
  expect(castBtn(c, 'Kerf A').disabled).toBe(false);
  expect(castBtn(c, 'Kerf B').disabled).toBe(true);
  act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', bubbles: true })); });
  expect(castBtn(c, 'Kerf A').getAttribute('aria-pressed')).toBe('true');
  expect(posted()).toHaveLength(0);
});
