/** Paths, commands and data names in a decision's words: set as code on its page, left out of rows, never changed. */
import { describe, expect, it } from 'vitest';
import { codeParts, hasCode, rowWords, withoutCode } from '@/lib/floor/model/l2/codeText';

const code = (t: string) => codeParts(t).filter((p) => p.code).map((p) => p.text);

const REPO = 'Its own repo at C:\\Users\\me\\kiro\\game (private GitHub remote, Git LFS), Godot project in project/, pof.game.json at the root, evidenceDir build/evidence. Masters stay off git.';
const RUN = 'Run with "$GODOT_BIN" --rendering-driver d3d12 --path project (boot scene; quest 1 is res://boot/quest1.tscn); the C++ sim builds with node tools/native/build.mjs (SCons). Ten export presets (windows dev/steam/bench). CI passes.';

describe('code inside a sentence', () => {
  it('finds paths, variables, flags, commands and data names', () => {
    expect(code(REPO)).toEqual(['C:\\Users\\me\\kiro\\game', 'project/', 'pof.game.json', 'build/evidence']);
    expect(code(RUN)).toEqual(['"$GODOT_BIN"', '--rendering-driver', '--path', 'res://boot/quest1.tscn', 'node tools/native/build.mjs']);
    expect(code('Two slots (auto_a / auto_b), 23/23 checks ok on 316353ca1, see README.md:65-70.')).toEqual(['auto_a', 'auto_b', '316353ca1', 'README.md:65-70']);
    expect(code('writes build/evidence/<kind>.json (pof.godot-evidence/1)')).toEqual(['build/evidence/<kind>.json', 'pof.godot-evidence/1']);
  });

  it('joins back to the same words', () => {
    for (const t of [REPO, RUN, 'Plain words.', '']) expect(codeParts(t).map((p) => p.text).join('')).toBe(t);
  });

  it('leaves ordinary words alone', () => {
    for (const t of ['Top-down, 70 degrees; win/lose in 60 s.', 'Windows PC on Steam, 45 fps at 1080p (hard).', 'novice/average/expert bots', 'GDScript plus one C++ part', 'Godot 4.7.2-stable, 2026-11-08']) expect(hasCode(t)).toBe(false);
  });
});

describe('a row about a ruling', () => {
  it('keeps the sentences a reader can use and shows where something was left out', () => {
    expect(withoutCode('Many cues. They are in audio_cues.json; new ones land there. Loud.')).toBe('Many cues. \u2026 new ones land there. Loud.');
    expect(withoutCode('Autosave only, two slots (saves/a.json); saved at checkpoints.')).toBe('Autosave only, two slots; saved at checkpoints.');
    expect(withoutCode('Bots and play_pass runs each night.')).toBe('Bots and play pass runs each night.');
    expect(withoutCode('No code here.')).toBe('No code here.');
  });
  it('gives up when its opening clause is code, and the row says so', () => {
    expect(withoutCode(REPO)).toBeUndefined();
    expect(rowWords(REPO)).toContain('Open it');
    expect(withoutCode('node tools/run.mjs writes build/evidence')).toBeUndefined();
  });
});
