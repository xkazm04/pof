/**
 * Reviewing a thought in the Hall, drawn from what `buildOperations` really returns (a seeded database): every body
 * sent is checked against the route's schema and, where the store can, applied to the same database.
 */
import Database from 'better-sqlite3';
import { mkdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, waitFor } from '@testing-library/react';
import { ReviewThoughtBodySchema, runParse, type ReviewThoughtBody } from '@pof-std/contracts';
import HallApp from '@/components/floor/hall/HallApp';
import { apiSource, fixtureSource, subscribeFloor } from '@/components/floor/data/floorSource';
import { thoughtView } from '@/components/floor/hall/thoughtModel';
import type { Entry } from '@/components/floor/hall/docket';
import { hallMemory } from '@/components/floor/hall/hallMemory';
import { floorFixture } from '@/lib/floor/fixtures';
import { tracked, unchanged } from '@/lib/floor/read/deps';
import { floorGame } from '@/lib/floor/read/game';
import { buildOperations } from '@/lib/floor/read/hall/operations';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { logWork } from '@/lib/game-status/productionWrites';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { setMeta } from '@/lib/game-status/writes';
import { resumeSessionThought, reviewThought, thoughtProgress } from '@/lib/dispatch/thoughtStore';
import { APPLY_FAILED_MARK } from '@/lib/dispatch/apply';
import { commandsMark } from '@/lib/dispatch/gateCommands';
import { UI_TIMEOUTS } from '@/lib/constants';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const NOW = new Date('2026-12-21T12:00:00.000Z');
const AT = NOW.toISOString();
const G = 'gtai';
const T = 't-0000000a';
let db: Database.Database;
let posts: { url: string; body: unknown }[];
let answer: { status: number; body: unknown };
const heard = vi.fn();
let off = () => {};

beforeAll(() => { Element.prototype.scrollIntoView = Element.prototype.scrollIntoView ?? (() => {}); });
beforeEach(() => {
  db = new Database(':memory:');
  ensureStatusTables(db);
  expect(setMeta(G, { pitch: 'A robot city' }, { db, now: NOW }).ok).toBe(true);
  posts = [];
  answer = { status: 200, body: { success: true, data: { next: 'continue' } } };
  off = subscribeFloor(G, heard);
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    if (init?.method !== 'POST') return new Response(JSON.stringify({ success: true, data: { token: 't' } }));
    posts.push({ url, body: JSON.parse(String(init.body)) });
    return new Response(JSON.stringify(answer.body), { status: answer.status });
  }));
});
afterEach(() => { off(); heard.mockClear(); cleanup(); hallMemory.forget(); vi.unstubAllGlobals(); vi.restoreAllMocks(); db.close(); });

const recipeOf = (gates: string[]) => JSON.stringify({
  format: 'pof.recipe/1', kind: 'character', title: 'A character', room: 'characters',
  parts: [{ id: 'concept', title: 'Concept', gate: 'review', produces: [{ id: 'lore', label: 'Lore', type: 'text' }] }], apply: { gates },
});
interface Part { title: string; state: string; items?: object[]; note?: string }
function seed(state: string, partIndex: number, parts: Part[], reason: string | null = null, gates?: string[]) {
  const run = logWork(G, { title: 'Sir Aldric', state: 'paused', by: 'agent' }, { db, now: NOW });
  if (!run.ok) throw new Error(run.error);
  db.prepare(`INSERT INTO gs_thoughts (game_id, id, kind, text, title, room, state, part_index, reason, branch, work_run_id, fitting, recipe_json, session_id, worktree, turns, created_at, updated_at, ended_at)
    VALUES (?, ?, 'character', 'A turncoat knight who sells the gate', 'Sir Aldric', 'characters', ?, ?, ?, 'thought/t-0000000a', ?, 0, ?, NULL, NULL, 0, ?, ?, NULL)`)
    .run(G, T, state, partIndex, reason, run.data.id, gates ? recipeOf(gates) : null, AT, AT);
  const put = db.prepare(`INSERT INTO gs_thought_parts (game_id, thought_id, idx, part_id, title, gate, state, items_json, note, updated_at)
    VALUES (?, ?, ?, ?, ?, 'review', ?, ?, ?, ?)`);
  parts.forEach((p, i) => put.run(G, T, i, `part-${i}`, p.title, p.state, JSON.stringify(p.items ?? []), p.note ?? null, AT));
}

function operations(root: string | null = null) {
  const g = floorGame(G, { db, now: NOW, root, snapshot: buildSnapshot(G, NOW, { db }) });
  if (!g.ok) throw new Error('no game');
  return buildOperations(g.data).operations;
}
const sent = () => operations().find((o) => o.id.endsWith(T)) as unknown as Record<string, unknown> & { parts: Record<string, unknown>[] };

/** The Hall as one read of the database gives it. */
function hallSource() {
  const hall = { ...floorFixture('rtai').hall, gameId: G, decisions: [], explorations: [], voice: [], operations: operations() };
  return { ...fixtureSource, hall: vi.fn(async () => ({ ok: true as const, data: hall })) };
}
const app = (source: ReturnType<typeof hallSource>) => <HallApp source={source} gameId={G} item={{ kind: 'operation', id: `${G}:thought:${T}` }} onSelect={vi.fn()} onExit={vi.fn()} onOpen={vi.fn()} />;

/**
 * The bar is on the page before the Hall's keys are listening (they attach in an effect), so a test that presses a
 * key waits for the listener, not for the bar: under load the press was otherwise made to nobody.
 */
async function ready(view: ReturnType<typeof render>, listener: ReturnType<typeof vi.spyOn>) {
  await waitFor(() => expect(listener).toHaveBeenCalledWith('keydown', expect.any(Function)));
  await waitFor(() => expect(view.container.querySelector('[data-testid="hall-confirm"]')).not.toBeNull());
  return view.container;
}
async function open() {
  const listener = vi.spyOn(window, 'addEventListener');
  return ready(render(app(hallSource())), listener);
}
const key = (k: string) => act(async () => { window.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); });
const confirmBtn = (c: HTMLElement) => c.querySelector('[data-testid="hall-confirm"]') as HTMLButtonElement;
const says = (c: HTMLElement) => c.querySelector('[data-testid="hall-says"]')?.textContent ?? '';
const press = (c: HTMLElement) => act(async () => { fireEvent.click(confirmBtn(c)); });
const mode = (c: HTMLElement, value: string) => act(async () => { fireEvent.change(c.querySelector('select[aria-label="Response type"]') as HTMLSelectElement, { target: { value } }); });
const write = (c: HTMLElement, value: string) => act(async () => { fireEvent.change(c.querySelector('[data-role="hall-reply-bar"] textarea') as HTMLTextAreaElement, { target: { value } }); });
function body(i = 0): ReviewThoughtBody {
  const r = runParse(ReviewThoughtBodySchema, posts[i].body);
  if (!r.ok) throw new Error('the route would refuse this body');
  return r.value;
}

const ITEMS = [
  { id: 'lore', label: 'Lore idea', type: 'text', text: '**Sold** the east gate.' },
  { id: 'voice', label: 'Voice line', type: 'audio', audio: 'art/line.mp3' },
  { id: 'art', label: 'Art concept', type: 'image', variants: [{ id: 'a', label: 'Tabard', image: { path: 'art/a.png' } }, { id: 'b', label: 'Hood' }] },
  { id: 'pack', label: 'Files', type: 'file', files: ['game/aldric.tscn'] },
];
const reviewing = () => seed('review', 0, [{ title: 'Concept', state: 'review', items: ITEMS }, { title: 'Package', state: 'todo' }]);

it('sends the items of the part under review and nothing of the others', () => {
  seed('review', 1, [
    { title: 'Concept', state: 'approved', items: [{ id: 'lore', label: 'Lore', type: 'text', text: 'x'.repeat(5000) }] },
    { title: 'Package', state: 'review', items: ITEMS },
  ]);
  const op = sent();
  expect(op).toMatchObject({ subKind: 'character', partIndex: 1, worker: 'poof', branch: 'thought/t-0000000a', updatedAt: AT, canSendBack: false });
  expect(op.parts[0].items).toBeUndefined();
  expect(op.parts[1].items).toHaveLength(4);
  expect(JSON.stringify(op)).not.toContain('xxxxxxxxxx');
});

it('shows the owner\'s words and the items, and approving waits for the pick', async () => {
  reviewing();
  const c = await open();
  expect(c.textContent).toContain('A turncoat knight who sells the gate');
  expect(c.textContent).toContain("Worked by Poof's agent");
  expect(c.querySelector('[data-item="lore"] strong')?.textContent).toBe('Sold');
  expect(c.textContent).toContain('game/aldric.tscn');
  expect(c.querySelector('[data-option="art/a"] img')?.getAttribute('src')).toBe(`/api/games/gtai/thoughts/${T}/file?path=art%2Fa.png`);
  expect(says(c)).toContain('Pick a variant first for: Art concept');
  expect(confirmBtn(c).disabled).toBe(true);

  await key('2');
  expect(says(c)).toContain('Enter picks "Hood" for Art concept');
  answer = { status: 200, body: { success: true, data: { next: 'wait' } } };
  await key('Enter');
  await waitFor(() => expect(posts).toHaveLength(1));
  expect(posts[0].url).toBe(`/api/games/gtai/thoughts/${T}/review`);
  expect(body()).toEqual({ action: 'pick', partIndex: 0, itemId: 'art', variantId: 'b' });
  expect(reviewThought(G, T, body(), { db }).ok).toBe(true);
});

it('once picked, Enter approves the part the owner saw', async () => {
  seed('review', 0, [{ title: 'Concept', state: 'review', items: [{ ...ITEMS[2], picked: 'b' }] }, { title: 'Package', state: 'todo' }]);
  const c = await open();
  expect(says(c)).toBe('Enter approves "Concept". Poof\'s agent starts "Package" next.');
  await press(c);
  await waitFor(() => expect(posts).toHaveLength(1));
  expect(body()).toEqual({ action: 'approve', partIndex: 0 });
  expect(reviewThought(G, T, body(), { db }).ok).toBe(true);
});

it('a send-back needs a note, and a run that did not start is said', async () => {
  reviewing();
  const c = await open();
  await mode(c, 'own');
  expect(confirmBtn(c).disabled).toBe(true);
  expect(says(c)).toContain('needs a note');
  await write(c, 'Make him older');
  answer = { status: 200, body: { success: true, data: { next: 'continue', runner: 'a turn is already running' } } };
  await press(c);
  await waitFor(() => expect(c.querySelector('[role="alert"]')?.textContent).toBe('Sent back, but the run did not start: a turn is already running'));
  expect(body()).toEqual({ action: 'send-back', partIndex: 0, note: 'Make him older' });
  expect(reviewThought(G, T, body(), { db }).ok).toBe(true);
});

it('a thought stuck in apply can be sent back, with the failure kept apart from the owner\'s note', async () => {
  const reason = 'gate `npm test` failed: 2 tests. Resume runs the checks again, or send the last part back with a note';
  seed('stuck', 0, [{ title: 'Final', state: 'approved', items: [ITEMS[0]], note: `Darker\n\n${APPLY_FAILED_MARK} old failure` }], reason);
  const op = sent();
  expect(op.canSendBack).toBe(true);
  expect(op.parts[0]).toMatchObject({ note: 'Darker', applyFailed: 'old failure' });
  const c = await open();
  expect(c.textContent).toContain('Applying the approved work failed');
  expect(c.textContent).not.toContain('[Poof]');
  expect(confirmBtn(c).textContent).toContain('Resume');
  await mode(c, 'own');
  await write(c, 'Fix the test');
  await press(c);
  await waitFor(() => expect(posts).toHaveLength(1));
  expect(body()).toEqual({ action: 'send-back', partIndex: 0, note: 'Fix the test' });
  expect(reviewThought(G, T, body(), { db }).ok).toBe(true);
});

it('a stuck thought whose reason a send-back does not help offers Resume and Cancel only', async () => {
  seed('stuck', 0, [{ title: 'Concept', state: 'running' }], 'turn budget reached');
  const c = await open();
  expect([...c.querySelectorAll('select[aria-label="Response type"] option')].map((o) => o.textContent)).toEqual(['Resume', 'Cancel thought']);
  expect(c.querySelector('[data-role="hall-reply-bar"] textarea')).toBeNull();
  await press(c);
  await waitFor(() => expect(posts).toHaveLength(1));
  expect(posts[0]).toEqual({ url: `/api/games/gtai/thoughts/${T}/resume`, body: {} });
});

it('cancelling a running thought takes two presses, and a double click is one', async () => {
  seed('running', 0, [{ title: 'Concept', state: 'running' }]);
  let now = NOW.getTime();
  vi.spyOn(Date, 'now').mockImplementation(() => now);
  const c = await open();
  expect(says(c)).toContain('Nothing waits for you');
  await mode(c, 'park');
  expect(says(c)).toContain('ends the thought for good');
  await press(c);
  expect(confirmBtn(c).textContent).toContain('Cancel it for good');
  await press(c);
  expect(posts).toHaveLength(0);
  now += UI_TIMEOUTS.arrivalGuard + 1;
  await press(c);
  await waitFor(() => expect(posts).toHaveLength(1));
  expect(posts[0].url).toBe(`/api/games/gtai/thoughts/${T}/cancel`);
});

it('a refusal because the part changed is told and the game is read again', async () => {
  seed('review', 0, [{ title: 'Concept', state: 'review', items: [ITEMS[0]] }]);
  const c = await open();
  await apiSource.theme(G); // the session holds something of the game
  answer = { status: 409, body: { success: false, error: 'part 0 is not waiting for your review' } };
  await press(c);
  await waitFor(() => expect(c.textContent).toContain('Poof refused it, and the page is read again. part 0 is not waiting for your review'));
  expect(heard).toHaveBeenCalled();
});

it('a note written for an earlier part is not sent to the next one unread', async () => {
  seed('review', 1, [{ title: 'Concept', state: 'approved' }, { title: 'Package', state: 'review', items: [ITEMS[0]] }]);
  hallMemory.change(G, (k) => ({ ...k, drafts: { [`${G}:thought:${T}`]: { round: 0, pick: '', note: 'Older', mode: 'own', marks: {}, notes: {}, hold: '', blind: false, link: false, speed: 1 } } }));
  const c = await open();
  expect(confirmBtn(c).textContent).toContain('Use it for this part');
  await press(c);
  expect(posts).toHaveLength(0);
  expect(confirmBtn(c).textContent).toContain('Send back');
});

it('a session thought says who works it and that the item is unread', async () => {
  seed('running', 0, [{ title: 'Concept', state: 'running' }]);
  db.prepare("UPDATE gs_thoughts SET worker = 'session'").run();
  db.prepare("INSERT INTO gs_inbox (game_id, id, kind, payload_json, state, created_at, expires_at) VALUES (?, 'ib-1', 'thought', ?, 'pending', ?, ?)")
    .run(G, JSON.stringify({ thoughtId: T, event: 'sent', applied: 'Sent' }), AT, '2026-12-28T12:00:00.000Z');
  const c = await open();
  expect(c.textContent).toContain('Worked by your own session');
  expect(c.textContent).toContain('Sent to your session; it has not read it yet.');
  expect(says(c)).toContain('Your session has not read it yet.');
});

const nowSays = (c: HTMLElement) => c.querySelector('[data-role="hall-thought-now"]')?.textContent ?? '';
/** The part began and the thought's run last said something this many minutes ago. */
function worked(part: number, run: number, note: string) {
  const now = Date.now(); // read once: a change of part stamps both rows with one time
  const minutesAgo = (n: number) => new Date(now - n * 60_000).toISOString();
  db.prepare('UPDATE gs_thought_parts SET updated_at = ?').run(minutesAgo(part));
  db.prepare('UPDATE gs_work SET note = ?, updated_at = ?').run(note, minutesAgo(run));
}

it('a thought being worked says for how long, and what its agent reported last', async () => {
  seed('running', 0, [{ title: 'Concept', state: 'running' }]);
  worked(125, 125, 'Working on: Concept');
  let c = await open();
  expect(nowSays(c)).toBe("NowConcept has been worked on for 2 h 5 min.No word from Poof's agent yet.");
  cleanup();
  worked(125, 12, 'Two of three pictures are done');
  c = await open();
  expect(nowSays(c)).toBe('NowConcept has been worked on for 2 h 5 min.Two of three pictures are done12 min ago');
  cleanup();
  db.prepare("UPDATE gs_thoughts SET state = 'applying'").run();
  worked(3000, 4, 'Applying: Sir Aldric');
  c = await open();
  expect(nowSays(c)).toBe('NowThe checks and the merge have been running for 4 min.');
  cleanup();
  db.prepare("UPDATE gs_thoughts SET state = 'stuck'").run();
  expect(sent().now).toBeUndefined();
});

it('a session that works without having acked its message is not called unread, and can be told again', async () => {
  seed('running', 0, [{ title: 'Concept', state: 'running' }]);
  db.prepare("UPDATE gs_thoughts SET worker = 'session'").run();
  db.prepare("INSERT INTO gs_inbox (game_id, id, kind, payload_json, state, created_at, expires_at) VALUES (?, 'ib-1', 'thought', ?, 'pending', ?, ?)")
    .run(G, JSON.stringify({ thoughtId: T, event: 'sent', applied: 'Sent' }), AT, '2026-12-28T12:00:00.000Z');
  expect(sent()).toMatchObject({ unread: true });
  expect(sent().now).toBeUndefined();
  expect(thoughtProgress(G, { thoughtId: T, note: 'Lore written' }, { db, now: new Date(NOW.getTime() + 60_000) }).ok).toBe(true);
  expect(sent()).toMatchObject({ tellAgain: true, now: { since: AT, note: 'Lore written' } });
  const c = await open();
  expect(c.textContent).not.toContain('it has not read it yet');
  expect(nowSays(c)).toContain('Lore written');
  expect(resumeSessionThought(G, T, { db, now: new Date(NOW.getTime() + 120_000) }).ok).toBe(true);
  expect(sent()).toMatchObject({ unread: true });
});

it('a session thought whose messages were all read can be told again, and does not wait for the owner', async () => {
  seed('running', 0, [{ title: 'Concept', state: 'running' }]);
  db.prepare("UPDATE gs_thoughts SET worker = 'session'").run();
  expect(sent()).toMatchObject({ needs: 'none', tellAgain: true });
  const c = await open();
  expect(c.querySelector('[data-role="hall-section-bar"]')?.textContent).toContain('For you0');
  expect([...c.querySelectorAll('select[aria-label="Response type"] option')].map((o) => o.textContent)).toEqual(['Wait', 'Tell my session again', 'Cancel thought']);
  await mode(c, 'ask');
  expect(says(c)).toBe('Enter only sends the message to your session again. Nothing else changes.');
  await press(c);
  await waitFor(() => expect(c.textContent).toContain('Sent to your session again'));
  expect(posts[0]).toEqual({ url: `/api/games/gtai/thoughts/${T}/resume`, body: {} });
  expect(resumeSessionThought(G, T, { db }).ok).toBe(true);
  // Now a message waits unread: it is not offered twice, and the page says so.
  expect(sent()).toMatchObject({ unread: true });
  expect(sent().tellAgain).toBeUndefined();
});

it('a pick not yet sent stays through a re-read of the Hall and a look away', async () => {
  reviewing();
  const listener = vi.spyOn(window, 'addEventListener');
  const view = render(app(hallSource()));
  await ready(view, listener);
  await key('2');
  const again = hallSource();
  await act(async () => { view.rerender(app(again)); });
  await waitFor(() => expect(again.hall).toHaveBeenCalled());
  expect(says(view.container)).toContain('Enter picks "Hood"');
  view.unmount();
  expect(says(await open())).toContain('Enter picks "Hood"');
});

it('a picture or sound made again under its old name gets a new address, and a pick leaves it alone', () => {
  reviewing();
  const root = makeTempDir('pof-test-hall-again-');
  mkdirSync(join(root, 'art'));
  const put = (what: string) => { for (const n of ['a.png', 'line.mp3']) writeFileSync(join(root, 'art', n), what); };
  put('first');
  const read = tracked(() => operations(root));
  const addresses = (ops: ReturnType<typeof operations>) => {
    const view = thoughtView({ id: `${G}:thought:${T}`, op: ops.find((o) => o.id.endsWith(T)) } as unknown as Entry);
    const items = view.parts[0].items;
    return [items.find((i) => i.id === 'voice')?.audio, items.find((i) => i.id === 'art')?.choices[0].image];
  };
  const first = addresses(read.value);
  expect(first).toEqual([expect.stringMatching(/path=art%2Fline\.mp3&v=[\d.]+$/), expect.stringMatching(/path=art%2Fa\.png&v=[\d.]+$/)]);
  expect(reviewThought(G, T, { action: 'pick', partIndex: 0, itemId: 'art', variantId: 'a' }, { db, now: NOW }).ok).toBe(true);
  expect(addresses(operations(root))).toEqual(first);

  put('made again');
  expect(unchanged(read.deps)).toBe(false); // or the Hall would keep its earlier answer
  const again = addresses(operations(root));
  expect(again[0]).not.toBe(first[0]);
  expect(again[1]).not.toBe(first[1]);
});

it('a picture whose file does not come says so instead of a broken image', async () => {
  reviewing();
  const c = await open();
  await act(async () => { fireEvent.error(c.querySelector('[data-option="art/a"] img') as HTMLImageElement); });
  expect(c.querySelector('[data-option="art/a"] img')).toBeNull();
  expect(c.querySelector('[data-option="art/a"]')?.textContent).toContain('Its picture cannot be shown here.');
});

it('a picture named by asset is drawn from the game, and one Poof does not hold says so', async () => {
  seed('review', 0, [{ title: 'Concept', state: 'review', items: [
    { id: 'art', label: 'Art concept', type: 'image', image: { asset: 'gone' } },
    { id: 'alt', label: 'Variants', type: 'image', variants: [{ id: 'a', label: 'Tabard', image: { asset: 'sheet' } }, { id: 'b', label: 'Hood' }] },
  ] }]);
  const root = makeTempDir('pof-test-hall-asset-');
  writeFileSync(join(root, 'sheet.png'), 'png');
  db.prepare("INSERT INTO gs_assets (game_id, id, name, path) VALUES (?, 'sheet', 'Sheet', 'sheet.png')").run(G);
  const g = floorGame(G, { db, now: NOW, root, snapshot: buildSnapshot(G, NOW, { db }) });
  if (!g.ok) throw new Error('no game');
  const op = buildOperations(g.data).operations.find((o) => o.id.endsWith(T)) as unknown as { parts: { items: Record<string, unknown>[] }[] };
  unlinkSync(join(root, 'sheet.png'));
  rmdirSync(root);
  const [art, alt] = op.parts[0].items;
  expect(art).toMatchObject({ noPicture: true });
  expect((alt.variants as object[])[0]).toMatchObject({ gameImage: 'sheet.png' });
  const c = await open(); // read without the game folder: neither picture is served
  expect(c.querySelector('[data-item="art"]')?.textContent).toContain('Its picture cannot be shown here.');
});

const commandsOf = (c: HTMLElement) => [...c.querySelectorAll('[data-role="hall-commands"] li')].map((li) => li.textContent);

it('shows every command in full before the last approval, hidden characters written out, and sends their fingerprint', async () => {
  const long = `npm run lint -- ${'x'.repeat(200)}`;
  const gates = [long, 'echo safe\u202e; rm\u00a0-x\nnext'];
  seed('review', 0, [{ title: 'Concept', state: 'review', items: [ITEMS[0]] }], null, gates);
  const c = await open();
  expect(commandsOf(c)).toEqual([long, 'echo safe\u27e8U+202E\u27e9; rm\u27e8U+00A0\u27e9-x\u27e8U+000A\u27e9next']);
  expect(c.textContent).toContain("on this computer, in the thought's own copy of the game, after you approve.");
  expect(c.textContent).toContain('merged into the branch main.');
  await press(c);
  await waitFor(() => expect(posts).toHaveLength(1));
  expect(posts[0].body).toEqual({ action: 'approve', partIndex: 0, commandsSeen: commandsMark(gates) });
});

it('a resume into the checks shows them and sends their fingerprint; a part still being made shows none', async () => {
  seed('stuck', 0, [{ title: 'Final', state: 'approved' }], 'gate `npm test` exited 1', ['npm test']);
  const c = await open();
  expect(commandsOf(c)).toEqual(['npm test']);
  expect(c.textContent).toContain('after you press Resume.');
  await press(c);
  await waitFor(() => expect(posts).toHaveLength(1));
  expect(posts[0].body).toEqual({ commandsSeen: commandsMark(['npm test']) });
  db.prepare("UPDATE gs_thought_parts SET state = 'running'").run();
  expect(sent().runs).toBeUndefined();
});

it('says so when the recipe names no commands', async () => {
  seed('review', 0, [{ title: 'Concept', state: 'review', items: [ITEMS[0]] }], null, []);
  const c = await open();
  expect(c.querySelector('[data-role="hall-commands"]')?.textContent).toContain('names no commands: nothing is run after you approve.');
});
