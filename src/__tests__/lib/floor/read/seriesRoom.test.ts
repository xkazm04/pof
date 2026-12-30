import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { expect, it, vi } from 'vitest';
import { GET as GET_PLAN } from '@/app/api/games/[gameId]/floor/route';
import { GET as GET_STREAM } from '@/app/api/games/[gameId]/status/stream/route';
import { doorsOf } from '@/components/floor/rooms/model/doors';
import { CARRY_ROOM } from '@/lib/series/wire';
import { floorGame } from '@/lib/floor/read/game';
import { buildL0 } from '@/lib/floor/read/l0';
import { buildL1 } from '@/lib/floor/read/l1';
import { FloorL0Schema, FloorL1Schema } from '@/lib/floor/types';
import { ensureStatusTables, getStatusDb } from '@/lib/game-status/statusDb';
import { lastStatusSeq, subscribeStatus, type StatusChangedEvent } from '@/lib/game-status/events';
import { RULES_ROOM } from '@/lib/game-status/ruleRoom';
import { setRecords } from '@/lib/game-status/records';
import { registerGame } from '@/lib/games/registered/registeredGames';
import { setCanon, setSeries } from '@/lib/series/seriesWrites';
import { setSeriesRules } from '@/lib/series/seriesRules';

it('draws Carries over only for a series member, with the same counts in its room and a door to its part', () => {
  const db = new Database(':memory:');
  try {
    ensureStatusTables(db);
    const game = () => {
      const read = floorGame('gtai', { db, root: null, snapshot: null });
      if (!read.ok) throw new Error(read.error.error);
      return read.data;
    };
    expect(buildL0(game()).areas.some(({ id }) => id === CARRY_ROOM)).toBe(false);
    expect(setSeries('shore', { series: { title: 'The Shore', parts: [
      { game: 'pof', label: 'Part one', place: 'main' }, { game: 'gtai', label: 'Part two', place: 'main' },
    ] } }, { db }).ok).toBe(true);
    expect(setCanon('shore', { entries: [{
      id: 'flood', kind: 'event', says: 'The harbour flooded.', since: 'pof', about: [], weight: 'open',
      from: { game: 'pof', node: 'event:flood' }, quote: 'The harbour flooded.',
    }] }, { db }).ok).toBe(true);
    const l0 = FloorL0Schema.parse(buildL0(game()));
    const room = FloorL1Schema.parse(buildL1(game(), CARRY_ROOM));
    const metrics = l0.areas.find(({ id }) => id === CARRY_ROOM)?.metrics ?? [];
    expect(metrics.map(({ label, value }) => [label, value])).toEqual([['kept', 0], ['against', 0], ['not said', 1]]);
    expect(room.facts?.map(({ label, value }) => [label, value])).toEqual(metrics.map(({ label, value }) => [label, value]));
    expect(doorsOf(l0, 'gtai', CARRY_ROOM)).toMatchObject([{ label: 'Open the series', href: '/series/shore?part=gtai' }]);
  } finally { db.close(); }
});

it('refreshes conditionally read plans for every member after committed canon and inherited rule writes', async () => {
  const games = ['warm-shore-a', 'warm-shore-b'];
  const series = 'warm-shore';
  const db = getStatusDb();
  for (const id of games) {
    const root = path.join(path.dirname(process.env.POF_DB_PATH!), id);
    fs.mkdirSync(root, { recursive: true });
    fs.writeFileSync(path.join(root, 'pof.game.json'), JSON.stringify({
      format: 'pof.game/1', id, title: id, engine: { kind: 'other', name: 'Bevy' },
    }));
    expect(registerGame(root, { repoRoot: path.join(path.dirname(root), 'poof') })).toMatchObject({ ok: true });
    expect(setRecords(id, { collection: 'fixtures', label: 'Fixtures', records: [{ id: 'flood', name: 'Flood' }] }, { db }).ok).toBe(true);
  }
  expect(setSeries(series, { series: { title: 'The Shore', parts: games.map((game) => ({ game, label: game, place: 'main' })) } }, { db }).ok).toBe(true);
  const versions = new Map<string, string>();
  const plan = async (gameId: string) => {
    const tag = versions.get(gameId);
    const response = await GET_PLAN(new NextRequest(`http://localhost:3000/api/games/${gameId}/floor`, {
      headers: tag ? { 'If-None-Match': tag } : {},
    }), { params: Promise.resolve({ gameId }) });
    if (response.status === 200) versions.set(gameId, response.headers.get('etag')!);
    return response;
  };
  for (const id of games) {
    expect((await plan(id)).status).toBe(200);
    const warm = await plan(id);
    expect(warm.status).toBe(304);
    expect(warm.headers.get('server-timing')).toContain('"kept"');
  }
  const stream = await GET_STREAM(new NextRequest(`http://localhost:3000/api/games/pof/status/stream?after=${Number.MAX_SAFE_INTEGER}`),
    { params: Promise.resolve({ gameId: 'pof' }) });
  const reader = stream.body!.getReader();
  const frames: string[] = [];
  const pump = (async () => {
    const decode = new TextDecoder();
    for (;;) {
      const { value, done } = await reader.read();
      if (done) return;
      frames.push(decode.decode(value));
    }
  })();
  const frame = (type: string) => `data: ${JSON.stringify({ type, series: { id: series, games } })}\n\n`;
  const heard: StatusChangedEvent[] = [];
  const stops = games.map((id) => subscribeStatus(id, lastStatusSeq(id), (event) => heard.push(event)));
  try {
    await vi.waitFor(() => expect(frames).toEqual([': open\n\n', frame('series.current')]));
    expect(setCanon(series, { entries: games.map((game, i) => ({
      id: 'flood-' + i, kind: 'event', says: 'The harbour flooded.', since: games[0], about: [], weight: 'open',
      from: { game, node: 'record:fixtures/flood' }, quote: 'The harbour flooded.',
    })) }, { db }).ok).toBe(true);
    expect(heard.splice(0)).toMatchObject(games.map((gameId) => ({ gameId, series: { id: series, games } })));
    await vi.waitFor(() => expect(frames.slice(2)).toEqual([frame('series.changed')]));
    frames.length = 2;
    for (const id of games) {
      const changed = await plan(id);
      expect(changed.status).toBe(200);
      const model = FloorL0Schema.parse((await changed.json()).data);
      expect(model.areas.find((area) => area.id === CARRY_ROOM)?.metrics).toContainEqual(
        expect.objectContaining({ label: 'not said', value: 1 }));
    }
    expect(setSeriesRules(series, { rules: [{
      id: 'describe', since: games[0], title: 'Describe the flood', collection: 'fixtures',
      must: { kind: 'has', path: 'summary' },
    }] }, { db }).ok).toBe(true);
    expect(heard).toMatchObject(games.map((gameId) => ({ gameId, series: { id: series, games } })));
    await vi.waitFor(() => expect(frames.slice(2)).toEqual([frame('series.changed')]));
    for (const id of games) {
      const changed = await plan(id);
      expect(changed.status).toBe(200);
      const model = FloorL0Schema.parse((await changed.json()).data);
      expect(model.areas.find((area) => area.id === RULES_ROOM)?.metrics).toContainEqual(
        expect.objectContaining({ label: 'broken', value: 1 }));
    }
  } finally {
    for (const stop of stops) stop();
    await reader.cancel();
    await pump;
  }
});
