import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  STATUS_TOOLS, STATUS_WRITE_OPS, DECISION_ACTIONS, GAME_ID_PATTERN, LIST_CAP, STATUS_GUIDE, AREA_IDS, VIEW_BLOCK_TYPES, PLAN_ROOM_IDS, WORK_STATES,
  ART_KINDS, SOUND_KINDS, METRIC_KINDS, THOUGHT_ENDED, FLOOR_AREA_STATES, FLOOR_AREA_SIZES, ASSET_MEDIA_TYPES,
  VIEW_ROOM_MAX, VIEW_HALL_MAX, phraseInboxItem,
} from './tools/status.js';
import { REPAIR_CALLS } from './tools/repair.js';
import { nextSteps } from './tools/next.js';
import { TOOLS, groupOf } from './tools/index.js';
import type { ToolDef } from './tools/shared.js';
import { statusPart } from './tools/turn.js';
import { PofApiError, type PofClient } from './pofClient.js';

/**
 * The status family over a stubbed PofClient: the one-authority mirrors, argument validation before any round
 * trip, the write passthrough (and a route refusal surfaced word for word), the BOUNDED shape of poof_status_get,
 * and how each kind of owner click is phrased for the agent.
 */

const HERE = path.dirname(fileURLToPath(import.meta.url));
/** <repo>/tools/pof-mcp/{src,dist}/… → <repo>. */
const REPO = path.resolve(HERE, '..', '..', '..');

function tool(name: string): ToolDef {
  const t = STATUS_TOOLS.find((x) => x.name === name);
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

// ── a synthetic snapshot: 65 decisions, a full history, two problems, two views ─────────────────────────────

const AREAS = ['vision', 'play', 'story', 'systems', 'look', 'tech', 'ship', 'rights'];

function snapshot(): Record<string, unknown> {
  const dimensions: Record<string, unknown> = {};
  for (let i = 0; i < 65; i++) {
    const area = AREAS[i % AREAS.length];
    const id = `${area}.item${i}`;
    const state = i === 0 ? 'asked' : i < 5 ? 'proposed' : i < 10 ? 'confirmed' : i < 12 ? 'na' : 'open';
    dimensions[id] = {
      area, label: `Item ${i}`, question: `What about item ${i}?`, who: i % 3 === 0 ? 'ask' : 'propose', state,
      ...(state === 'proposed' ? { proposal: `draft ${i}`, provenance: { source: `docs/design.md:${i}`, decidedBy: 'Claude Code' } } : {}),
      ...(state === 'confirmed' ? { answer: `answer ${i}`, reason: 'x'.repeat(200) } : {}),
    };
  }
  const history = Array.from({ length: 200 }, (_, i) => ({
    id: 200 - i, at: '2026-12-17T10:00:00.000Z', who: 'Claude Code', kind: 'decision-proposed',
    dimension: i % 2 ? 'vision.item0' : 'play.item1', what: `line ${i} ${'y'.repeat(80)}`,
  }));
  return {
    format: 'pof.status-snapshot/4', gameId: 'demo', asOf: '2026-12-17T10:00:00.000Z',
    meta: { pitch: 'A demo', onboardedAt: '2026-12-01T00:00:00.000Z', updatedAt: '2026-12-17T10:00:00.000Z' },
    readiness: { total: 65, settled: 5, proven: 0, pct: 4 },
    areas: AREAS.map((id) => ({ id, label: id, dimensions: 7, counts: { open: 5, asked: 0, proposed: 1, confirmed: 1, locked: 0, evidenced: 0, blocked: 0 }, status: 'partial' })),
    dimensions,
    dominant: { kind: 'blocker', dimension: 'tech.item5', title: 'Build is red', blocker: 'p-build' },
    blockers: [
      { id: 'p-build', rank: 1, kind: 'buildfail', dimension: 'tech.item5', area: 'tech', severity: 'blocked', title: 'Build is red', cause: 'CI failed', openedAt: '2026-12-16T00:00:00.000Z',
        action: { who: 'you', what: 'Pick a fix', needsHuman: true, choices: [{ label: 'Revert', then: 'Claude reverts the commit' }, { label: 'Patch', then: 'Claude patches forward' }] } },
      { id: 'p-doc', rank: 2, kind: 'stale-doc', dimension: 'vision.item0', area: 'vision', severity: 'attention', title: 'Pitch differs', openedAt: '2026-12-16T00:00:00.000Z' },
    ],
    history,
    ranking: 'Blocked before needs-attention; …',
    inbox: { pending: 2, oldestPendingAt: '2026-12-17T09:00:00.000Z' },
    assets: { total: 3, byStage: { final: 3 }, byCategory: { art: 3 } },
    views: {
      tech: { room: [{ type: 'figure', value: 'Godot 4.4' }], hall: [{ type: 'text', text: 'x'.repeat(500) }], by: 'Claude Code', updatedAt: '2026-12-17T10:00:00.000Z' },
      'story.cast': { hall: [{ type: 'cards', items: [{ name: 'Lead' }] }], by: 'Claude Code', updatedAt: '2026-12-17T10:00:00.000Z' },
    },
  };
}

// ── one authority ────────────────────────────────────────────────────────────────────────────────────────────

function appArray(src: string, name: string): string[] {
  const m = src.match(new RegExp(`const ${name} = \\[([\\s\\S]*?)\\]`));
  assert.ok(m, `${name} not found — the one-authority guard cannot read it`);
  return m![1].split(',').map((s) => s.trim().replace(/^'|'$/g, '')).filter((s) => s.length > 0);
}

test('the mirrored write ops, decision actions and game id rule equal the app\'s', () => {
  const route = fs.readFileSync(path.join(REPO, 'src', 'app', 'api', 'games', '[gameId]', 'status', 'write', 'route.ts'), 'utf8');
  assert.deepEqual([...STATUS_WRITE_OPS], appArray(route, 'STATUS_WRITE_OPS'), 'STATUS_WRITE_OPS drifted from the write route');
  const writes = fs.readFileSync(path.join(REPO, 'src', 'lib', 'game-status', 'writes.ts'), 'utf8');
  assert.deepEqual([...DECISION_ACTIONS], appArray(writes, 'DECISION_ACTIONS'), 'DECISION_ACTIONS drifted from writes.ts');
  const dims = fs.readFileSync(path.join(REPO, 'standard', 'packages', 'contracts', 'src', 'dimensionSet.ts'), 'utf8');
  const areaBlock = dims.match(/const DEFAULT_AREAS[^=]*= \[([\s\S]*?)\];/);
  assert.ok(areaBlock, 'DEFAULT_AREAS not found');
  assert.deepEqual([...AREA_IDS], [...areaBlock![1].matchAll(/id: '([a-z0-9]+)'/g)].map((m) => m[1]), 'AREA_IDS drifted from dimensionSet.ts');
  const production = fs.readFileSync(path.join(REPO, 'standard', 'packages', 'contracts', 'src', 'production.ts'), 'utf8');
  assert.deepEqual([...PLAN_ROOM_IDS], appArray(production, 'PLAN_ROOM_IDS'), 'PLAN_ROOM_IDS drifted from production.ts');
  assert.deepEqual([...WORK_STATES], [...(production.match(/WorkStateSchema = z\.enum\(\[([^\]]*)\]/)?.[1] ?? '').matchAll(/'([a-z]+)'/g)].map((m) => m[1]), 'WORK_STATES drifted');
  assert.deepEqual([...ART_KINDS], appArray(production, 'ART_KINDS'), 'ART_KINDS drifted from production.ts');
  assert.deepEqual([...SOUND_KINDS], appArray(production, 'SOUND_KINDS'), 'SOUND_KINDS drifted from production.ts');
  assert.deepEqual([...METRIC_KINDS], appArray(production, 'METRIC_KINDS'), 'METRIC_KINDS drifted from production.ts');
  assert.deepEqual([...WORK_STATES], ['planned', 'running', 'paused', 'done', 'failed'], 'WORK_STATES lost a state');
  const status = fs.readFileSync(path.join(REPO, 'standard', 'packages', 'contracts', 'src', 'status.ts'), 'utf8');
  const blockSchema = status.slice(status.indexOf('export const ViewBlockSchema'), status.indexOf('export type ViewBlock '));
  assert.deepEqual([...VIEW_BLOCK_TYPES], [...blockSchema.matchAll(/type: z\.literal\('([a-z]+)'\)/g)].map((m) => m[1]), 'VIEW_BLOCK_TYPES drifted from status.ts');
  assert.ok(status.includes(`export const VIEW_ROOM_MAX = ${VIEW_ROOM_MAX};`) && status.includes(`export const VIEW_HALL_MAX = ${VIEW_HALL_MAX};`), 'view limits drifted from status.ts');
  const dispatch = fs.readFileSync(path.join(REPO, 'standard', 'packages', 'contracts', 'src', 'dispatch.ts'), 'utf8');
  assert.deepEqual([...THOUGHT_ENDED], [...(dispatch.match(/THOUGHT_ENDED[^=]*= new Set\(\[([^\]]*)\]/)?.[1] ?? '').matchAll(/'([a-z]+)'/g)].map((m) => m[1]), 'THOUGHT_ENDED drifted from dispatch.ts');
  const floor = fs.readFileSync(path.join(REPO, 'standard', 'packages', 'contracts', 'src', 'floor.ts'), 'utf8');
  const plain = fs.readFileSync(path.join(REPO, 'standard', 'packages', 'contracts', 'src', 'plain.ts'), 'utf8');
  assert.deepEqual([...FLOOR_AREA_STATES], appArray(plain, 'AREA_STATES'), 'FLOOR_AREA_STATES drifted from plain.ts');
  assert.deepEqual([...FLOOR_AREA_SIZES], appArray(floor, 'AREA_SIZES'), 'FLOOR_AREA_SIZES drifted from floor.ts');
  const media = fs.readFileSync(path.join(REPO, 'src', 'lib', 'game-status', 'assetMedia.ts'), 'utf8');
  assert.deepEqual([...ASSET_MEDIA_TYPES], appArray(media, 'ASSET_MEDIA_TYPES'), 'ASSET_MEDIA_TYPES drifted from assetMedia.ts');
  const types = fs.readFileSync(path.join(REPO, 'src', 'lib', 'games', 'types.ts'), 'utf8');
  assert.ok(types.includes(`export const GAME_ID_PATTERN = ${GAME_ID_PATTERN.toString()};`), 'GAME_ID_PATTERN drifted from src/lib/games/types.ts');
});

test('importAssets takes every media fact the app stores, and names each one', () => {
  const src = fs.readFileSync(path.join(REPO, 'src', 'lib', 'game-status', 'assetMedia.ts'), 'utf8');
  const body = src.slice(src.indexOf('AssetMediaSchema = z.strictObject({'), src.indexOf('export type AssetMedia ='));
  // `strip` is the one fact Poof writes itself, at ingest.
  const keys = [...body.matchAll(/^ {2}(\w+): /gm)].map((m) => m[1]).filter((k) => k !== 'strip');
  assert.ok(keys.length >= 18, `read only ${keys.join(', ')}`);
  const { assets } = (tool('poof_status_write').inputSchema as { properties: Record<string, { description: string; items: { properties: { media: { properties: Record<string, unknown>; additionalProperties?: boolean } } } }> }).properties;
  const { media } = assets.items.properties;
  assert.notEqual(media.additionalProperties, false, 'a strict client would refuse the facts the schema does not list');
  const named: string[] = assets.description.slice(assets.description.indexOf('`media`')).match(/\w+/g) ?? [];
  assert.deepEqual(keys.filter((k) => !(k in media.properties) && !named.includes(k)), [], 'facts neither listed nor described');
});

// ── registration & annotations ───────────────────────────────────────────────────────────────────────────────

test('the status tools are registered in the status group with honest annotations', () => {
  const names = ['poof_series_get', 'poof_net_get', 'poof_study_get', 'poof_brief_get', 'poof_status_guide', 'poof_status_get', 'poof_status_write', 'poof_rules_get', 'poof_records_get', 'poof_inbox', 'poof_inbox_ack', 'poof_game_register', 'pof_game_where'];
  assert.deepEqual(STATUS_TOOLS.map((t) => t.name), names);
  for (const n of names) {
    assert.ok(TOOLS.some((t) => t.name === n), `${n} missing from TOOLS`);
    assert.equal(groupOf(n), 'status');
  }
  for (const n of ['poof_series_get', 'poof_net_get', 'poof_study_get', 'poof_brief_get', 'poof_status_guide', 'poof_status_get', 'poof_rules_get', 'poof_records_get', 'poof_inbox', 'pof_game_where']) assert.equal(tool(n).annotations.readOnlyHint, true, `${n} reads`);
  for (const n of ['poof_status_write', 'poof_inbox_ack', 'poof_game_register']) {
    assert.equal(tool(n).annotations.readOnlyHint, false, `${n} writes`);
    assert.equal(tool(n).example, undefined, 'a write tool carries no static example');
  }
  assert.equal(tool('poof_status_write').annotations.destructiveHint, true, 'change / reopen / na overwrite an answer');
});

// ── argument validation (before any round trip) ─────────────────────────────────────────────────────────────

test('a malformed gameId is refused before any call, for every game-scoped tool', async () => {
  for (const n of ['poof_status_get', 'poof_status_write', 'poof_inbox', 'poof_inbox_ack']) {
    for (const bad of [undefined, '', '../etc', 'Has Caps', 'a', 'x/y']) {
      const { pof, calls } = mock();
      await assert.rejects(tool(n).handler({ gameId: bad, op: 'setMeta', id: 'i', state: 'applied', note: 'n' }, pof), /gameId/, `${n} accepted ${JSON.stringify(bad)}`);
      assert.equal(calls.length, 0, `${n} called the app with a bad gameId`);
    }
  }
});

test('a game id is judged by one rule in every tool that takes one', async () => {
  const long = `g${'a'.repeat(49)}`;
  const { pof, calls } = mock();
  await tool('pof_game_where').handler({ game: long }, pof);
  assert.equal(calls[0].path, `/api/games/${long}/where`, 'a registered id of 50 characters was refused');
  let judged = 0;
  for (const t of TOOLS) {
    const { properties } = t.inputSchema as { properties: Record<string, unknown> };
    const key = 'gameId' in properties ? 'gameId' : 'game' in properties ? 'game' : null;
    if (!key) continue;
    judged++;
    for (const bad of ['x', '..', '../up', 'my-game/x', 'Big', `g${'a'.repeat(63)}`]) {
      const args = t.name === 'poof_status_write' ? { op: 'setMeta' } : t.example?.args;
      await assert.rejects(async () => t.handler({ ...args, [key]: bad }, pof), /2-63 chars/, `${t.name} ${bad}`);
    }
  }
  assert.ok(judged >= 11, `only ${judged} tools take a game id`);
  assert.equal(calls.length, 1, 'a refused id never reaches the app');
});

test('closed enums and required fields are checked locally', async () => {
  const { pof, calls } = mock();
  await assert.rejects(tool('poof_status_write').handler({ gameId: 'demo', op: 'dropTable' }, pof), /"op" must be one of: writeDecision/);
  await assert.rejects(tool('poof_status_write').handler({ gameId: 'demo' }, pof), /"op"/);
  await assert.rejects(tool('poof_status_get').handler({ gameId: 'demo', dimension: 'not a dim' }, pof), /"dimension" must be a decision id/);
  await assert.rejects(tool('poof_inbox_ack').handler({ gameId: 'demo', id: 'x', state: 'expired', note: 'n' }, pof), /"state" must be one of: applied, failed/);
  await assert.rejects(tool('poof_inbox_ack').handler({ gameId: 'demo', id: 'x', state: 'applied' }, pof), /"note"/);
  await assert.rejects(tool('poof_inbox_ack').handler({ gameId: 'demo', state: 'applied', note: 'n' }, pof), /"id"/);
  await assert.rejects(tool('poof_game_register').handler({}, pof), /"root"/);
  assert.equal(calls.length, 0);
});

// ── the write door ───────────────────────────────────────────────────────────────────────────────────────────

test('poof_status_write passes the op and its fields through, dropping gameId and nulls', async () => {
  const { pof, calls } = mock(() => ({ dimension: 'vision.pitch', state: 'proposed', historyId: 7 }));
  const out = await tool('poof_status_write').handler({
    gameId: 'demo', op: 'writeDecision', dimension: 'vision.pitch', action: 'propose', proposal: 'A heist game', source: 'README.md:3', reason: null,
  }, pof);
  assert.deepEqual(calls, [{ method: 'post', path: '/api/games/demo/status/write', body: { op: 'writeDecision', dimension: 'vision.pitch', action: 'propose', proposal: 'A heist game', source: 'README.md:3' } }]);
  assert.deepEqual(out, { dimension: 'vision.pitch', state: 'proposed', historyId: 7 });
});

test('setView and the setMeta countdown pass through as written', async () => {
  const { pof, calls } = mock(() => ({ target: 'tech', cleared: false, historyId: 9 }));
  const room = [{ type: 'figure', value: 'Godot 4.4', label: 'Engine' }];
  await tool('poof_status_write').handler({ gameId: 'demo', op: 'setView', target: 'tech', room }, pof);
  const milestones = [{ label: 'Demo', date: '2027-06-09' }];
  await tool('poof_status_write').handler({ gameId: 'demo', op: 'setMeta', launchAt: '2027-06-09T17:00:00.000Z', launchLabel: 'Steam Next Fest', milestones }, pof);
  assert.deepEqual(calls.map((c) => c.body), [
    { op: 'setView', target: 'tech', room },
    { op: 'setMeta', launchAt: '2027-06-09T17:00:00.000Z', launchLabel: 'Steam Next Fest', milestones },
  ]);
  const props = (tool('poof_status_write').inputSchema as { properties: Record<string, { maxItems?: number }> }).properties;
  assert.equal((props.room as unknown as { anyOf: { maxItems?: number }[] }).anyOf[0].maxItems, VIEW_ROOM_MAX);
  assert.equal(props.hall.maxItems, VIEW_HALL_MAX);
  for (const k of ['target', 'clear', 'launchLabel', 'milestones']) assert.ok(props[k], `${k} missing from the write schema`);
});

test('the thought ops pass through with their fields, which the write schema declares', async () => {
  const { pof, calls } = mock(() => ({ next: 'wait' }));
  const items = [{ id: 'lore', label: 'Lore', type: 'text', text: 'A turncoat knight.' }];
  await tool('poof_status_write').handler({ gameId: 'demo', op: 'submitPart', thoughtId: 't-0123abcd', partIndex: 0, items, title: 'Sir Aldric' }, pof);
  await tool('poof_status_write').handler({ gameId: 'demo', op: 'thoughtProgress', thoughtId: 't-0123abcd', note: 'Drafting' }, pof);
  assert.deepEqual(calls.map((c) => c.body), [
    { op: 'submitPart', thoughtId: 't-0123abcd', partIndex: 0, items, title: 'Sir Aldric' },
    { op: 'thoughtProgress', thoughtId: 't-0123abcd', note: 'Drafting' },
  ]);
  const props = (tool('poof_status_write').inputSchema as { properties: Record<string, unknown> }).properties;
  for (const k of ['thoughtId', 'partIndex', 'items', 'recipe']) assert.ok(props[k], `${k} missing from the write schema`);
});

test('the Floor Plan ops: setStructure passes through, setLore and setSurvey send their document as the body', async () => {
  const { pof, calls } = mock(() => ({ changed: true, historyId: 3 }));
  const groups = [{ id: 'story', label: 'Story', order: 0 }];
  const areas = [{ id: 'quests', group: 'story', label: 'Quests', state: 'measured', lot: { x: 1, y: 0 } }];
  await tool('poof_status_write').handler({ gameId: 'demo', op: 'setStructure', groups, areas, reason: 'quests became their own room' }, pof);
  await tool('poof_status_write').handler({ gameId: 'demo', op: 'setStructure', clear: true, reason: 'back to derived' }, pof);
  const lore = { asOf: '2026-12-21T10:00:00.000Z', characters: [], gaps: [] };
  await tool('poof_status_write').handler({ gameId: 'demo', op: 'setLore', lore, by: 'Claude Code' }, pof);
  const survey = { items: [{ l1: 'zones-1', file: 'survey/yard.webp' }] };
  await tool('poof_status_write').handler({ gameId: 'demo', op: 'setSurvey', survey, lore: { stray: true } }, pof);
  assert.deepEqual(calls.map((c) => c.body), [
    { op: 'setStructure', groups, areas, reason: 'quests became their own room' },
    { op: 'setStructure', clear: true, reason: 'back to derived' },
    { op: 'setLore', ...lore, by: 'Claude Code' },
    { op: 'setSurvey', ...survey },
  ]);
  await assert.rejects(tool('poof_status_write').handler({ gameId: 'demo', op: 'setLore' }, pof), /"lore" must be the pof.lore\/1 document/);
  await assert.rejects(tool('poof_status_write').handler({ gameId: 'demo', op: 'setSurvey', survey: [] }, pof), /"survey"/);
  assert.equal(calls.length, 4, 'a malformed document op never reaches the app');
  const props = (tool('poof_status_write').inputSchema as { properties: Record<string, { items?: { properties?: Record<string, unknown> } }> }).properties;
  for (const k of ['groups', 'areas', 'lore', 'survey']) assert.ok(props[k], `${k} missing from the write schema`);
  assert.ok(props.assets.items?.properties?.media, 'importAssets media facts missing from the write schema');
});

test('whole Floor Plan documents cannot set the operation or owner flag', async () => {
  const { pof, calls } = mock(() => ({}));
  const write = tool('poof_status_write').handler;
  for (const [op, field] of [['setLore', 'lore'], ['setSurvey', 'survey']]) {
    await write({ gameId: 'demo', op, [field]: { op: 'setRules', owner: true, items: [] } }, pof);
    assert.deepEqual(calls.at(-1)?.body, { op, items: [] });
  }
});

test('setProduction lists its economy and achievements parts and passes them through', async () => {
  const props = (tool('poof_status_write').inputSchema as { properties: Record<string, { description?: string; required?: string[]; items?: { required?: string[] } }> }).properties;
  assert.deepEqual(props.economy.items?.required, ['id', 'name', 'kind', 'state', 'quote', 'source']);
  assert.deepEqual(props.achievements.required, ['source', 'basis', 'items']);
  for (const k of ['economy', 'achievements']) assert.match(String(props[k].description), /^setProduction: .*written when/, `${k} says when to write it`);
  const { pof, calls } = mock(() => ({ written: true }));
  const economy = [{ id: 'cash', name: 'Cash', kind: 'currency', state: 'done', quote: 'Cash buys guns.', source: 'design/economy.md' }];
  const achievements = { source: 'steam/achievements.json', basis: { icon: 'brief', conditions: 'file', implemented: 'build' }, items: [] };
  await tool('poof_status_write').handler({ gameId: 'demo', op: 'setProduction', economy, achievements }, pof);
  assert.deepEqual(calls.at(-1)?.body, { op: 'setProduction', economy, achievements });
});

test('a route refusal comes back word for word', async () => {
  const msg = 'vision.pitch is locked by the owner; an agent may not change it (the owner can move it on the Floor Plan)';
  const { pof } = mock(() => { throw new PofApiError(msg, 409); });
  await assert.rejects(tool('poof_status_write').handler({ gameId: 'demo', op: 'writeDecision', dimension: 'vision.pitch', action: 'change', value: 'x' }, pof), (e: Error) => e.message === msg);
});

test('ack and register post the documented bodies', async () => {
  const { pof, calls } = mock();
  await tool('poof_inbox_ack').handler({ gameId: 'demo', id: 'abc', state: 'applied', note: 'Updated the pitch doc' }, pof);
  await tool('poof_game_register').handler({ root: 'C:/games/demo' }, pof);
  assert.deepEqual(calls, [
    { method: 'post', path: '/api/games/demo/status/inbox/ack', body: { id: 'abc', state: 'applied', note: 'Updated the pitch doc' } },
    { method: 'post', path: '/api/games', body: { root: 'C:/games/demo' } },
  ]);
});

test('pof_game_where reads the game\'s where route and passes its answer through', async () => {
  const answer = { gameId: 'demo', problems: ['no game root for demo'] };
  const { pof, calls } = mock(() => answer);
  assert.deepEqual(await tool('pof_game_where').handler({ game: 'demo' }, pof), answer);
  assert.deepEqual(calls, [{ method: 'get', path: '/api/games/demo/where' }]);
});

// ── the bounded read ─────────────────────────────────────────────────────────────────────────────────────────

/** The snapshot and the inbox the turn read asks for. */
const turnMock = (snap: unknown, inbox: unknown = { items: [], studio: [], hasStatus: true }) =>
  mock((c) => (c.path.includes('/status/inbox') ? inbox : snap));
const turn = async (snap: unknown, inbox?: unknown) =>
  await tool('poof_status_get').handler({ gameId: 'demo' }, turnMock(snap, inbox).pof) as Record<string, any>;

test('poof_status_get names every decision by id with its state, short answers, and no history or views', async () => {
  const snap = snapshot() as Record<string, any>;
  snap.dimensions['play.item9'].answer = 'z'.repeat(200);
  const out = await turn(snap);
  const d = out.decisions;
  const named = [...d.open, ...d.na, ...Object.keys(d.asked), ...Object.keys(d.proposed), ...Object.keys(d.confirmed)];
  assert.deepEqual([...named].sort(), Object.keys(snap.dimensions).sort(), 'all 65, none left out');
  assert.equal(d.proposed['play.item1'], 'draft 1');
  assert.equal(d.confirmed['play.item9'].length, 40);
  assert.match(out.more, /cut at 40 characters.*dimension.*state or area.*part \(problems, work, rooms\)/);
  const size = JSON.stringify(out).length;
  assert.ok(size < 6000, `the turn read of a full status is ${size} characters`);
  assert.ok(!JSON.stringify(out).includes('yyyy'), 'no history line leaked');
});

test('state and area give those decisions in full, and part gives what the turn read leaves out', async () => {
  const snap = snapshot();
  const open = await tool('poof_status_get').handler({ gameId: 'demo', state: 'open' }, turnMock(snap).pof) as Record<string, any>;
  assert.equal(open.total, 53);
  assert.equal(open.decisions.length, 53);
  assert.equal(open.decisions[0].question, 'What about item 12?');
  const story = await tool('poof_status_get').handler({ gameId: 'demo', area: 'story', state: 'proposed' }, turnMock(snap).pof) as Record<string, any>;
  assert.deepEqual(story.decisions.map((x: Record<string, any>) => [x.id, x.proposal, x.source]), [['story.item2', 'draft 2', 'docs/design.md:2']]);
  const problems = await tool('poof_status_get').handler({ gameId: 'demo', part: 'problems' }, turnMock(snap).pof) as Record<string, any>;
  assert.equal(problems.total, 2);
  assert.equal(problems.problems[0].action.choices[0].label, 'Revert');
  const rooms = await tool('poof_status_get').handler({ gameId: 'demo', part: 'rooms' }, turnMock(snap).pof) as Record<string, any>;
  assert.equal(rooms.areas.length, 8);
  assert.deepEqual(rooms.assets, { total: 3 });
  assert.deepEqual(rooms.production, { written: false });
  await assert.rejects(tool('poof_status_get').handler({ gameId: 'demo', part: 'all' }, turnMock(snap).pof), /"part" must be one of/);
});

test('next: owner answers, then what is broken, then decided and not built, then planned; each says who acts', async () => {
  const snap = snapshot() as Record<string, any>;
  snap.dimensions['look.item4'].unproven = ['The check "suite" fails.'];
  snap.unreadable = [{ what: 'view', id: 'tech', words: 'x', repair: 'setView' }];
  snap.work = [{ id: 'w-2', title: 'Act two', state: 'planned' }, { id: 'w-1', title: 'Night wave', state: 'running' }, { id: 'w-0', title: 'Old', state: 'done' }];
  const out = await turn(snap, { items: [item({ kind: 'answer', dimension: 'story.item20', payload: { value: 'v' } })], studio: [], hasStatus: true });
  const at = (re: RegExp) => { const i = out.next.findIndex((l: string) => re.test(l)); assert.ok(i >= 0, `no line ${re}: ${out.next.join('\n')}`); return i; };
  const order = [/owner did 1 thing/, /view "tech" can not be read/, /look\.item4 is not proven/, /Owner: blocked problem p-build .*choose Revert or Patch/,
    /Agent: attention problem p-doc .*fixProblem/, /decided and nothing shows them built/, /running work w-1/, /planned work w-2/, /Owner: answer 1 asked/, /Owner: confirm or change 4 draft/, /53 decision\(s\) are open/].map(at);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  assert.ok(out.next.every((l: string) => /^(Agent|Owner|Poof)[: ]|^\d+ more/.test(l)), out.next.join('\n'));
  assert.deepEqual(out.unproven, { 'look.item4': 'The check "suite" fails.' });
  assert.deepEqual(out.work.map((w: Record<string, any>) => w.id), ['w-2', 'w-1']);
  assert.equal(out.owner.length, 1);
  assert.match(out.owner[0].what, /The owner answered/);
});

test('next sends a repair an agent can really call, and every repair the app names has one', async () => {
  const src = ['src/lib/game-status/unreadable.ts', 'src/lib/game-status/snapshot.ts'].map((f) => fs.readFileSync(path.join(REPO, f), 'utf8')).join('\n');
  const named = [...src.matchAll(/repair: (?:'([^'$]+)'|op\b)/g)].map((m) => m[1]).filter(Boolean);
  assert.ok(named.length >= 8, named.join());
  for (const r of named) assert.ok(REPAIR_CALLS[r], `no call for the repair "${r}"`);
  const props = Object.keys((tool('poof_status_write').inputSchema as { properties: Record<string, unknown> }).properties);
  for (const call of Object.values(REPAIR_CALLS)) {
    const op = /op: "(\w+)"/.exec(call)![1];
    assert.ok((STATUS_WRITE_OPS as readonly string[]).includes(op), call);
    // The fields inside one asset (`name`, `media`) are not arguments of the tool.
    for (const [, field] of call.replace(/\[.*\]/, '').replace(' }, then poof_status_write {', ',').matchAll(/, (\w+)(?=[,:}\]]| |$)/g)) assert.ok(props.includes(field), `${field} is no field: ${call}`);
  }
  const out = await turn({ ...snapshot(), unreadable: [{ what: 'production', id: 'characters', repair: 'setProduction characters' }, { what: 'work', id: 'w-9', repair: 'logWork' }] });
  assert.ok(out.next.some((l: string) => l.includes('poof_status_write { gameId: "demo", op: "setProduction", characters }')), out.next.join('\n'));
  assert.ok(out.next.some((l: string) => l.includes('op: "logWork", id: "w-9", title, state }')));
});

test('what the owner already answered is not asked of them again', async () => {
  const snap = snapshot() as Record<string, any>;
  snap.thoughts = [{ id: 't-0000aaaa', title: 'A heist', state: 'review', worker: 'session', partIndex: 0, parts: [] }];
  const clicks = [
    item({ id: 'c1', kind: 'answer', problemId: 'p-build', dimension: undefined, payload: { choice: 'Patch' } }),
    item({ id: 'c2', kind: 'decide-for-me', dimension: 'vision.item0', payload: {} }),
    item({ id: 'c3', kind: 'thought', dimension: undefined, payload: { thoughtId: 't-0000aaaa', event: 'approved' } }),
  ];
  const before = (await turn(snap)).next.join('\n');
  assert.match(before, /Owner: blocked problem p-build/);
  assert.match(before, /Owner: answer 1 asked/);
  assert.match(before, /Owner: thought t-0000aaaa/);
  const after = (await turn(snap, { items: clicks, studio: [], hasStatus: true })).next.join('\n');
  assert.doesNotMatch(after, /p-build|Owner: answer 1 asked|t-0000aaaa/);
  assert.match(after, /owner did 3 thing/);
  // When the inbox can not be read, the snapshot's own summary of it still holds the answer back.
  const blind = nextSteps({ gameId: 'demo', snap: { ...snap, inbox: { pending: 2, pendingProblems: ['p-build'], pendingDimensions: ['vision.item0'] } }, owner: { count: 0, unread: 'HTTP 500' } }).join('\n');
  assert.doesNotMatch(blind, /p-build|Owner: answer 1 asked/);
});

test('a running thought and its work run are one line, linked by thoughtId', async () => {
  const snap = { ...snapshot(), thoughts: [{ id: 't-0000aaaa', title: 'A heist', state: 'running', worker: 'session', partIndex: 0, parts: [] }],
    work: [{ id: 'w-1', title: 'Another name', state: 'running', thoughtId: 't-0000aaaa' }, { id: 'w-2', title: 'A heist', state: 'running' }] };
  const lines = (await turn(snap)).next.filter((l: string) => /A heist|w-1/.test(l));
  assert.equal(lines.length, 2, lines.join('\n'));
  assert.match(lines[0], /^Agent: thought t-0000aaaa "A heist" is running \(work w-1\)/);
  assert.match(lines[1], /running work w-2/);
});

test('a claim that does not stand says the step that fits its reason', async () => {
  const snap = snapshot() as Record<string, any>;
  snap.dimensions['play.item1'].unproven = ['The check "a" fails.'];
  snap.dimensions['story.item2'].unproven = ['The check "b" names no file.'];
  snap.dimensions['systems.item3'].unproven = ['The check "c": x.json changed since it was checked: checked 1 May.'];
  snap.dimensions['tech.item5'].unproven = ['The check "d" passed for an earlier answer.'];
  const next: string[] = (await turn(snap)).next;
  const of = (id: string) => next.find((l) => l.includes(`${id} is not proven`))!;
  assert.match(of('tech.item5'), /Build what the answer says now, then run the check again/);
  assert.match(of('play.item1'), /Fix what it found, then run it again/);
  assert.match(of('story.item2'), /Record it again with a runRef naming its check file/);
  assert.match(of('systems.item3'), /Run it again on the files as they are now/);
});

test('a check file that does not show its pass says the step that fits what is wrong with it', async () => {
  const step = async (why: string) => {
    const snap = snapshot() as Record<string, any>;
    snap.dimensions['play.item1'].unproven = [`The check "a": r.json ${why}.`];
    return (await turn(snap)).next.find((l: string) => l.includes('play.item1 is not proven'))!;
  };
  for (const why of ['is empty, so it shows nothing', 'is not a check file Poof can read (pof.evidence/1): not a JSON object', 'is too large to be a check file', 'does not say what it counted, so it shows no pass', 'counted nothing, so it shows no pass']) {
    assert.match(await step(why), /Have the check write pof\.evidence\/1 with counts and the commit/, why);
  }
  assert.match(await step('ran on commit aaaaaaa, and the game was at bbbbbbb when it was recorded'), /Run it again on the files as they are now/);
  assert.match(await step('says itself that the check failed'), /Fix what it found, then run it again/);
});

test('next counts what a rule leaves out and names the call that reads it', async () => {
  const snap = snapshot() as Record<string, any>;
  snap.blockers = Array.from({ length: 12 }, (_, i) => ({ id: `p-${i}`, severity: 'attention', dimension: 'vision.item0', title: `T${i}` }));
  const studio = Array.from({ length: 11 }, (_, i) => ({ id: `nt-${i}`, kind: 'feedback', createdAt: '2026-12-17T10:00:00.000Z' }));
  const out = await turn(snap, { items: [], studio, hasStatus: true });
  assert.ok(out.next.some((l: string) => /^7 more open problems: poof_status_get \{ gameId: "demo", part: "problems" \}/.test(l)), out.next.join('\n'));
  assert.equal(out.owner.length, 8);
  assert.equal(out.ownerMore, '3 more: poof_inbox');
});

test('an inbox that cannot be read is the first line of next, never silence', async () => {
  const older = await turn(snapshot(), { items: [] });
  assert.match(older.next[0], /could not be read \(The running Poof is older.*poof_inbox/);
  const down = mock((c) => { if (c.path.includes('/inbox')) throw new PofApiError('down', 500); return snapshot(); });
  const out = await tool('poof_status_get').handler({ gameId: 'demo' }, down.pof) as Record<string, any>;
  assert.match(out.next[0], /could not be read \(down\)/);
});

test('poof_status_get with a dimension returns that decision in full, its problems and its own history', async () => {
  const { pof } = mock(() => snapshot());
  const out = await tool('poof_status_get').handler({ gameId: 'demo', dimension: 'vision.item0' }, pof) as Record<string, any>;
  assert.equal(out.decision.question, 'What about item 0?');
  assert.deepEqual(out.problems.map((p: { id: string }) => p.id), ['p-doc']);
  assert.ok(out.history.items.every((h: { dimension: string }) => h.dimension === 'vision.item0'));
  assert.equal(out.history.items.length, LIST_CAP);
  await assert.rejects(tool('poof_status_get').handler({ gameId: 'demo', dimension: 'vision.nope' }, pof), /not a decision of this game's set/);
});

test('the part "rooms" says how many imported files are not there, and nothing when all are', async () => {
  const of = (assets: unknown) => (statusPart({ ...snapshot(), assets }, 'rooms') as { assets: unknown }).assets;
  assert.deepEqual(of({ total: 5, gone: 2, notKnown: 1, byStage: {}, byCategory: {} }), { total: 5, gone: 2, notKnown: 1 });
  assert.deepEqual(of({ total: 3, byStage: {}, byCategory: {} }), { total: 3 });
});

test('poof_status_get lists live thoughts with their current part, never the items or ended ones', async () => {
  const out = await turn({ ...snapshot(), thoughts: [
    { id: 't-0000aaaa', kind: 'quest', title: 'A heist', state: 'review', worker: 'session', partIndex: 1,
      parts: [{ index: 0, id: 'outline', title: 'Outline', state: 'approved', items: [] }, { index: 1, id: 'build', title: 'Build', state: 'review', items: [{ id: 'f' }] }] },
    { id: 't-0000bbbb', kind: 'quest', title: 'Done one', state: 'done', partIndex: 0, parts: [] },
  ] });
  assert.deepEqual(out.thoughts, [{ id: 't-0000aaaa', kind: 'quest', title: 'A heist', state: 'review', worker: 'session', part: { index: 1, id: 'build', title: 'Build', state: 'review' } }]);
  assert.ok(out.next.some((l: string) => /^Owner: thought t-0000aaaa "A heist" is review/.test(l)));
  assert.equal('thoughts' in await turn(snapshot()), false);
  const empty = await turn([]);
  assert.deepEqual(empty.decisions, {}, 'a partial payload does not throw');
});

// ── inbox phrasing ───────────────────────────────────────────────────────────────────────────────────────────

const item = (over: Record<string, unknown>) => ({
  id: 'ib-1', gameId: 'demo', createdAt: '2026-12-17T09:00:00.000Z', expiresAt: '2026-12-24T09:00:00.000Z', state: 'pending', ...over,
});

test('each kind of click is phrased with what the owner did and what to do next', () => {
  const snap = snapshot();
  const answer = phraseInboxItem(item({ kind: 'answer', dimension: 'vision.item0', payload: { value: 'Neon heists', applied: 'Answered: Neon heists', from: 'asked', to: 'confirmed' } }), snap);
  assert.equal(answer.said, 'The owner answered "Item 0" (vision.item0): "Neon heists". It went from asked to confirmed.');
  assert.match(String(answer.todo), /do not re-ask it/);
  assert.match(String(answer.todo), /Bring every decision that depends on it, any open problem about it, and any game file/);
  assert.match(String(answer.todo), /poof_inbox_ack \{ gameId: "demo", id: "ib-1", state: "applied"/);

  const accepted = phraseInboxItem(item({ kind: 'decide-for-me', dimension: 'play.item1', payload: { applied: 'Accepted the proposal: draft 1', from: 'proposed', to: 'confirmed' } }), snap);
  assert.match(String(accepted.said), /your proposal was accepted and is now confirmed/);

  const delegated = phraseInboxItem(item({ kind: 'decide-for-me', dimension: 'play.item1', payload: { applied: 'Asked Claude Code to decide; nothing proposed yet', from: 'open', to: 'open' } }), snap);
  assert.match(String(delegated.said), /asked you to decide "Item 1"/);
  assert.match(String(delegated.todo), /action: "confirm"/);

  const na = phraseInboxItem(item({ kind: 'move', dimension: 'play.item1', payload: { applied: 'Moved from proposed to na', from: 'proposed', to: 'na' } }), snap);
  assert.equal(na.said, 'The owner moved "Item 1" (play.item1) from proposed to na.');
  assert.match(String(na.todo), /no longer applies/);
  const locked = phraseInboxItem(item({ kind: 'move', dimension: 'play.item1', payload: { from: 'confirmed', to: 'locked' } }), snap);
  assert.match(String(locked.todo), /you may not change it/);

  const choice = phraseInboxItem(item({ kind: 'answer', problemId: 'p-build', payload: { choice: 'Revert', then: 'Claude reverts the commit', applied: 'Chose: Revert' } }), snap);
  assert.equal(choice.said, 'The owner chose "Revert" for problem p-build "Build is red": Claude reverts the commit.');
  assert.match(String(choice.todo), /op: "fixProblem", id: "p-build"/);
  assert.deepEqual(choice.target, { problemId: 'p-build', title: 'Build is red', dimension: 'tech.item5' });

  const recheck = phraseInboxItem(item({ kind: 'recheck', dimension: 'play.item1', payload: { gate: 'evidence-4', check: 'Balance run', applied: 'Asked for a recheck: Balance run' } }), snap);
  assert.equal(recheck.said, 'The owner asked for a fresh result of the check "Balance run" (play.item1), which failed.');
  assert.match(String(recheck.todo), /op: "addEvidence", dimension: "play.item1".*poof_inbox_ack/);
  const reviewed = phraseInboxItem(item({ kind: 'reviewed', payload: { gate: 'judge-zones', check: 'the judge review of zones', catalog: 'zones', applied: 'Marked reviewed' } }), snap);
  assert.equal(reviewed.said, 'The owner read the judge review of catalog "zones", which failed, and leaves the result on record.');
  assert.match(String(reviewed.todo), /Do not raise this result again/);

  const damaged = phraseInboxItem(item({ kind: 'answer', dimension: 'vision.item0', payload: { unreadable: true } }), snap);
  assert.match(String(damaged.said), /could not be read/);
  assert.match(String(damaged.todo), /poof_inbox_ack.*failed/);

  const decideProblem = phraseInboxItem(item({ kind: 'decide-for-me', problemId: 'p-doc', payload: { applied: 'Asked Claude Code to decide' } }), snap);
  assert.match(String(decideProblem.said), /decide how to handle problem p-doc "Pitch differs"/);
});

test('poof_inbox lists pending clicks phrased, never acks, and reads no snapshot when empty', async () => {
  const empty = mock(() => ({ items: [], studio: [], hasStatus: true }));
  const none = await tool('poof_inbox').handler({ gameId: 'demo' }, empty.pof) as Record<string, any>;
  assert.equal(none.note, 'Nothing is waiting from the owner.');
  assert.equal(none.pending, 0);
  assert.deepEqual(empty.calls, [{ method: 'get', path: '/api/games/demo/status/inbox?state=pending' }]);

  const snap = snapshot();
  const full = mock((c) => (c.path.includes('/inbox') ? { items: [item({ kind: 'answer', dimension: 'vision.item0', payload: { value: 'v', from: 'asked', to: 'confirmed' } })] } : snap));
  const out = await tool('poof_inbox').handler({ gameId: 'demo' }, full.pof) as Record<string, any>;
  assert.equal(out.pending, 1);
  assert.match(out.items[0].said, /"Item 0"/);
  assert.ok(full.calls.every((c) => c.method === 'get'), 'the inbox read must never POST (no ack)');

  // A snapshot that cannot be read leaves the items phrased by id.
  const blind = mock((c) => { if (c.path.includes('/inbox')) return { items: [item({ kind: 'move', dimension: 'vision.item0', payload: { from: 'open', to: 'na' } })] }; throw new PofApiError('down', 500); });
  const out2 = await tool('poof_inbox').handler({ gameId: 'demo' }, blind.pof) as Record<string, any>;
  assert.equal(out2.items[0].said, 'The owner moved vision.item0 from open to na.');
});

test('poof_inbox holds the Hall items too, oldest first, and never says nothing waits when it cannot know', async () => {
  const click = item({ id: 'ib-9', kind: 'answer', dimension: 'vision.item0', createdAt: '2026-12-17T11:00:00.000Z', payload: { value: 'v' } });
  const aside = { id: 'nt-1', kind: 'set-aside', createdAt: '2026-12-17T10:00:00.000Z', explorationId: 'ex-1', dimension: 'play.item1', question: 'How fast?', words: ['later'], marks: [{ round: 1, label: 'B', verdict: 'drop', note: 'too busy' }] };
  const both = mock((c) => (c.path.includes('/inbox') ? { items: [click], studio: [aside], hasStatus: true } : snapshot()));
  const out = await tool('poof_inbox').handler({ gameId: 'demo' }, both.pof) as Record<string, any>;
  assert.equal(out.pending, 2);
  assert.deepEqual(out.items.map((i: Record<string, any>) => i.id), ['nt-1', 'ib-9']);
  assert.match(out.items[0].said, /set aside "How fast\?" \(play\.item1\)\. They wrote: "later" Marks: round 1 B dropped: "too busy"/);
  assert.match(out.items[0].todo, /Nothing to answer.*poof_inbox_ack \{ gameId: "demo", id: "nt-1"/);

  const older = await tool('poof_inbox').handler({ gameId: 'demo' }, mock(() => ({ items: [] })).pof) as Record<string, any>;
  assert.match(older.note, /restart or update Poof/);
  const bare = await tool('poof_inbox').handler({ gameId: 'demo' }, mock(() => ({ items: [], studio: [], hasStatus: false })).pof) as Record<string, any>;
  assert.match(bare.note, /registered and has no project status yet/);
});

test('a pick item names the decision, exploration, round, option, the notes and each file with its folder', () => {
  const pick = {
    explorationId: 'ex-1', dimension: 'look.animation', question: 'Rig or sprites?', round: 2, variantId: 'v-b', label: 'B', summary: 'Sprites',
    body: 'b'.repeat(700), note: 'darker', others: [{ round: 2, label: 'A', verdict: 'drop', note: 'stiff' }],
    files: [{ path: 'C:/p/walk.png', folder: 'Poof' }, { path: 'C:/p/idle.png', folder: 'Poof', gone: true }],
  };
  const out = phraseInboxItem({ id: 'ib-1', gameId: 'demo', kind: 'answer', dimension: 'look.animation', payload: { value: 'Sprites (picked ...)', pick } }) as Record<string, any>;
  assert.match(out.said, /picked option B of round 2 for "Rig or sprites\?" \(look\.animation\): "Sprites"\. On it they wrote: "darker"\. On the other options: round 2 A dropped: "stiff"/);
  assert.equal(out.pick.explorationId, 'ex-1');
  assert.deepEqual(out.pick.files, [{ path: 'C:/p/walk.png', folder: "Poof's folder" }, { path: 'C:/p/idle.png', folder: "Poof's folder", gone: 'the file is gone' }]);
  assert.match(out.pick.body, /100 more characters: pof_decide_list/);
  assert.match(out.todo, /poof_inbox_ack \{ gameId: "demo", id: "ib-1"/);
});

// ── the guide ────────────────────────────────────────────────────────────────────────────────────────────────

test('the guide covers (a)-(j), the records and whose a file is, stays under ~1500 words and names no game', async () => {
  const text = await tool('poof_status_guide').handler({}, mock().pof);
  assert.equal(text, STATUS_GUIDE);
  for (const step of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i', 'j']) assert.ok(STATUS_GUIDE.includes(`## (${step})`), `step (${step}) missing`);
  for (const h of ['## Rooms', '## The game\'s records', '## Production', '## Daily run']) assert.ok(STATUS_GUIDE.includes(h), `the ${h} section is missing`);
  for (const t of ['setRecords', 'removeRecords', 'poof_records_get', 'pof_game_where', 'notFound', 'linksNotFound', 'asset-files', 'unity', 'the game never reads it', 'previews/<its whole path>', 'No page draws a view']) assert.ok(STATUS_GUIDE.includes(t), `the guide never says ${t}`);
  for (const t of ['Search words and referenced ids', 'Read whole pages', 'changeRecords', 'search again']) assert.ok(STATUS_GUIDE.includes(t), `the record workflow never says ${t}`);
  for (const t of ['setProduction', 'logWork', 'inventory', 'heartbeat']) assert.ok(STATUS_GUIDE.includes(t), `the guide never says ${t}`);
  for (const a of AREA_IDS) assert.ok(STATUS_GUIDE.includes(a), `the guide never names the ${a} area`);
  for (const t of ['launchLabel', 'milestones', 'missing', 'knowhow.tests']) assert.ok(STATUS_GUIDE.includes(t), `the guide never says ${t}`);
  const words = STATUS_GUIDE.split(/\s+/).filter(Boolean).length;
  // 900 before the views section (2026-12-17). The section is ~890 whitespace-separated tokens, most of them the
  // block catalogue's one-line examples (each brace and field counts), so the bound moved to 1500; 1530 on 2026-12-18
  // for the one-line caption rule (meters count only done, a bars room never shows a sum); 1750 on 2026-12-18 for
  // (a0), a game that does not exist yet (~170 tokens), and the batch + Decision Studio lines in (h); 2000 on
  // 2026-12-18 for the trend and asks blocks, the progress/tally fields, the per-area content model and the
  // derive/ask rules (~245 tokens, most of them the two new one-line examples). Kept at 2000 on 2026-12-19: the block
  // catalogue went to one line so the rooms, production and daily-run sections fit.
  // Kept at 2000 on 2026-12-19 for ## Thoughts (~130 tokens), paid for by tightening the intro, (b), (d), (i) and (j).
  // 2350 on 2026-12-21 for the Floor Plan v2 ops (setStructure, setLore, setSurvey: when to call each) and importAssets'
  // media facts (~330 tokens, most of them the three one-line payload shapes).
  // 2400 on 2026-12-21 for setProduction's economy and achievements parts (when to write each, two one-line shapes)
  // and the Hall URL that replaced /decide (~45 tokens).
  // Kept at 2400 on 2026-12-23 for the game's records and the two homes of a file: the block catalogue of the views, which
  // no page draws, made room for them.
  // 2250 on 2026-12-25: (a0) and the shapes of setProduction's parts became topics, so a new rule needs no rewrite.
  assert.ok(words <= 2250, `the guide is ${words} words`);
  // What a part replaces, and where its shape is, stays where every agent reads it; the shapes are a topic.
  for (const t of ['economy?, achievements?', 'replaces that part whole', 'basedOn', 'topic: "production"', 'topic: "new-game"']) assert.ok(STATUS_GUIDE.includes(t), `the guide never says ${t}`);
  const production = String(await tool('poof_status_guide').handler({ topic: 'production' }, mock().pof));
  for (const t of ['`acts`', '`characters`', 'facets', '`inventory`', '`economy` (after reading', '`achievements` (when the game has', 'environments', 'ambience']) assert.ok(production.includes(t), `the production topic never says ${t}`);
  assert.doesNotMatch(STATUS_GUIDE, /\/decide\b|\/layout\b/, 'the guide must link the Hall at its own address, never a page that is gone');
  for (const t of ['parts?', 'Never restate what Poof derives', 'Ask, never invent']) {
    assert.ok(STATUS_GUIDE.includes(t), `the guide never says ${t}`);
  }
  assert.ok(STATUS_GUIDE.includes('## (a0) A game that does not exist yet'), 'the new-game section is missing');
  for (const t of ['pof_decide_open', '&at=hall']) assert.ok(STATUS_GUIDE.includes(t), `the guide never says ${t}`);
  const newGame = String(await tool('poof_status_guide').handler({ topic: 'new-game' }, mock().pof));
  for (const t of ['web-action', 'decision-story', 'npm run play', 'pof.game.json', 'engine.kind']) assert.ok(newGame.includes(t), `the new-game topic never says ${t}`);
  for (const t of [production, newGame]) assert.doesNotMatch(t, /gtai|rivet|uprising/i, 'the guide must stay game-agnostic');
  assert.doesNotMatch(STATUS_GUIDE, /gtai|rivet|uprising/i, 'the guide must stay game-agnostic');
  assert.ok(STATUS_GUIDE.includes('## Thoughts'), 'the thoughts section is missing');
  for (const t of ['submitPart', 'thoughtProgress', 'setRecipe', 'subagents', 'Fit the recipe', 'variants']) assert.ok(STATUS_GUIDE.includes(t), `the guide never says ${t}`);
  for (const t of ['poof_game_register', 'poof_status_get', 'poof_status_write', 'poof_inbox', 'poof_inbox_ack']) assert.ok(STATUS_GUIDE.includes(t), `the guide never names ${t}`);
  assert.ok(STATUS_GUIDE.includes('## Floor Plan structure, lore and maps'), 'the Floor Plan section is missing');
  for (const t of ['setStructure', 'setLore', 'setSurvey', 'clear: true, reason', 'pof.lore/1', '~/.pof/games/<gameId>/', 'peaks', 'for?: { node, id, stage? }', 'nearest free lot']) {
    assert.ok(STATUS_GUIDE.includes(t), `the guide never says ${t}`);
  }
  for (const st of FLOOR_AREA_STATES) assert.ok(STATUS_GUIDE.includes(st), `the guide never names the ${st} area state`);
});

// ── the game's records ───────────────────────────────────────────────────────────────────────────────────────

test('poof_records_get reads the list, a collection from a place in it, and one record', async () => {
  const m = mock(() => ({ ok: true }));
  const read = tool('poof_records_get').handler;
  await read({ gameId: 'demo' }, m.pof);
  await read({ gameId: 'demo', collection: 'items', from: 200 }, m.pof);
  await read({ gameId: 'demo', collection: 'items', id: 'Item.Sword:1' }, m.pof);
  assert.deepEqual(m.calls.map((x) => x.path), ['/api/games/demo/records', '/api/games/demo/records?collection=items&from=200', '/api/games/demo/records?collection=items&id=Item.Sword%3A1']);
});

test('record search and patch arguments reach the status API', async () => {
  const m = mock(() => ({ ok: true }));
  await tool('poof_records_get').handler({ gameId: 'demo', text: 'Eel', notText: 'salt', whole: true, ids: ['one', 'two'], from: 4 }, m.pof);
  const query = new URL(m.calls[0].path, 'http://localhost').searchParams;
  assert.deepEqual(Object.fromEntries(query), { text: 'Eel', notText: 'salt', whole: '1', ids: 'one,two', from: '4' });
  const changes = [{ collection: 'items', id: 'one', set: { 'data.price': null } }];
  await tool('poof_status_write').handler({ gameId: 'demo', op: 'changeRecords', changes, reason: 'Cut the price' }, m.pof);
  assert.deepEqual(m.calls[1].body, { op: 'changeRecords', changes, reason: 'Cut the price' });
  await tool('poof_status_write').handler({ gameId: 'demo', op: 'removeRecords', collection: 'items', ids: ['one'], basedOn: 0 }, m.pof);
  assert.equal((m.calls[2].body as { basedOn: number }).basedOn, 0);
});

test('setRecords passes the records as given, nulls inside them included', async () => {
  const m = mock(() => ({ added: 1 }));
  const records = [{ id: 'fog', name: 'Fog', category: null, parts: { Prefab: null } }];
  await tool('poof_status_write').handler({ gameId: 'demo', op: 'setRecords', collection: 'weather', label: 'Weather', records }, m.pof);
  assert.deepEqual(m.calls[0].body, { op: 'setRecords', collection: 'weather', label: 'Weather', records });
});

test('a note the owner typed beside a click reaches the agent, and an ask answered in words is an answer', () => {
  const snap = snapshot();
  const choice = phraseInboxItem(item({ kind: 'answer', problemId: 'p-build', payload: { choice: 'Revert', applied: 'Chose: Revert', note: 'keep the test' } }), snap);
  assert.equal(choice.said, 'The owner chose "Revert" for problem p-build "Build is red". The owner\'s note: "keep the test"');
  assert.equal(choice.ownerNote, 'keep the test');
  for (const kind of ['recheck', 'reviewed', 'move']) {
    const click = phraseInboxItem(item({ kind, dimension: 'play.item1', payload: { gate: 'evidence-4', check: 'Balance run', from: 'proposed', to: 'confirmed', note: 'after the patch' } }), snap);
    assert.match(String(click.said), /The owner's note: "after the patch"$/);
  }
  const words = phraseInboxItem(item({ kind: 'answer', problemId: 'p-build', payload: { value: 'The old roof', applied: 'Answered: The old roof' } }), snap);
  assert.equal(words.said, 'The owner answered problem p-build "Build is red": "The old roof".');
  assert.match(String(words.todo), /op: "fixProblem", id: "p-build"/);
});

test('a thought click sends the session to its full brief; finish and cancel say what to do', async () => {
  const click = (event: string) => phraseInboxItem({ id: 'ib-9', gameId: 'demo', kind: 'thought', payload: { thoughtId: 't-0123abcd', event, applied: 'Sent a thought to your session: a heist' } });
  const sent = click('sent');
  assert.match(String(sent.said), /Thought t-0123abcd: Sent a thought to your session: a heist/);
  assert.match(String(sent.todo), /poof_status_get \{ gameId: "demo", thought: "t-0123abcd" \}/);
  assert.match(String(click('finish').todo), /finishThought/);
  assert.match(String(click('cancelled').todo), /^Stop working/);

  const { pof, calls } = mock();
  await tool('poof_status_get').handler({ gameId: 'demo', thought: 't-0123abcd' }, pof);
  assert.deepEqual(calls, [{ method: 'get', path: '/api/games/demo/thoughts/t-0123abcd' }]);
  await assert.rejects(tool('poof_status_get').handler({ gameId: 'demo', thought: '../x' }, pof), /"thought" must be a thought id/);
});

test('the digest passes on what can not be read, with the write that repairs it', async () => {
  const lost = { what: 'record', id: 'boats', name: 'ferry', words: '1 record can not be read: Ferry.', repair: 'setRecords' };
  assert.deepEqual((await turn({ gameId: 'g', unreadable: [lost] })).unreadable, [lost]);
  assert.equal('unreadable' in await turn({ gameId: 'g' }), false);
});

test('a thought with handed-over records keeps them and says the work is those and no others', () => {
  const records = { room: 'props', roomName: 'Props', report: 'records', collection: 'props', items: [{ id: 'lamp', name: 'Lamp', open: ['Model: not started'] }] };
  const out = phraseInboxItem(item({ kind: 'thought', payload: { thoughtId: 't-0000aaaa', event: 'sent', applied: 'Sent (1 record from Props)', records } }));
  assert.deepEqual(out.records, records);
  assert.match(String(out.todo), /those records and no others|records listed in `records` and no others/);
  assert.equal('records' in phraseInboxItem(item({ kind: 'thought', payload: { thoughtId: 't-0000aaaa', event: 'sent' } })), false);
  const pointed = { ...records, part: { type: 'row', id: 'x', name: 'Row X' } };
  assert.match(String(phraseInboxItem(item({ kind: 'thought', payload: { thoughtId: 't-0000aaaa', event: 'sent', records: pointed } })).todo), /the one part of that record/);
});

test('a voice click says what the owner did, where the next step is made, and that it costs money', () => {
  const voice = (payload: Record<string, unknown>) => phraseInboxItem({ id: 'v1', gameId: 'rtai', kind: 'voice', payload: { store: 'gtai', ...payload } }) as { said: string; todo: string };
  const asked = voice({ event: 'asked', character: 'dent', applied: 'You asked for voices for Dent', note: 'gravel' });
  assert.match(asked.said, /You asked for voices for Dent\. The owner's note: "gravel"/);
  assert.match(asked.todo, /POST \/api\/games\/gtai\/voice\/casting /);
  assert.match(asked.todo, /voice\.mjs round --character dent/);
  assert.match(asked.todo, /costs money at the provider: make only what was asked for/);
  assert.match(asked.todo, /poof_inbox_ack \{ gameId: "rtai", id: "v1"/);
  assert.match(voice({ event: 'taken-back', character: 'dent', applied: 'x' }).todo, /^Make no voices/);
  assert.match(voice({ event: 'round-submitted', character: 'dent', applied: 'x', iterate: 1 }).todo, /next round is yours/);
  assert.match(voice({ event: 'round-submitted', character: 'dent', applied: 'x', cast: { voiceId: 'a', name: 'R1' } }).todo, /design no more voices/);
  assert.match(voice({ event: 'takes-judged', quest: 'alpha', applied: 'x', since: 5000 }).todo, /view=verdicts&since=4999/);
});

test('several kept options are all named, each with its note and files, and counted as the answer', () => {
  const option = (round: number, label: string, files: number) => ({
    round, label, variantId: `v-${round}${label}`, summary: `Shot ${round}${label}`,
    files: Array.from({ length: files }, (_, i) => ({ path: `C:/p/${round}${label}-${i}.png`, folder: 'Poof' })),
  });
  const pick = {
    explorationId: 'ex-1', dimension: 'look.art', question: 'Which frames?', round: 1, label: 'A', variantId: 'v-1A', summary: 'Shot 1A', files: option(1, 'A', 1).files,
    kept: [{ ...option(1, 'A', 1), note: 'sharp' }, option(1, 'C', 30), option(2, 'B', 1)], others: [{ round: 1, label: 'B', verdict: 'drop' }],
  };
  const out = phraseInboxItem({ id: 'ib-2', gameId: 'demo', kind: 'answer', dimension: 'look.art', payload: { value: 'Kept 3', pick } }) as Record<string, any>;
  assert.match(out.said, /kept 3 options for "Which frames\?" \(look\.art\), and all 3 are the answer: round 1 A: "Shot 1A" \(they wrote: "sharp"\); round 1 C: "Shot 1C"; round 2 B: "Shot 2B"\. On the other options: round 1 B dropped/);
  assert.deepEqual(out.pick.kept.map((k: any) => [k.round, k.option, k.files.length]), [[1, 'A', 1], [1, 'C', 13], [2, 'B', 1]]);
  assert.match(out.pick.kept[1].moreFiles, /17 more: pof_decide_list/);
});

test('design rules use the shared routes and bring broken must rules into the turn read', async () => {
  const m = mock(({ path }) => path.endsWith('/status') ? { ...snapshot(), brokenMustRules: 3 } : { ok: true });
  const read = tool('poof_rules_get').handler;
  await read({ gameId: 'demo', state: 'broken' }, m.pof);
  await read({ gameId: 'demo', collection: 'items', record: 'Item.Sword:1' }, m.pof);
  await read({ gameId: 'demo', rule: 'damage' }, m.pof);
  assert.deepEqual(m.calls.map((x) => x.path), [
    '/api/games/demo/rules?state=broken', '/api/games/demo/rules?collection=items&record=Item.Sword%3A1', '/api/games/demo/rules?rule=damage',
  ]);
  const rules = [{ id: 'named', title: 'Items have names', collection: 'items', must: { kind: 'has', path: 'name' } }];
  const write = tool('poof_status_write').handler;
  await write({ gameId: 'demo', op: 'setRules', rules }, m.pof);
  await write({ gameId: 'demo', op: 'removeRules', ids: ['named'], reason: 'Retired' }, m.pof);
  assert.deepEqual(m.calls.slice(3).map((x) => x.body), [{ op: 'setRules', rules }, { op: 'removeRules', ids: ['named'], reason: 'Retired' }]);
  assert.equal((await tool('poof_status_get').handler({ gameId: 'demo' }, m.pof) as Record<string, unknown>).brokenMustRules, 3);
  const guide = String(await tool('poof_status_guide').handler({ topic: 'rules' }, m.pof));
  assert.equal([...guide.matchAll(/"kind":"/g)].length, 11);
  assert.match(guide, /owner decided/);
  assert.match(guide, /before saying the work is done/);
});


test('the net tools forward repeated subjects, token budget and review write bodies', async () => {
  const { pof, calls } = mock();
  const gameId = 'demo';
  const nodes = ['quest:walk home', 'records/lantern'];
  const looked = { op: 'looked', nodes, note: 'Still holds', by: 'agent' };
  const report = { op: 'report', title: 'Lantern', task: 'Review', by: 'agent',
    made: [{ node: nodes[1], files: ['assets/lantern.png'], says: 'Adjusted the image' }] };
  await tool('poof_net_get').handler({ gameId, of: nodes }, pof);
  await tool('poof_brief_get').handler({ gameId, task: 'Look & revise', about: nodes, tokens: 750 }, pof);
  await tool('poof_status_write').handler({ gameId, ...looked }, pof);
  await tool('poof_status_write').handler({ gameId, ...report }, pof);
  assert.deepEqual(calls, [
    { method: 'get', path: '/api/games/demo/net/affects?of=quest%3Awalk+home&of=records%2Flantern' },
    { method: 'get', path: '/api/games/demo/brief?task=Look+%26+revise&about=quest%3Awalk+home&about=records%2Flantern&tokens=750' },
    { method: 'post', path: '/api/games/demo/status/write', body: looked },
    { method: 'post', path: '/api/games/demo/status/write', body: report },
  ]);
});

test('poof_records_get returns opaque continuation cursors to the same records query', async () => {
  const cursor = 'r1.letters.210.432';
  const m = mock(() => ({ records: [], asOf: 432 }));
  await tool('poof_records_get').handler({ gameId: 'demo', collection: 'letters', text: 'fog', from: cursor }, m.pof);
  const url = new URL(m.calls[0].path, 'http://localhost');
  assert.equal(url.searchParams.get('from'), cursor);
  assert.equal(url.searchParams.get('text'), 'fog');
});

test('series reads discover the game, filter canon, and read drift', async () => {
  const { pof, calls } = mock(({ path }) => path === '/api/series'
    ? { series: [{ id: 'gate-series', parts: [{ game: 'next-part' }] }] }
    : {});
  const read = tool('poof_series_get').handler;
  await read({ game: 'next-part', state: 'not said', offset: 200 }, pof);
  await read({ series: 'gate-series', drift: true }, pof);
  assert.deepEqual(calls.map(({ path }) => path), [
    '/api/series',
    '/api/series/gate-series/canon?part=next-part&state=not+said&offset=200',
    '/api/series/gate-series/drift',
  ]);
  await assert.rejects(read({ series: '../gate-series' }, pof), /series id/);
  const guide = await tool('poof_status_guide').handler({ topic: 'series' }, pof);
  assert.match(String(guide), /only for what you actually saw/);
});

test('series writes route by scope and exclude the owner flag', async () => {
  const { pof, calls } = mock();
  const write = tool('poof_status_write').handler;
  const stands = [{ entry: 'gate', game: 'next-part', state: 'kept', node: 'record:places/gate' }];
  const entries = [{ id: 'gate', says: 'The gate is open.' }];
  const from = { game: 'first-part', collection: 'places', ids: ['gate'] };
  await write({ op: 'carry', seriesId: 'gate-series', stands, owner: true }, pof);
  await write({ op: 'proposeCanon', seriesId: 'gate-series', entries }, pof);
  await write({ op: 'takeOver', gameId: 'next-part', from }, pof);
  assert.deepEqual(calls, [
    { method: 'post', path: '/api/series/gate-series/write', body: { op: 'carry', stands } },
    { method: 'post', path: '/api/series/gate-series/write', body: { op: 'proposeCanon', entries } },
    { method: 'post', path: '/api/games/next-part/status/write', body: { op: 'takeOver', from } },
  ]);
});
