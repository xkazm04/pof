/** Production notes and sound-table comments in plain words, and why a sound or a picture is not done. */
import { describe, expect, it } from 'vitest';
import { cueWords, designWords, plainNote, thingWords } from '@/lib/floor/read/l2/noteWords';
import { soundWhy } from '@/lib/floor/read/l2/audioState';

describe('plainNote', () => {
  it.each([
    ['pistol x4, rifle x3 files; shot_* cues re-pitched', 'Pistol (4), rifle (3) files; shot cues played at another pitch'],
    ['radio_loop_1-3, 20 s placeholders (audio_radio.json)', 'Radio loop 1 to 3, 20 s placeholders'],
    ['ui_click/confirm/back x2 each', 'UI: click, confirm, back (2 each)'],
    ['all 23 voiced TEMP (stock voices; decisions:169)', 'All 23 recorded with temporary voices (stock voices)'],
    ['weapons/art/fx 52 + colour 44', '52 files + colour 44'],
    ['plates and rings are vector code in src/ui', 'Plates and rings are vector code in the project'],
    ['Synthesized, src/audio/score.ts; look.music asks drums, horns', 'Synthesized; the chosen music direction asks for drums, horns'],
    ['p70/car 7 + p55/car 7', '7 car files at 70\u00b0 + 7 car files at 55\u00b0'],
    ['car / cruiser / pickup wrecks', 'Car / cruiser / pickup wrecks'],
    ['owner pick 2026-11-05', 'Owner pick 2026-11-05'],
  ])('%s', (raw, said) => { expect(plainNote(raw)).toBe(said); });

  it('is absent when the note only names files', () => {
    expect(plainNote('src/audio/impact.ts, iron.ts')).toBeUndefined();
    expect(plainNote(undefined)).toBeUndefined();
  });
});

describe('cueWords', () => {
  it('keeps what happens, not how it was wired', () => {
    expect(cueWords('a round leaves a gun in the riot (CitySim projectile feed, no weapon id): 9mm pistol')).toBe('A round leaves a gun in the riot: 9mm pistol');
    expect(cueWords("n32-melee: a cop's pistol round (Shot.weapon pistol, not Rivet's): a light short snap. Pitch 1.4 shortens the take")).toBe("A cop's pistol round: a light short snap");
    expect(cueWords('one step on concrete (one per stride; 8 takes cut from two runs)')).toBe('One step on concrete');
  });
  it('says nothing rather than code', () => { expect(cueWords('AudioService.cue(ui_back)')).toBeUndefined(); });
});

describe('design texts', () => {
  it('spaces plain names, leaves out sentences about code, says statements of the thing', () => {
    expect(designWords('Stabs on the WaveEntry. Row in DT_Music.')).toBe('Stabs on the Wave Entry.');
    expect(designWords('Made with ElevenLabs.')).toBe('Made with ElevenLabs.');
    expect(thingWords('SC_AshenForestBed_Night \u2014 no source authored')).toBe('Ashen forest bed night: no source authored');
    expect(thingWords('UARPGTimeOfDayComponent \u2014 nothing writes CB_TimeOfDay yet')).toBe('Time of day component: nothing writes time of day yet');
  });
});

describe('soundWhy', () => {
  it('reads the reason from the note, the files or the voices', () => {
    expect(soundWhy('partial', 'radio_loop_1-3, 20 s placeholders', [])).toBe('Placeholders of 20 seconds stand in for the final sounds.');
    expect(soundWhy('partial', 'one shared boss_loop_01 for all bosses', [])).toBe('One sound serves all bosses; none has its own yet.');
    expect(soundWhy('partial', 'bell x3', [{ id: 'bell', name: 'Bell', stated: 3, found: 2 }])).toBe('Files are still missing: bell 2 of 3.');
    expect(soundWhy('partial', 'x', [], '23 lines: 23 temporary, 0 final.')).toBe('23 lines: 23 temporary, 0 final.');
  });
  it('says so when nobody recorded why, and nothing when it is done', () => {
    expect(soundWhy('partial', 'src/audio/synth.ts', [])).toContain('does not say what is still open');
    expect(soundWhy('done', 'x', [])).toBeUndefined();
  });
});
