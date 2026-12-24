/**
 * The `audio` pages (`@/lib/floor/read/l2/audio`): what a note claims about sound files, what a file measures, what
 * the game's own tables say, and honest pages for a sound nobody made.
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { FloorL2Schema } from '@/lib/floor/types';
import { buildL2Page } from '@/lib/floor/read/l2';
import type { FloorGame } from '@/lib/floor/read/game';
import type { AudioItem } from '@/lib/floor/model/l2/audio';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { setProduction } from '@/lib/game-status/productionWrites';
import { internalWords } from '@/lib/floor/read/internalWords';
import { cuesInNote, filesInNote, inCue } from '@/lib/floor/read/l2/audioCues';
import { factsOfPcm, wavPcm } from '@/lib/floor/read/l2/audioMeasure';
import { measuringDone } from '@/lib/floor/read/measuring';
import { cueRows, exportsOf, scriptLines } from '@/lib/floor/read/l2/audioSources';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

const G = 'lanternfall-audio';
const T0 = new Date('2026-12-21T10:00:00.000Z');
let db: Database.Database;
let root: string;
beforeEach(() => { db = new Database(':memory:'); root = makeTempDir('pof-audio-'); });
afterEach(() => { db.close(); fs.rmSync(root, { recursive: true, force: true }); });

/** A mono 16-bit WAV at 8 kHz: half a full-scale square, then silence. */
function wav(seconds: number, level = 0.5): Buffer {
  const n = Math.round(8000 * seconds);
  const b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0, 'latin1'); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8, 'latin1');
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36, 'latin1'); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n / 2; i++) b.writeInt16LE(Math.round((i % 2 ? level : -level) * 0x7fff), 44 + i * 2);
  return b;
}
function put(rel: string, body: Buffer | string): void {
  fs.mkdirSync(path.dirname(path.join(root, rel)), { recursive: true });
  fs.writeFileSync(path.join(root, rel), body);
}
/** The reader lists a project with git, so the synthetic game is a checkout (index only, no commit). */
function track(): void {
  for (const a of [['init', '-q'], ['add', '.']]) execFileSync('git', ['-C', root, ...a], { stdio: 'ignore' });
}
function game(): FloorGame {
  return { id: G, def: { id: G, title: 'Lanternfall', engine: { kind: 'web', root } }, root, snapshot: buildSnapshot(G, T0, { db }), db, now: T0, dataIds: [G] };
}
function seed(note: string, kind: 'sfx' | 'ambience' = 'sfx', state: 'done' | 'todo' = 'done'): void {
  const r = setProduction(G, { acts: [], characters: [], inventory: [{ id: 'snd', label: 'Sounds', room: 'sound', kind, items: [{ name: 'Bells', state, note }] }] }, { db, now: T0 });
  if (!r.ok) throw new Error(r.error);
}
function page(): AudioItem {
  const p = FloorL2Schema.parse(buildL2Page(game(), 'audio', 'snd-1'));
  if (p.item.kind !== 'audio') throw new Error('not audio');
  return p.item as AudioItem;
}

describe('audio pages', () => {
  it('finds the files a note names, counts them against the note and measures them', async () => {
    put('audio/bell_01.wav', wav(1));
    put('audio/bell_02.wav', wav(0.5));
    put('audio/gong_01.wav', wav(0.25));
    put('data/sound_cues.json', JSON.stringify({ cues: [{ id: 'gate_opens', sound: 'bell', doc: 'the gate swings open' }] }));
    track();
    seed('bell x3 files');
    // The first read says the files are being measured; the next one has them.
    expect(page().takes.map((t) => [t.measuring, t.durationS])).toEqual([[true, undefined], [true, undefined]]);
    await measuringDone();
    const it = page();
    expect(it.takes.map((t) => t.name)).toEqual(['Bell 01', 'Bell 02']);
    expect(it.takes[0]).toMatchObject({ durationS: 1, peakDb: -6, levelDb: -9 });
    expect(it.cues).toEqual([{ id: 'bell', name: 'Bell', stated: 3, found: 2, plays: [{ name: 'Gate opens', text: 'The gate swings open' }] }]);
  });

  it('is honest about a sound nobody made', () => {
    seed('none for the docks yet', 'ambience', 'todo');
    const it = page();
    expect(it.takes).toEqual([]);
    expect(it.cues).toBeUndefined();
    expect(it.state).toBe('missing');
  });

  it('puts no internal wording on the page, whatever the note and the tables say', () => {
    put('audio/bell_01.wav', wav(0.5));
    put('src/audio/ringTower.ts', '// Reads BellState.current from data/bells.json.\nexport class BellTower {}\n');
    put('data/sound_cues.json', JSON.stringify({ cues: [{ id: 'gate_opens', sound: 'bell', doc: 'n12-gates: the gate swings open (GateNode.open_gate)' }, { id: 'toll', sound: 'bell', doc: 'AudioBus.play(bell_toll)' }] }));
    track();
    seed('bell x3 files; ring_* cues re-pitched, src/audio/ringTower.ts (decisions:12)');
    const seen: string[] = [];
    const walk = (v: unknown, key: string): void => {
      if (typeof v === 'string') { if (!['id', 'path', 'key'].includes(key)) seen.push(v); return; }
      if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (k !== 'sources') walk(x, Array.isArray(v) ? key : k);
    };
    const it = page();
    walk(it, '');
    expect(seen).toContain('The gate swings open');
    expect(seen.flatMap((x) => internalWords(x))).toEqual([]);
    expect((it.sources ?? []).some((x) => x.includes('ring_* cues'))).toBe(true);
  });

  it('shows the code that makes a sound, and invents no file', () => {
    put('src/audio/bell.ts', '// Rings the great bell.\nexport function ring() {}\nexport const muffle = 1;\n');
    track();
    seed('Synthesized, src/audio/bell.ts');
    const it = page();
    expect(it.takes).toEqual([]);
    expect(it.code?.[0]).toMatchObject({ name: 'Bell', makes: [{ name: 'Ring', note: 'Rings the great bell.' }, { name: 'Muffle' }] });
  });
});

describe('cues in a note', () => {
  it('reads counts, ranges, lists and open names', () => {
    expect(cuesInNote('pistol x4, rifle x3 files; shot_* cues re-pitched')).toEqual([{ stem: 'pistol', stated: 4 }, { stem: 'rifle', stated: 3 }, { stem: 'shot', open: true }]);
    expect(cuesInNote('ui_click/confirm x2 each')).toEqual([{ stem: 'ui_click', stated: 2 }, { stem: 'ui_confirm', stated: 2 }]);
    expect(cuesInNote('radio_loop_1-3, 20 s placeholders (audio_radio.json)')).toEqual([{ stem: 'radio_loop', stated: 3 }]);
  });

  it('never makes a cue of plain prose or a file name', () => {
    expect(cuesInNote('none for docks, factory')).toEqual([]);
    expect(cuesInNote('prologue_lines.json: text only, 6 drafts')).toEqual([]);
    expect(filesInNote('Synthesized, src/audio/score.ts; x')).toEqual(['src/audio/score.ts']);
  });

  it('matches whole name parts only', () => {
    expect(inCue({ stem: 'horn' }, 'a/horn_02.wav')).toBe(true);
    expect(inCue({ stem: 'horn' }, 'a/hornet_01.wav')).toBe(false);
    expect(inCue({ stem: 'foe', open: true }, 'a/foe_claw_01.wav')).toBe(true);
  });
});

describe('measures and tables', () => {
  it('measures silence as no level, never as 0 dB', () => {
    const f = factsOfPcm({ rate: 100, samples: new Float32Array(100) });
    expect(f).toMatchObject({ durationS: 1 });
    expect(f?.peakDb).toBeUndefined();
    expect(f?.levelDb).toBeUndefined();
    expect(wavPcm(Buffer.from('RIFF but far too short'))).toBeUndefined();
  });

  it('takes table rows only when they name a sound the game holds', () => {
    const rows = cueRows({ cues: [{ id: 'a', sound: 'bell' }, { id: 'b', sound: 'nope' }, { id: 'c' }] }, new Set(['bell']));
    expect(rows).toEqual([{ id: 'a', sound: 'bell' }]);
  });

  it('reads spoken lines at any depth, with their draft mark', () => {
    expect(scriptLines({ beats: [{ lines: [{ id: 'l1', who: 'ines', t: 'Who lit this?', draft: true }, { id: 'x', note: 'no words' }] }] })).toEqual([{ id: 'l1', speaker: 'ines', text: 'Who lit this?', draft: true }]);
  });

  it('lists exports with the comment above them', () => {
    expect(exportsOf('/** The storm. */\nexport class Storm {}\nconst hidden = 1;')).toEqual([{ name: 'Storm', note: 'The storm.' }]);
  });
});
