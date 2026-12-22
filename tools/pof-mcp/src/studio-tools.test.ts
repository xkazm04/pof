import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { STUDIO_TOOLS, STUDIO_VIEWS, STUDIO_SPANS, STUDIO_SLUG, INBOX_SLUG } from './tools/studio.js';
import { TOOLS, groupOf } from './tools/index.js';
import type { ToolDef } from './tools/shared.js';
import { PofApiError, type PofClient } from './pofClient.js';

/**
 * The studio family over a mocked PofClient: each tool's method, path and body, the inbox default, path-safe ids,
 * a refusal surfaced as an error carrying the app's code and reason, and the one-authority guard that keeps the
 * mirrored vocabulary equal to `src/lib/studio/studioTypes.ts`.
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** <repo>/tools/pof-mcp/{src,dist}/… → <repo>. */
const REPO = path.resolve(HERE, '..', '..', '..');
const STUDIO_TYPES = path.join(REPO, 'src', 'lib', 'studio', 'studioTypes.ts');

function tool(name: string): ToolDef {
  const t = STUDIO_TOOLS.find((x) => x.name === name);
  assert.ok(t, `tool ${name} not registered`);
  return t!;
}

interface Call { method: 'get' | 'post'; path: string; body?: unknown }

function mock(answer: (call: Call) => unknown = () => ({ ok: true })) {
  const calls: Call[] = [];
  const pof = {
    get: async (p: string) => { const c: Call = { method: 'get', path: p }; calls.push(c); return answer(c); },
    post: async (p: string, body: unknown) => { const c: Call = { method: 'post', path: p, body }; calls.push(c); return answer(c); },
  } as unknown as PofClient;
  return { pof, calls };
}

// ── one authority ────────────────────────────────────────────────────────────────────────────────────────────

/** The text of the `export const NAME = [ ... ]` array literal in studioTypes.ts, as a list of literals. */
function appArray(src: string, name: string): string[] {
  const m = src.match(new RegExp(`export const ${name} = \\[([\\s\\S]*?)\\]`));
  assert.ok(m, `${name} not found in studioTypes.ts — the one-authority guard cannot read it`);
  return m![1].split(',').map((s) => s.trim().replace(/^'|'$/g, '')).filter((s) => s.length > 0);
}

test('the mirrored view list, spans, slug rule and inbox equal src/lib/studio/studioTypes.ts', () => {
  assert.ok(fs.existsSync(STUDIO_TYPES), `cannot find ${STUDIO_TYPES} — the guard is worthless without the app's contract`);
  const src = fs.readFileSync(STUDIO_TYPES, 'utf8');
  assert.deepEqual([...STUDIO_VIEWS], appArray(src, 'STUDIO_VIEWS'), 'STUDIO_VIEWS drifted: update tools/pof-mcp/src/tools/studio.ts from studioTypes.ts');
  assert.deepEqual(STUDIO_SPANS.map(String), appArray(src, 'STUDIO_SPANS'), 'STUDIO_SPANS drifted');
  assert.ok(src.includes(`export const STUDIO_SLUG = ${STUDIO_SLUG.toString()};`), 'STUDIO_SLUG drifted');
  assert.ok(src.includes(`export const INBOX_SLUG = '${INBOX_SLUG}';`), 'INBOX_SLUG drifted');
  for (const leaf of ['board', 'cards', 'asks', 'ready']) {
    assert.ok(src.includes(`\`/api/studio/\${g}/threads/\${s}/${leaf}\``), `studioUrls.${leaf} drifted`);
  }
});

test('the show tool advertises exactly the mirrored views as its enum', () => {
  const schema = tool('pof_studio_show').inputSchema as { properties: { view: { enum: string[] }; span: { enum: number[] } } };
  assert.deepEqual(schema.properties.view.enum, [...STUDIO_VIEWS]);
  assert.deepEqual(schema.properties.span.enum, [...STUDIO_SPANS]);
});

// ── registration & annotations ───────────────────────────────────────────────────────────────────────────────

test('the five studio tools are registered in the studio group with honest annotations', () => {
  for (const n of ['pof_studio_show', 'pof_studio_ask', 'pof_studio_ready', 'pof_studio_board', 'pof_game_where']) {
    assert.ok(TOOLS.some((t) => t.name === n), `${n} missing from TOOLS`);
    assert.equal(groupOf(n), 'studio');
  }
  for (const n of ['pof_studio_show', 'pof_studio_ask', 'pof_studio_ready']) {
    assert.equal(tool(n).annotations.readOnlyHint, false, `${n} writes`);
    assert.equal(tool(n).annotations.idempotentHint, false, `${n} applies a new op every call`);
    assert.equal(tool(n).example, undefined, 'a write tool carries no static example');
  }
  assert.equal(tool('pof_studio_board').annotations.readOnlyHint, true);
  assert.equal(tool('pof_game_where').annotations.readOnlyHint, true);
  assert.deepEqual(tool('pof_game_where').example?.args, { game: 'gtai' });
});

// ── requests ────────────────────────────────────────────────────────────────────────────────────────────────

test('pof_studio_show POSTs the StudioShowRequest to the thread\'s cards route, omitting absent keys', async () => {
  const { pof, calls } = mock();
  await tool('pof_studio_show').handler({
    game: 'gtai', thread: 'boss-arena', view: 'night-page', params: { night: 'n39', lane: 'bossart' },
    title: 'Boss art night', span: 6,
  }, pof);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].method, 'post');
  assert.equal(calls[0].path, '/api/studio/gtai/threads/boss-arena/cards');
  assert.deepEqual(calls[0].body, { view: 'night-page', params: { night: 'n39', lane: 'bossart' }, title: 'Boss art night', span: 6 });
});

test('pof_studio_show forwards focus on an existing card', async () => {
  const { pof, calls } = mock();
  await tool('pof_studio_show').handler({ game: 'gtai', view: 'where', params: {}, focus: { cardId: 'c7', kind: 'highlight' } }, pof);
  assert.deepEqual(calls[0].body, { view: 'where', params: {}, focus: { cardId: 'c7', kind: 'highlight' } });
});

test('an omitted thread lands in the inbox thread, for every thread-scoped tool', async () => {
  const { pof, calls } = mock();
  await tool('pof_studio_show').handler({ game: 'gtai', view: 'lanes', params: {} }, pof);
  await tool('pof_studio_ask').handler({ game: 'gtai', question: 'q', options: [] }, pof);
  await tool('pof_studio_ready').handler({ game: 'gtai', verdict: 'v', got: [], weak: [], calls: [] }, pof);
  await tool('pof_studio_board').handler({ game: 'gtai' }, pof);
  assert.deepEqual(calls.map((c) => `${c.method} ${c.path}`), [
    'post /api/studio/gtai/threads/inbox/cards',
    'post /api/studio/gtai/threads/inbox/asks',
    'post /api/studio/gtai/threads/inbox/ready',
    'get /api/studio/gtai/threads/inbox/board',
  ]);
});

test('pof_studio_ask POSTs the StudioAskRequest and says not to wait for the answer', async () => {
  const { pof, calls } = mock(() => ({ ok: true, askId: 'studio-boss-arena-1' }));
  const options = [
    { key: 'A', label: 'Rust palette', tradeoff: 'reads warm, clashes with the night sky' },
    { key: 'B', label: 'Slate palette', tradeoff: 'cold, matches the city', media: ['art/b.png'] },
  ];
  const out = await tool('pof_studio_ask').handler({ game: 'gtai', thread: 'boss-arena', question: 'Which palette?', options, default: 'B' }, pof) as { askId: string; note: string };
  assert.equal(calls[0].path, '/api/studio/gtai/threads/boss-arena/asks');
  assert.deepEqual(calls[0].body, { question: 'Which palette?', options, default: 'B' });
  assert.equal(out.askId, 'studio-boss-arena-1', 'the app\'s answer is passed through');
  assert.match(out.note, /next turn/);
  assert.match(out.note, /Do not wait or poll/);
});

test('pof_studio_ready POSTs the StudioReadyRequest to the ready route', async () => {
  const { pof, calls } = mock();
  const args = {
    game: 'gtai', thread: 'boss-arena', verdict: 'Arena blocked out, boss unpolished',
    got: ['arena layout'], weak: ['boss telegraphs'], calls: [{ question: 'Keep the pit?', recommendation: 'yes' }],
    media: ['shots/arena.png'],
  };
  const out = await tool('pof_studio_ready').handler(args, pof) as { note: string };
  assert.equal(calls[0].path, '/api/studio/gtai/threads/boss-arena/ready');
  assert.deepEqual(calls[0].body, { verdict: args.verdict, got: args.got, weak: args.weak, calls: args.calls, media: args.media });
  assert.match(out.note, /director merges/);
});

test('pof_studio_board GETs the board and passes the cards (with ids) and ops through', async () => {
  const board = { gameId: 'gtai', slug: 'boss-arena', readAt: 't', cards: [{ id: 'c1', view: 'where' }], ops: [{ id: 3, kind: 'show', line: 'Showing where it stands.' }] };
  const { pof, calls } = mock(() => board);
  const out = await tool('pof_studio_board').handler({ game: 'gtai', thread: 'boss-arena' }, pof);
  assert.equal(calls[0].method, 'get');
  assert.equal(calls[0].path, '/api/studio/gtai/threads/boss-arena/board');
  assert.deepEqual(out, board);
});

test('a game id is judged by one rule in every tool that takes one', async () => {
  const long = `g${'a'.repeat(49)}`;
  const { pof, calls } = mock();
  await tool('pof_game_where').handler({ game: long }, pof);
  assert.equal(calls[0].path, `/api/games/${long}/where`, 'a registered id of 50 characters was refused');
  for (const t of TOOLS) {
    const { properties } = t.inputSchema as { properties: Record<string, unknown> };
    const key = 'gameId' in properties ? 'gameId' : 'game' in properties ? 'game' : null;
    if (!key) continue;
    for (const bad of ['x', '../up', 'Big', `g${'a'.repeat(63)}`]) {
      await assert.rejects(async () => t.handler({ ...t.example?.args, [key]: bad }, pof), /2-63 chars/, `${t.name} ${bad}`);
    }
  }
});

test('pof_game_where GETs the game\'s where route', async () => {
  const { pof, calls } = mock(() => ({ gameId: 'gtai', problems: [] }));
  await tool('pof_game_where').handler({ game: 'gtai' }, pof);
  assert.deepEqual(calls, [{ method: 'get', path: '/api/games/gtai/where' }]);
});

// ── refusals and path safety ────────────────────────────────────────────────────────────────────────────────

test('a refusal returned as data surfaces as an error carrying the app\'s code and reason', async () => {
  const { pof } = mock(() => ({ ok: false, refusal: 'figure-in-caption', reason: 'The caption "3 bosses" carries a figure.' }));
  await assert.rejects(
    tool('pof_studio_show').handler({ game: 'gtai', view: 'where', params: {}, caption: '3 bosses' }, pof),
    (e: Error) => e.message === 'Refused (figure-in-caption): The caption "3 bosses" carries a figure.',
  );
});

test('a refusal returned as an HTTP error passes the app\'s message through verbatim', async () => {
  const msg = 'op-cap: this turn already applied 6 ops';
  const { pof } = mock(() => { throw new PofApiError(msg, 409); });
  await assert.rejects(
    tool('pof_studio_show').handler({ game: 'gtai', view: 'where', params: {} }, pof),
    (e: Error) => e instanceof PofApiError && e.message === msg,
  );
  await assert.rejects(tool('pof_studio_ask').handler({ game: 'gtai', question: 'q', options: [] }, pof), (e: Error) => e.message === msg);
});

test('path-like game ids and thread slugs are refused before any request', async () => {
  const { pof, calls } = mock();
  for (const bad of [{ game: '../etc' }, { game: 'gtai/x' }, { game: 'GTAI' }, { game: 'gtai', thread: '../main' }, { game: 'gtai', thread: 'a' }, { game: 'gtai', thread: 'Boss' }]) {
    await assert.rejects(tool('pof_studio_board').handler(bad, pof), /must be/);
  }
  await assert.rejects(tool('pof_game_where').handler({ game: '..' }, pof), /must be/);
  assert.equal(calls.length, 0, 'nothing reached the app');
});

test('a missing required argument is refused, not sent', async () => {
  const { pof, calls } = mock();
  await assert.rejects(tool('pof_studio_show').handler({ game: 'gtai', view: 'where' }, pof), /"params"/);
  await assert.rejects(tool('pof_studio_ask').handler({ game: 'gtai', question: 'q' }, pof), /"options"/);
  await assert.rejects(tool('pof_studio_ready').handler({ game: 'gtai', verdict: 'v', got: [], weak: [] }, pof), /"calls"/);
  assert.equal(calls.length, 0);
});
