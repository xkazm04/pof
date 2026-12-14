import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { GET as image } from '@/app/api/games/blueprint/art/route';
import { GET as collection } from '@/app/api/games/blueprint/cast/route';
import { POST as save } from '@/app/api/games/blueprint/draft/route';
import { castDraftResultSchema } from '@/lib/games/blueprint/cast';
import { readCast } from '@/lib/games/blueprint/server/cast';
import { GTAI_CAST } from '@/lib/games/gtai-quest/campaignBaseline';
import { getVoiceDb } from '@/lib/voice/conn';
import { insertVoice, listVoices } from '@/lib/voice/voice-db';
import { insertCandidate, insertRound } from '@/lib/voice/castingDb';
import { writeQuest } from '@/__tests__/catalog/contractsFixture';

vi.hoisted(() => {
  process.env.POF_DB_PATH = ':memory:';
  delete process.env.POF_OPERATOR_TOKEN;
  delete process.env.POF_GAMES_ROOT;
  delete process.env.POF_GAME_ART_GTAI;
});

const request = (body: unknown, origin = 'http://localhost') => new Request('http://localhost/api/games/blueprint/draft', {
  method: 'POST', headers: { origin, host: 'localhost' }, body: JSON.stringify(body),
});
const rivet = { id: 'rivet', game: 'gtai', revision: 0 };
const find = async (id: string) => {
  const person = (await readCast()).people.find((p) => p.id === id);
  if (!person) throw new Error('Missing test sheet ' + id);
  return person;
};

beforeAll(() => {
  const db = getVoiceDb();
  insertVoice(db, {
    gameId: 'gtai', id: 'voice-one', characterId: 'rivet', name: 'Lead', designPrompt: 'Fast and nervous',
    status: 'cast', source: 'designed', providerVoiceId: null, previews: [], createdAt: 1, updatedAt: 2,
  });
  insertRound(db, {
    id: 'first', gameId: 'gtai', characterId: 'rivet', roundNo: 1, brief: 'Find the lead',
    sampleText: 'Does this work?', model: 'test', status: 'cast', ownerNote: 'Keep', createdAt: 1, closedAt: 2,
  });
  insertCandidate(db, {
    voiceId: 'voice-one', roundId: 'first', label: 'Lead', seed: 777, parentVoiceId: null,
    verdict: 'cast', note: 'Read this faster', verdictAt: 2,
  });
});
afterEach(() => vi.unstubAllEnvs());
afterAll(() => getVoiceDb().close());

describe('Cast project readers', () => {
  it('resolves registered, quest, study and seed people and keeps proposed placements distinct', async () => {
    const data = await readCast();
    const gtai = data.people.filter((p) => p.game === 'gtai');
    expect(gtai.filter((p) => !p.extra).map((p) => p.id)).toEqual(GTAI_CAST.map((c) => c.id));
    expect(gtai.some((p) => p.kind === 'setpiece' && p.images.length)).toBe(true);
    expect(gtai.find((p) => p.id === 'nurse')).toMatchObject({
      alias: 'Juno Stitch', production: { catalog: 'contracts', id: 'gtai-collect-call' },
    });
    expect(gtai.find((p) => p.id === 'don-fax')?.links).toEqual(expect.arrayContaining([
      expect.objectContaining({ source: 'Open candidate', act: 'act3' }),
      expect.objectContaining({ source: 'Speaker', act: 'act1', node: 'quest.collect-call.play' }),
    ]));
    expect(data.people.find((p) => p.id === 'char-captain-vael')).toMatchObject({
      game: 'pof', production: { catalog: 'characters', id: 'char-captain-vael' },
    });
    expect(new Set(data.acts.flatMap((act) => act.ids))).toEqual(new Set(gtai.map((p) => p.id)));
    expect(data.groups.flatMap((group) => group.ids).sort()).toEqual(data.people.map((p) => p.id).sort());
  });

  it('joins live candidate verdicts, including the owner note, without exposing local preview files', async () => {
    const p = await find('rivet');
    expect(p.voice).toMatchObject({ name: 'Lead', seed: 777, verdict: 'cast', ownerNote: 'Read this faster' });
    expect(p.voice).not.toHaveProperty('previews');
    expect(p.rounds[0]?.voices).toEqual([p.voice]);
    expect(p.docs.find((doc) => doc.title === 'Casting log')?.text).toContain('Read this faster');
  });

  it('reads new quest packages from the configured root without writing to the Voice queue', async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'pof-test-cast-'));
    try {
      vi.stubEnv('POF_GAMES_ROOT', root);
      writeQuest(root, 'test-office');
      const clerk = await find('clerk-7');
      expect(clerk.images).toEqual([]);
      expect(clerk.links[0]).toMatchObject({ node: 'quest.test-office', source: 'Quest roster' });
      expect((await find('don-fax')).lines[0]).toMatchObject({ beatTitle: 'Briefing', text: 'Jam it.' });
      expect(getVoiceDb().prepare('SELECT * FROM voice_lines').all()).toEqual([]);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('serves actual thumbnails with validators and refuses paths and absent files', async () => {
    const portrait = (await find('rivet')).portrait;
    if (!portrait) throw new Error('Missing Rivet concept');
    const url = 'http://localhost' + portrait.thumbnail;
    const thumb = await image(new Request(url));
    expect(thumb.headers.get('Content-Type')).toBe('image/webp');
    expect((await thumb.arrayBuffer()).byteLength).toBeGreaterThan(0);
    const headers = { 'If-None-Match': thumb.headers.get('etag') ?? '' };
    expect((await image(new Request(url, { headers }))).status).toBe(304);
    expect((await image(new Request('http://localhost/?image=../pitch.md'))).status).toBe(400);
    expect((await image(new Request('http://localhost/?image=unknown~nothing'))).status).toBe(404);
  });
});

describe('Cast working copies', () => {
  it('refuses a browser run against the wrong database before accepting an edit', async () => {
    const body = request({ ...rivet, draft: { bio: 'Do not write' } });
    body.headers.set('X-PoF-DB', 'another-database');
    expect((await collection(new Request('http://localhost/api/games/blueprint/cast', { headers: body.headers }))).status).toBe(409);
    expect((await save(body)).status).toBe(409);
    expect((await find('rivet')).revision).toBe(0);
  });

  it('rejects unauthorized writes, nonexistent sheets, foreign images, generated documents and bad payloads', async () => {
    expect((await save(request({ ...rivet, draft: null }, 'https://other.invalid'))).status).toBe(403);
    expect((await save(request({ ...rivet, game: 'pof', draft: null }))).status).toBe(404);
    for (const draft of [{ files: ['https://other.invalid'] }, { docs: { 'Casting log': 'Override' } },
      { decision: 'Approved' }, { notes: 7 }, { look: { status: 'approved' } }]) {
      expect((await save(request({ ...rivet, draft }))).status).toBe(400);
    }
  });

  it('saves, reloads, restores and undoes exactly one character, rejecting a stale editor', async () => {
    const original = await find('rivet');
    const voices = listVoices(getVoiceDb(), 'gtai');
    const image = (await find('king')).images[0];
    if (!image) throw new Error('Missing King concept');
    const draft = {
      bio: 'Working biography', notes: 'Review', files: [image.file], decision: 'Request rework',
      requests: ['Portrait'], reviews: { [image.file]: { value: 'Keep', note: 'Pose only' } },
    };
    const response = await save(request({ ...rivet, draft }));
    expect(response.status).toBe(200);
    const saved = castDraftResultSchema.parse((await response.json()).data);
    expect(saved).toEqual({ ...rivet, revision: 1, draft });
    expect(await find('rivet')).toEqual({ ...original, ...saved });
    const other = { ...rivet, id: 'king', draft: { files: [], note: 'Keep private' } };
    expect((await save(request(other))).status).toBe(200);
    expect((await save(request({ ...saved, draft: null }))).status).toBe(200);
    expect(await find('rivet')).toEqual({ ...original, revision: 2 });
    expect((await save(request(saved))).status).toBe(409);
    expect((await save(request({ ...saved, revision: 2 }))).status).toBe(200);
    expect(await find('rivet')).toEqual({ ...original, revision: 3, draft });
    expect((await find('king')).draft).toEqual(other.draft);
    expect(listVoices(getVoiceDb(), 'gtai')).toEqual(voices);
  });
});
