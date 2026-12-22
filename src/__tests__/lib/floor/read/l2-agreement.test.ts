/**
 * A record has one state and one set of figures: its page, its row in the room and the tile must say the same. Every
 * case here is a fact two readers once worked out for themselves.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StatusSnapshot } from '@pof-std/contracts';
import { buildL2Index, buildL2Page } from '@/lib/floor/read/l2';
import { buildL1 } from '@/lib/floor/read/l1';
import { gameCatalogs } from '@/lib/floor/read/l2/catalog';
import { faceOf } from '@/lib/floor/read/l2/face';
import { linkTo } from '@/lib/floor/read/l2/graph/built';
import { questVoices } from '@/lib/floor/read/l2/questVoice';
import { readGameTheme } from '@/lib/floor/read/theme';
import { rtaiThemeFixture } from '@/lib/floor/fixtures';
import { floorGame, type FloorGame } from '@/lib/floor/read/game';
import type { L2Kind } from '@/lib/floor/types';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { createVoiceDb } from '@/lib/voice/voice-db';
import { setProduction } from '@/lib/game-status/productionWrites';
import { setMeta } from '@/lib/game-status/writes';
import { REGISTERED_GAME_SHAPE } from '@/lib/games/registry';
import { deleteArtifact, upsertArtifact } from '@/lib/pipeline-artifacts-db';

const G = 'gtai';
const T0 = new Date('2026-12-21T10:00:00.000Z');
type Production = NonNullable<StatusSnapshot['production']>;
let db: Database.Database;
/** `<base>/game` is the game folder, `<base>/lane` a work folder of it that the runner root names. */
let base: string;

beforeEach(() => {
  base = mkdtempSync(path.join(tmpdir(), 'floor-agree-'));
  for (const d of ['game/project/data/tables', 'lane/project/data/tables', 'gtai-eve']) mkdirSync(path.join(base, d), { recursive: true });
  writeFileSync(path.join(base, 'gtai-eve/night.json'), JSON.stringify({ common: 'x', lanes: [{ id: 'gunplay', cwd: path.join(base, 'lane'), brief: 'x', model: 'm', effort: 'high', iterMin: 45 }] }));
  vi.stubEnv('POF_GAME_ROOT_GTAI', path.join(base, 'game'));
  vi.stubEnv('POF_GAME_RUNNER_ROOTS_GTAI', path.join(base, 'gtai-eve'));
  vi.stubEnv('APPDATA', path.join(base, 'no-appdata'));
  db = new Database(':memory:');
  setMeta(G, { pitch: 'Robots', engine: 'godot' }, { db, now: T0 });
});
afterEach(() => { db.close(); vi.unstubAllEnvs(); rmSync(base, { recursive: true, force: true }); });

function game(p: { characters?: unknown[]; inventory?: unknown[]; acts?: unknown[] }): FloorGame {
  const r = setProduction(G, { acts: [], characters: [], inventory: [], ...p } as unknown as Production, { db, now: T0 });
  if (!r.ok) throw new Error(r.error);
  return {
    id: G, def: { id: G, title: 'GTAI', engine: { kind: 'web', root: null }, ...REGISTERED_GAME_SHAPE }, root: path.join(base, 'game'), snapshot: buildSnapshot(G, T0, { db }), db, now: T0, dataIds: [G],
  };
}
const page = (g: FloorGame, kind: L2Kind, key: string) => buildL2Page(g, kind, key)?.item as unknown as Record<string, unknown> | undefined;
const row = (g: FloorGame, node: string, id: string) => buildL1(g, node)?.rows.find((r) => r.id === id);

describe('the combat tables', () => {
  it('are one set for the room, the list of pages and the page, whichever work folder holds them', () => {
    writeFileSync(path.join(base, 'lane/project/data/tables/powers.json'), JSON.stringify({ powers: [{ id: 'overclock', duration_s: 4, cooldown_s: 20, madness_cost: 10 }] }));
    const g = game({});
    expect(row(g, 'abilities', 'power:overclock')).toBeDefined();
    expect(buildL2Index(g).abilities?.['power:overclock']).toEqual([{ kind: 'ability', key: 'power:overclock' }]);
    expect(page(g, 'ability', 'power:overclock')?.stats).toMatchObject({ duration_s: 4, cooldown_s: 20 });
  });
});

describe('an item that does not apply', () => {
  it('counts for neither the row nor the page of a character', () => {
    const facet = (...states: string[]) => ({ items: states.map((state, i) => ({ label: `Item ${i + 1}`, state })) });
    const g = game({ characters: [{ id: 'dent', name: 'Dent', role: 'Playable', acts: [], facets: { visual: facet('done', 'na'), animation: facet('na'), sound: facet('todo', 'na') } }] });
    const at = page(g, 'character', 'dent')?.coverageL1 as Record<string, string>;
    expect(at).toEqual({ art: 'done', animations: 'n/a', audio: 'missing' });
    expect(row(g, 'characters', 'dent')?.coverage).toMatchObject(at);
    expect(row(g, 'characters', 'dent')?.detail).toMatchObject({ art: 'Item 1: done; Item 2: n/a' });
  });
});

describe('an item called done whose picture has left the game folder', () => {
  const list = (kind: string) => [{ id: 'list', room: kind === 'music' ? 'sound' : 'art', kind, label: 'List', items: [{ name: 'Gloria', state: 'done', image: { path: 'art/gone.png' } }, { name: 'Bat', state: 'todo' }] }];
  it.each([['weapons', 'weapon'], ['music', 'audio'], ['props', 'asset']] as const)('%s: is partial in the room and on its page', (kind, page1) => {
    const g = game({ inventory: list(kind) });
    const states = ['list-1', 'list-2'].map((id) => [Object.values(row(g, 'list', id)?.coverage ?? {})[0], page(g, page1, id)?.state]);
    expect(states).toEqual([['partial', 'partial'], ['missing', 'missing']]);
  });
});

describe('work made outside the steps of its pipeline', () => {
  const pof = floorGame('pof');
  if (!pof.ok) throw new Error(pof.error.error);
  it.each([['dialog-trees', 'graph'], ['music', 'audio'], ['props', 'pipeline']] as const)('%s: starts the record in the room and on its page', (node, kind) => {
    const g = pof.data;
    const room = buildL1(g, node);
    const id = room?.rows.find((r) => Object.values(r.coverage).every((c) => c === 'missing' || c === 'unknown'))?.id ?? '';
    expect(id).not.toBe('');
    upsertArtifact({ catalogId: node, entityId: id, step: 'An old step', data: {}, ueAssets: [], status: 'pass', reason: 'test', updatedAt: T0.toISOString() });
    try {
      const fresh = { ...g };
      expect(Object.values(row(fresh, node, id)?.coverage ?? {})).toContain('partial');
      expect(page(fresh, kind, id)?.state).toBe('partial');
    } finally { deleteArtifact(node, id, 'An old step'); }
  });
});

describe('a link one record writes to another', () => {
  it('names the kind of page the other record really opens, for every catalog', () => {
    const g = floorGame('pof');
    if (!g.ok) throw new Error(g.error.error);
    const cats = gameCatalogs(g.data);
    const dead = Object.entries(buildL2Index(g.data)).filter(([node]) => cats.has(node)).flatMap(([node, rows]) =>
      Object.entries(rows).filter(([id, pages]) => !linkTo(node, id, '').some((l) => pages.some((p) => p.kind === l.kind && p.key === l.key))).map(() => node));
    expect([...new Set(dead)]).toEqual([]);
  });
});

describe('the written lines', () => {
  it('are the ones the quest still has, in the Dialogue view as on the character page', () => {
    createVoiceDb(db);
    const line = db.prepare("INSERT INTO voice_lines (gameId, questId, lineId, speaker, text, textHash, questOrder, lineOrder, present, syncedAt) VALUES (?, 'q1', ?, 'dent', ?, 'h', 0, ?, ?, 0)");
    line.run(G, 'stays', 'Still here.', 0, 1);
    line.run(G, 'gone', 'Cut from the quest.', 1, 0);
    const g = game({ characters: [{ id: 'dent', name: 'Dent', role: 'Playable', acts: [], facets: {} }] });
    expect(buildL1(g, 'dialogue')?.rows.map((r) => r.id)).toEqual(['stays']);
    expect(JSON.stringify(page(g, 'character', 'dent'))).not.toContain('Cut from the quest');
  });
});

describe('a picture named by its asset id', () => {
  it('is the game\'s own file, not the one a bound game keeps under the same id', () => {
    mkdirSync(path.join(base, 'game/art'));
    for (const f of ['own.png', 'other.png']) writeFileSync(path.join(base, 'game/art', f), 'x');
    const put = db.prepare('INSERT INTO gs_assets (game_id, id, name, path) VALUES (?, ?, ?, ?)');
    put.run(G, 'hero-shot', 'Hero', 'art/own.png');
    put.run('aaa', 'hero-shot', 'Hero', 'art/other.png');
    const g = { ...game({ inventory: [{ id: 'list', room: 'art', kind: 'weapons', label: 'List', items: [{ name: 'Gloria', state: 'done', image: { asset: 'hero-shot' } }] }] }), dataIds: [G, 'aaa'] };
    expect(row(g, 'list', 'list-1')?.image).toBe('art/own.png');
    const media = (page(g, 'weapon', 'list-1')?.pipeline as { media?: { path: string }[] }[]).flatMap((s) => s.media ?? []);
    expect(media.map((m) => m.path)).toEqual(['art/own.png']);
  });
});

describe('the lines of a character', () => {
  it('are the ones its quest gives it by name, whatever id the quest uses', () => {
    createVoiceDb(db);
    db.prepare("INSERT INTO voice_lines (gameId, questId, lineId, speaker, text, textHash, questOrder, lineOrder, syncedAt) VALUES (?, 'collect-call', 'mertz-hello', 'quartermaster-mertz', 'Sign here.', 'h', 0, 0, 0)").run(G);
    db.prepare("INSERT INTO voice_voices (id, gameId, characterId, name, source, status, createdAt, updatedAt) VALUES ('v1', ?, 'quartermaster-mertz', 'Gravel', 'designed', 'cast', 0, 0)").run(G);
    const g = game({ characters: [{ id: 'mertz', name: 'Quartermaster Duane Mertz', role: 'Merchant', acts: [], facets: {} }] });
    expect(buildL1(g, 'dialogue')?.rows[0]).toMatchObject({ speaker: 'mertz', coverage: { speakerCast: 'done' } });
    const voice = (page(g, 'character', 'mertz')?.pipeline as { key: string; bullets?: { text: string }[]; note?: string }[]).find((s) => s.key === 'voice');
    expect(voice?.bullets?.map((b) => b.text)).toEqual(['Sign here.']);
    expect(voice?.note).toContain('Gravel');
  });
});

describe('a quest line that stands in no beat, and one that stands in two', () => {
  it('counts once for the quest, and for every beat that has it', () => {
    const dir = path.join(base, 'pof/games/gtai/quests/collect-call');
    mkdirSync(dir, { recursive: true });
    const quest = JSON.parse(readFileSync(path.resolve('games/gtai/quests/collect-call/quest.json'), 'utf8')) as { beats: { id: string; lineIds: string[] }[]; lines: { id: string }[] };
    const [first, second] = quest.beats;
    const [alone, ...shared] = first.lineIds;
    expect(shared).toHaveLength(2);
    first.lineIds = first.lineIds.filter((x) => x !== alone);
    second.lineIds = [...second.lineIds, ...shared];
    writeFileSync(path.join(dir, 'quest.json'), JSON.stringify(quest));
    vi.stubEnv('POF_GAMES_ROOT', path.join(base, 'pof'));
    const g = game({});
    expect(row(g, 'quests', 'quest:collect-call')?.lines).toBe(quest.lines.length);
    expect((page(g, 'quest', 'collect-call')?.voice as { lines: number }).lines).toBe(quest.lines.length);
    for (const b of [first, second]) expect(row(g, 'quests', `qbeat:collect-call:${b.id}`)?.detail?.voice, b.id).toMatch(new RegExp(`^${b.lineIds.length} line`));
  });
});

describe('the script of a character', () => {
  it('is called done only when its step is, and says what is open when it is not', () => {
    const pof = floorGame('pof');
    if (!pof.ok) throw new Error(pof.error.error);
    const id = buildL1(pof.data, 'characters')?.rows[0]?.id ?? '';
    const voice = (step: string, status: 'pass' | 'pending') => {
      upsertArtifact({ catalogId: 'characters', entityId: id, step, data: { lines: ['Who goes there?'] }, ueAssets: [], status, reason: 'waiting for the owner', updatedAt: T0.toISOString() });
      try {
        const p = page({ ...pof.data }, 'character', id);
        const said = (p?.steps as { name: string; reason: string }[]).find((s) => s.name === step)?.reason ?? '-';
        return { note: (p?.pipeline as { key: string; note?: string }[]).find((s) => s.key === (step === 'VO' ? 'voice' : 'concept'))?.note, said };
      } finally { deleteArtifact('characters', id, step); }
    };
    expect(voice('VO', 'pass').note).toBe('The script is done; none of its lines is recorded.');
    const open = voice('VO', 'pending');
    expect(open.note).toBe(`A script is written; none of its lines is recorded. ${open.said}`);
    const art = voice('Concept 2D Art', 'pending');
    expect(art.note).toBe(`Concept art was produced; no picture of it is attached to the game. ${art.said}`);
  });
});

describe('the look a game brings', () => {
  it('is on the graphics page only when Poof can use it', () => {
    const look = (dir: string) => {
      writeFileSync(path.join(base, 'game/pof.theme.json'), JSON.stringify({ ...rtaiThemeFixture(), label: 'Neon', art: { ...rtaiThemeFixture().art!, dir } }));
      return { used: readGameTheme(path.join(base, 'game')).ok, set: page(game({}), 'graphics', '_game')?.artStyle as { label?: string; note?: string } };
    };
    mkdirSync(path.join(base, 'game/look'));
    expect(look('look')).toMatchObject({ used: true, set: { label: 'Neon' } });
    const outside = look('../lane');
    expect(outside.used).toBe(false);
    expect(outside.set.label).toBeUndefined();
    expect(outside.set.note).toBe('This game\u2019s own look cannot be used: its file has a mistake. Poof shows the game in the standard look.');
  });
});

describe('a quest that a check stopped', () => {
  it('names the check in words, as the step under it does', () => {
    const dir = path.join(base, 'pof/games/gtai/quests/collect-call');
    mkdirSync(dir, { recursive: true });
    const quest = JSON.parse(readFileSync(path.resolve('games/gtai/quests/collect-call/quest.json'), 'utf8')) as { lines: { speaker: string }[] };
    quest.lines[0].speaker = 'nobody-at-all';
    writeFileSync(path.join(dir, 'quest.json'), JSON.stringify(quest));
    vi.stubEnv('POF_GAMES_ROOT', path.join(base, 'pof'));
    const p = page(game({}), 'quest', 'collect-call') as unknown as { blockers: { title: string }[]; production: { key: string; detail?: string }[] };
    expect(p.production.find((s) => s.key === 'guards')?.detail).toBe('Did not pass: The lines read well.');
    expect(p.blockers.map((b) => b.title)).toEqual(['Did not pass: The lines read well']);
  });
});

describe('a sound row that names a quest', () => {
  it('is about that quest, not about one whose id is a part of its name', () => {
    createVoiceDb(db);
    const line = db.prepare("INSERT INTO voice_lines (gameId, questId, lineId, speaker, text, textHash, questOrder, lineOrder, syncedAt) VALUES (?, ?, ?, 'rivet', ?, 'h', 0, 0, 0)");
    line.run(G, 'dock', 'dock-hello', 'At the dock.');
    line.run(G, 'dock-run', 'run-hello', 'On the run.');
    mkdirSync(path.join(base, 'game/voice'));
    writeFileSync(path.join(base, 'game/voice/dock-hello.ogg'), 'x');
    execFileSync('git', ['-C', path.join(base, 'game'), 'init', '-q']);
    execFileSync('git', ['-C', path.join(base, 'game'), 'add', '.'], { stdio: 'ignore' });
    const g = game({ inventory: [{ id: 'voice', room: 'sound', kind: 'voice', label: 'Voice', items: [{ name: 'Quest 2 dock-run (1 line)', state: 'partial', note: 'all voiced TEMP' }] }] });
    expect((page(g, 'audio', 'voice-1')?.script as { text: string }[]).map((l) => l.text)).toEqual(['On the run.']);
    expect(questVoices(g).line('dock', 'dock-hello').state).toBe('recorded');
  });
});

describe('a character picture that Poof keeps for the game', () => {
  it('is measured where it is, so a strip of poses is drawn as a strip', () => {
    vi.stubEnv('POF_DB_PATH', path.join(base, 'pof.db'));
    const png = Buffer.alloc(33);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]).copy(png);
    png.writeUInt32BE(1200, 16); png.writeUInt32BE(200, 20);
    const at = (dir: string, file: string) => { mkdirSync(path.join(dir, 'media'), { recursive: true }); writeFileSync(path.join(dir, 'media', file), png); };
    at(path.join(base, 'game'), 'own.png');
    at(path.join(base, `games/${G}`), 'kept.png');
    const g = game({});
    expect(faceOf(g, { path: 'media/own.png' })).toEqual({ image: 'media/own.png', strip: true });
    expect(faceOf(g, { path: 'media/kept.png' })).toEqual({ image: 'media/kept.png', strip: true });
  });
});
