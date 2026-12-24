/**
 * The story read models of lane MAPS: `quest` and `beat` pages and what the act maps take from the quest packages.
 * The quest is the repository's own `games/gtai/quests/collect-call`; the acts are written through the real door. The
 * game's own repository is never read: its word list (`quest_rules.json`) is a file this test writes.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FloorL2Schema, type FloorL2 } from '@/lib/floor/types';
import { buildL2Index, buildL2Page } from '@/lib/floor/read/l2';
import type { FloorGame } from '@/lib/floor/read/game';
import { questRows } from '@/lib/floor/read/l1/story';
import { internalWords } from '@/lib/floor/read/internalWords';
import { conditionWords } from '@/lib/floor/read/l2/questmap';
import { questDocs } from '@/lib/floor/read/l2/questDocs';
import { countVoices, questVoices, voiceProgress, type VoiceState } from '@/lib/floor/read/l2/questVoice';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { setProduction } from '@/lib/game-status/productionWrites';
import { setMeta } from '@/lib/game-status/writes';

const G = 'gtai';
const T0 = new Date('2026-12-21T10:00:00.000Z');
let db: Database.Database;

/** A game folder with a word list that plays everything `collect-call` asks for. */
const RULES = {
  schema: 'gtai.quest-rules/2',
  verbs: ['evade', 'answer', 'meet', 'fight', 'sabotage'].map((id) => ({ id })),
  conditions: [{ id: 'weapon', values: ['gloria'] }],
  event_tags: ['static-whisper-burst', 'heat-dropping', 'wave-start', 'kill', 'boss-intro', 'robo-tazer-charge', 'robo-tazer-hit', 'crates-burning'].map((id) => ({ id })),
  fail_rules: [{ id: 'rivet_wasted', groups: [['rivet'], ['destroyed']] }],
};
let gameFolder: string;
const writeRules = (rules: unknown): void => writeFileSync(path.join(gameFolder, 'project/data/tables/quest_rules.json'), JSON.stringify(rules));
beforeEach(() => {
  gameFolder = mkdtempSync(path.join(tmpdir(), 'floor-gtai-'));
  mkdirSync(path.join(gameFolder, 'project/data/tables'), { recursive: true });
  writeRules(RULES);
  vi.stubEnv('POF_GAME_ROOT_GTAI', gameFolder);
  db = new Database(':memory:');
  seed();
});
afterEach(() => { db.close(); vi.unstubAllEnvs(); rmSync(gameFolder, { recursive: true, force: true }); });

function seed(): void {
  const o = { db, now: T0 };
  setMeta(G, { pitch: 'Robots', engine: 'godot' }, o);
  const r = setProduction(G, {
    acts: [
      { id: 'act1', label: 'Act 1', beats: [
        { label: 'The pickup', state: 'partial', note: 'Collect Call beat b1-dumpster: Gloria can be picked up' },
        { label: 'Dent switch', state: 'done', note: 'Dent joins at the pier' },
      ] },
      { id: 'act2', label: 'Act 2', beats: [{ label: 'Second district', state: 'todo' }] },
    ],
    characters: [{ id: 'dent', name: 'Dent', role: 'Playable', acts: [], facets: {} }, { id: 'brass', name: 'Brass Halloran', role: 'Weapons', acts: [], facets: {} }],
    inventory: [{ id: 'districts', room: 'art', kind: 'environments', label: 'Districts', items: [{ name: 'Factory Row', state: 'done', act: 'act1' }] }],
  }, o);
  if (!r.ok) throw new Error(r.error);
}
const game = (): FloorGame => ({
  id: G, def: { id: G, title: 'GTAI', engine: { kind: 'web', root: null } }, root: null, snapshot: buildSnapshot(G, T0, { db }), db, now: T0, dataIds: [G],
});
function page<K extends FloorL2['item']['kind']>(kind: K, key: string): Extract<FloorL2['item'], { kind: K }> {
  const p = buildL2Page(game(), kind, key);
  if (!p) throw new Error(`no page ${kind}/${key}`);
  const { item } = FloorL2Schema.parse(p);
  if (item.kind !== kind) throw new Error(item.kind);
  return item as Extract<FloorL2['item'], { kind: K }>;
}

describe('quest pages', () => {
  it('reads the package as beats in order, with lines, cast, reward and the first step that is not done', () => {
    const q = page('quest', 'collect-call');
    expect(q.beats.length).toBe(6);
    expect(q.beats.flatMap((b) => b.scene.lines).length).toBe(23);
    expect(q.voice).toEqual({ lines: 23, final: 0, approved: 0, outdated: 0, recorded: 0, temporary: 0, none: 23 });
    expect(q.reward?.cash).toBe(1500);
    expect(q.production.map((s) => s.key)).toEqual(['council', 'plan', 'guards', 'package', 'voices', 'inGame']);
    expect(q.next).toEqual({ label: 'Voices', detail: '23 lines. Whether they are recorded is not known. Poof does not know the folder of this game.' });
    expect(q.act).toEqual({ id: 'act1', title: 'Act 1', key: 'act:act1' });
  });

  it('says in plain words which story check could not run or did not pass', () => {
    rmSync(path.join(gameFolder, 'project/data/tables/quest_rules.json'));
    expect(page('quest', 'collect-call').next).toEqual({ label: 'Story checks', detail: 'Not checked yet: Uses only what the game can play.' });
    writeRules({ ...RULES, verbs: RULES.verbs.slice(1) });
    expect(page('quest', 'collect-call').next).toEqual({ label: 'Story checks', detail: 'Did not pass: Uses only what the game can play.' });
  });

  it('gives a beat the state of the act beat that names it, and leaves the others unmeasured', () => {
    const q = page('quest', 'collect-call');
    expect(q.beats.map((b) => b.step.state)).toEqual(['partial', 'unknown', 'unknown', 'unknown', 'unknown', 'unknown']);
    expect(q.beats[0].twins).toMatchObject([{ kind: 'beat', key: 'beat:act1:1' }]);
  });

  it('links a speaker to a character only by equal id or equal full name', () => {
    const cast = new Map(page('quest', 'collect-call').cast.map((c) => [c.name, c.character]));
    expect(cast.get('Brass Halloran')).toBe('brass');
    expect(cast.get('Juno Stitch')).toBeUndefined();
  });
});

describe('the voice of a quest line', () => {
  /** A project folder holding one line's sound file, and the voice row that calls the quest's voices temporary or not. */
  const withFile = (note: string, take?: string, quest = 'collect-call'): FloorGame => {
    const root = mkdtempSync(path.join(tmpdir(), 'floor-voice-'));
    roots.push(root);
    mkdirSync(path.join(root, 'voice'));
    writeFileSync(path.join(root, 'voice/rivet-my-hands.ogg'), 'x');
    execFileSync('git', ['-C', root, 'init', '-q']);
    execFileSync('git', ['-C', root, 'add', '.'], { stdio: 'ignore' });
    const o = { db, now: T0 };
    const cur = buildSnapshot(G, T0, { db })?.production;
    setProduction(G, { acts: cur?.acts ?? [], characters: cur?.characters ?? [], inventory: [{ id: 'voice-lines', room: 'sound', kind: 'voice', label: 'Voice lines', items: [{ name: 'Quest 1 collect-call (23 lines)', state: 'partial', note }] }] }, o);
    db.exec('CREATE TABLE voice_takes (gameId TEXT, questId TEXT, lineId TEXT, verdict TEXT)');
    if (take) db.prepare('INSERT INTO voice_takes VALUES (?, ?, ?, ?)').run(G, quest, 'rivet-my-hands', take);
    return { ...game(), root };
  };
  const roots: string[] = [];
  afterEach(() => { for (const r of roots.splice(0)) rmSync(r, { recursive: true, force: true }); });

  it('is temporary when the game\'s own record says so, recorded when nobody does, final only when approved', () => {
    expect(questVoices(withFile('all 23 voiced TEMP (stock voices)')).line('collect-call', 'rivet-my-hands')).toEqual({ state: 'temporary', takes: 0, approved: 0, file: 'voice/rivet-my-hands.ogg' });
    db.exec('DROP TABLE voice_takes');
    expect(questVoices(withFile('all 23 voiced')).line('collect-call', 'rivet-my-hands').state).toBe('recorded');
    db.exec('DROP TABLE voice_takes');
    expect(questVoices(withFile('all 23 voiced TEMP', 'approved')).line('collect-call', 'rivet-my-hands').state).toBe('final');
    expect(questVoices(game()).line('collect-call', 'rivet-line-stopped').state).toBe('none');
  });

  it('does not take the approved take of another quest\'s line with the same id', () => {
    expect(questVoices(withFile('all 23 voiced TEMP', 'approved', 'another-quest')).line('collect-call', 'rivet-my-hands')).toMatchObject({ state: 'temporary', takes: 0 });
  });

  it('names a speaker by the quest\'s own cast, and by the bare id only when nobody knows it', () => {
    const v = questVoices(game());
    const q = questDocs(game())[0];
    const brass = q.characters.find((c) => c.name === 'Brass Halloran');
    expect(v.speaker('collect-call', brass?.id ?? '')).toEqual({ name: 'Brass Halloran', character: 'brass' });
    for (const c of q.characters) expect(v.speaker('collect-call', c.id).name).toBe(c.name);
    expect(v.speaker('collect-call', 'night_clerk')).toEqual({ name: 'Night clerk' });
  });

  it('says how far a set of lines is in one sentence', () => {
    const of = (...s: VoiceState[]) => voiceProgress(countVoices(s.map((state) => ({ state }))));
    expect(of('temporary', 'temporary')).toEqual({ state: 'partial', text: '2 lines: 2 temporary, 0 final.' });
    expect(of('final')).toEqual({ state: 'done', text: '1 line, all with a final voice.' });
    expect(of('none', 'none').state).toBe('missing');
    expect(of().state).toBe('n/a');
  });
});

describe('a quest whose folder was not searched', () => {
  const said = (g: FloorGame) => {
    const p = buildL2Page(g, 'quest', 'collect-call');
    if (p?.item.kind !== 'quest') throw new Error('no quest page');
    const row = questRows(g)[0];
    return { step: p.item.production.find((s) => s.key === 'voices'), room: row.coverage.voice, words: row.detail?.voice, line: p.item.beats[0].scene.lines[0].voice };
  };
  it('is not known on the page, in the room and on its lines, with one sentence; a searched one is missing', () => {
    const lost = said(game());
    expect(lost).toMatchObject({ step: { state: 'unknown' }, room: 'unknown', line: 'unknown' });
    expect(lost.words).toBe(lost.step?.detail);
    const root = mkdtempSync(path.join(tmpdir(), 'floor-searched-'));
    try {
      execFileSync('git', ['-C', root, 'init', '-q']);
      writeFileSync(path.join(root, 'a.txt'), 'x');
      execFileSync('git', ['-C', root, 'add', '.'], { stdio: 'ignore' });
      const looked = said({ ...game(), root });
      expect(looked).toMatchObject({ step: { state: 'missing' }, room: 'missing', line: 'none' });
      expect(looked.words).toBe(looked.step?.detail);
    } finally { rmSync(root, { recursive: true, force: true }); }
  });
});

describe('the rooms\' quest rows', () => {
  it('take a beat\'s state from the act beat that names it, and the steps from the page', () => {
    const rows = questRows(game());
    const page1 = page('quest', 'collect-call');
    expect((rows[0].steps as { status: string }[]).map((s) => s.status)).toEqual(page1.production.map((s) => s.state));
    expect(rows[1]).toMatchObject({ actBeat: 'beat:act1:1', coverage: { quest: 'partial' } });
    expect(rows[2].actBeat).toBeUndefined();
    expect(rows[2].coverage.quest).toBe('unknown');
  });
});

describe('beat pages', () => {
  it('opens every beat row of the acts and the quest', () => {
    const ix = buildL2Index(game());
    expect(Object.keys(ix.acts)).toEqual(expect.arrayContaining(['beat:act1:1', 'beat:act1:2', 'beat:act2:1', 'quest:collect-call', 'qbeat:collect-call:b1-dumpster']));
    expect(ix.quests['quest:collect-call']).toEqual([{ kind: 'quest', key: 'collect-call' }]);
    for (const [row, [d]] of Object.entries(ix.acts)) if (d.kind === 'beat') expect(buildL2Page(game(), 'beat', d.key), row).not.toBeNull();
  });

  it('shows the quest scene when the note names the quest beat, and only the record\'s own words otherwise', () => {
    const cited = page('beat', 'beat:act1:1');
    expect(cited.scene?.lines.length).toBeGreaterThan(0);
    expect(cited.twins.map((t) => t.key)).toEqual(['collect-call', 'qbeat:collect-call:b1-dumpster']);
    const thin = page('beat', 'beat:act1:2');
    expect(thin.scene).toBeUndefined();
    expect(thin.cast.map((c) => c.id)).toEqual(['dent']);
    expect(thin.gaps.length).toBe(3);
    expect(thin.steps.map((x) => x.key)).toEqual(['beat:act1:1', 'beat:act1:2']);
  });

  it('answers null for a beat that does not exist', () => {
    expect(buildL2Page(game(), 'beat', 'beat:act1:9')).toBeNull();
    expect(buildL2Page(game(), 'beat', 'qbeat:collect-call:nope')).toBeNull();
    expect(buildL2Page(game(), 'quest', 'nope')).toBeNull();
  });
});

describe('conditions of a designed quest', () => {
  it('are read without engine tags, and left out when they only name code', () => {
    expect(conditionWords('Vael dies player-attributed, no terminal set -> Ability.Quest.EmberPact.Betray')).toBe('Vael dies player-attributed, no terminal set');
    expect(conditionWords('forge_pact -> Ability.Quest.EmberPact.Forge')).toBeUndefined();
    expect(conditionWords('EmberPactIntro re-offers the contract on vael_offer_return, same two gates')).toBeUndefined();
  });
});

describe('act maps', () => {
  it('name every act with its progress, carry the lines the quest states, and draw no edge', () => {
    const m = page('questmap', 'act:act1') as unknown as Record<string, unknown> & { nodes: Record<string, unknown>[]; edges: unknown[] };
    expect(m.acts).toEqual([{ key: 'act:act1', title: 'Act 1', beats: 2, done: 0, reported: 1, partial: 1, todo: 0 }, { key: 'act:act2', title: 'Act 2', beats: 1, done: 0, reported: 0, partial: 0, todo: 1 }]);
    expect(m.edges).toEqual([]);
    expect(Array.isArray(m.nodes[0].lines)).toBe(true);
    expect(m.nodes[1].lines).toBeUndefined();
    expect(m.links).toEqual([{ kind: 'quest', key: 'collect-call', desc: 'Quest in this act' }, { kind: 'zone', key: 'districts-1', desc: 'Place in this act' }]);
  });
});

describe('no code names on a story page', () => {
  /** Fields a page reads by, or shows under Sources only. */
  const BEHIND = new Set(['id', 'key', 'path', 'l1', 'kind', 'source', 'sources', 'loreSource', 'recordNote', 'written', 'speaker', 'character', 'image', 'map', 'rule']);
  const said = (v: unknown, key = ''): [string, string][] => (typeof v === 'string' ? [[key, v]]
    : Array.isArray(v) ? v.flatMap((x) => said(x, key))
      : v && typeof v === 'object' ? Object.entries(v).flatMap(([k, x]) => (BEHIND.has(k) ? [] : said(x, k))) : []);
  it('whatever the plan writes into its notes', () => {
    const o = { db, now: T0 };
    const r = setProduction(G, {
      acts: [{ id: 'act1', label: 'Act 1', beats: [
        { label: 'Fight', state: 'partial', note: 'wave dale_patrol: 6 patrol cops; docs/bosses/krump.md; only cash carries (CampaignState)' },
        { label: 'Tests', state: 'done', note: 'quest-collect-call.json all 6 beats reached; n18-districts' },
      ] }],
      characters: [], inventory: [{ id: 'districts', room: 'art', kind: 'environments', label: 'Districts', items: [{ name: 'Mixed + turf_a zones', state: 'partial', note: 'turf_point.json; dock_9 stands (d5/roofs, v32)' }] }],
    }, o);
    if (!r.ok) throw new Error(r.error);
    const kinds = new Map(Object.values(buildL2Index(game())).flatMap((x) => Object.values(x).flat()).map((e) => [`${e.kind} ${e.key}`, e]));
    // An act map keeps each beat's note as written for its Sources and draws `summary`.
    const drawn = (e: { kind: string }, k: string) => !(e.kind === 'questmap' && k === 'note');
    const pages = [...kinds.values()].filter((e) => ['quest', 'beat', 'questmap', 'zone'].includes(e.kind));
    expect(new Set(pages.map((e) => e.kind)).size).toBe(4);
    const bad = pages.flatMap((e) => said(buildL2Page(game(), e.kind, e.key)?.item).filter(([k]) => drawn(e, k)).flatMap(([k, t]) => internalWords(t).map((w) => `${e.kind} ${e.key} ${k}: ${w}`)));
    expect(bad).toEqual([]);
    expect(page('beat', 'beat:act1:1').evidence).toBe('6 patrol cops; only cash carries');
  });
});
