/**
 * The quest the game plays: every page takes the game's copy when it exists and reads, else Poof's working copy, says
 * which, and names what differs in plain words. Real guards; Poof's folder and the game's are temp folders.
 */
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { listQuestIds, readShownLedger, readShownQuest } from '@/lib/games/quests/questCopies';
import { questDiffers } from '@/lib/games/quests/questDiffers';
import { contractsLedger } from '@/lib/games/quests/questLedger';
import { questStamp } from '@/lib/games/quests/questStamp';
import { questPackage, write, writeQuest } from './questFixture';

const BASE = `${process.env.TEMP || process.env.TMPDIR || '/tmp'}/pof-test-questcopies-${process.pid}-${Date.now()}`;
let n = 0;
let root = '';
let game = '';
beforeEach(() => {
  root = `${BASE}/poof${++n}`;
  game = `${BASE}/game${n}`;
  fs.mkdirSync(game, { recursive: true });
  process.env.POF_GAME_ROOT_GTAI = game;
});
afterAll(() => { delete process.env.POF_GAME_ROOT_GTAI; fs.rmSync(BASE, { recursive: true, force: true }); });

const inGame = (id: string, body: string | object) => write(game, `project/quests/${id}/quest.json`, body);
const withSound = (id: string, over = {}) => questPackage(id, { lines: [{ ...questPackage(id).lines[0], audio: 'res://a.ogg' }], ...over });
const row = (id: string) => contractsLedger(root).find((r) => r.questId === id)!;

describe('the shown copy of a quest', () => {
  it('is the game\u2019s copy when it reads, with a byte order mark too, and says what differs', () => {
    writeQuest(root, 'q');
    inGame('q', `\uFEFF${JSON.stringify(withSound('q', { title: 'As played', autosavePoints: [{ id: 'as-b1', beat: 'b1', at: 'start', why: 'Other words.' }] }))}`);
    const r = row('q');
    expect(r.title).toBe('As played');
    expect(r.snapshot.origin).toEqual({ from: 'game', file: 'project/quests/q/quest.json', differs: ['the reasons of 1 save point', 'the sound of 1 line', 'the title'] });
    // A recorded line is a reserved line; art and the judge report are still Poof's.
    expect(r.snapshot.package.lines).toMatchObject({ total: 1, reserved: 1, recorded: 1, unreserved: [] });
    expect(r.snapshot.package.newCharacters[0].art).toEqual(['games/gtai/quests/q/art/clerk-7-parts.png']);
    expect(r.snapshot.guards.judge.otherWords).toBeUndefined();
  });

  it('says how many shown lines the judge read with other words', () => {
    writeQuest(root, 'q');
    inGame('q', questPackage('q', { lines: [{ ...questPackage('q').lines[0], text: 'Jam it now.' }] }));
    expect(row('q').snapshot.guards.judge.otherWords).toBe(1);
  });

  it('is quiet when the copies differ in key order and spacing only', () => {
    writeQuest(root, 'q');
    inGame('q', JSON.stringify(Object.fromEntries(Object.entries(questPackage('q')).reverse()), null, 4));
    expect(row('q').snapshot.origin).toEqual({ from: 'game', file: 'project/quests/q/quest.json' });
  });

  it('is Poof\u2019s copy when the game has none, or no folder at all, without an error', () => {
    writeQuest(root, 'q');
    expect(row('q').snapshot.origin).toEqual({ from: 'poof', file: 'games/gtai/quests/q/quest.json' });
    process.env.POF_GAME_ROOT_GTAI = `${BASE}/not-there`;
    expect(row('q').snapshot.origin).toEqual({ from: 'poof', file: 'games/gtai/quests/q/quest.json' });
  });

  it('lists the quests of both folders', () => {
    writeQuest(root, 'ours');
    inGame('theirs', questPackage('theirs'));
    fs.mkdirSync(path.join(game, 'project/quests/empty'), { recursive: true });
    expect(listQuestIds(root)).toEqual(['ours', 'theirs']);
    expect(readShownLedger(root).quests.map((q) => q.id)).toEqual(['ours', 'theirs']);
    expect(row('theirs').snapshot.origin.from).toBe('game');
  });

  it('shows Poof\u2019s copy and why when the game\u2019s is being written, and no other quest fails', () => {
    writeQuest(root, 'q');
    writeQuest(root, 'other');
    inGame('q', '{ "schema": "gtai.quest/1", "id": "q", ');
    const r = row('q');
    expect(r.snapshot.origin.from).toBe('poof');
    expect(r.snapshot.origin.unreadable).toEqual({ copy: 'game', why: expect.stringMatching(/not (finished|written as JSON)/) });
    expect(r.snapshot.plan.parsed).toBe(true);
    expect(row('other').snapshot.plan.parsed).toBe(true);
  });

  it('keeps the game\u2019s copy and says Poof\u2019s is broken; a quest broken in its only copy is unloaded', () => {
    writeQuest(root, 'q', { pkg: { schema: 'gtai.quest/1', id: 'q' } });
    inGame('q', questPackage('q'));
    inGame('only', { schema: 'gtai.quest/1', id: 'only' });
    expect(readShownQuest(root, 'q').origin).toMatchObject({ from: 'game', unreadable: { copy: 'poof' } });
    expect(readShownQuest(root, 'only').origin).toMatchObject({ from: 'game', unreadable: { copy: 'game' } });
    expect(readShownLedger(root).unloaded).toEqual(['only']);
  });

  it('changes the stamp when the game\u2019s copy does, and the ledger follows', () => {
    writeQuest(root, 'q');
    const before = questStamp(root);
    expect(row('q').title).toBe('Quest q');
    inGame('q', questPackage('q', { title: 'Renamed in the game' }));
    expect(questStamp(root)).not.toBe(before);
    expect(row('q').title).toBe('Renamed in the game');
  });
});

describe('questDiffers', () => {
  it('names at most six things', () => {
    const a = questPackage('q');
    const b = questPackage('q', { title: 'T', act: 'act2', goal: 'G', logline: 'L', status: 'S' as never, whyNotFiller: 'W', beats: [], mechanics: [{ id: 'm' } as never] });
    const said = questDiffers(a, b);
    expect(said).toHaveLength(6);
    expect(said[5]).toBe('other details');
  });
});
