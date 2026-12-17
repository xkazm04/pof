// The Crate's art plan (src/crate/artPlan.ts): every drawing is listed under one chapter, no drawing is needed by
// pose(T) before the chapter it is listed under, and the large/small choice follows the pixels the screen renders.
import { describe, expect, it } from 'vitest';
import artManifest from '@m/crate/artManifest.json';
import { ART_BY_CHAPTER, ART_CHAPTER, CHAPTER_BOUNDS, CHAPTER_COUNT, SMALL_ART_MAX_PX, artSize, chapterAt, wantedChapter } from '@m/crate/artPlan';
import { END, createScenes } from '@m/crate/scenes';

describe('the Crate art plan', () => {
  it('lists every drawing of the manifest under exactly one chapter', () => {
    const listed = ART_BY_CHAPTER.flat();
    expect(new Set(listed).size).toBe(listed.length);
    expect([...listed].sort()).toEqual(Object.keys(artManifest).sort());
    expect(ART_BY_CHAPTER.length).toBe(CHAPTER_COUNT);
  });

  it('never needs a drawing before the chapter it is listed under', () => {
    const early: string[] = [];
    for (const tall of [false, true]) {
      const c = createScenes();
      c.S.small = false; c.buildKeys(); c.S.tall = tall; c.S.full = true; c.S.shipAsp = 2;
      for (const ch of 'FReWHATDOS') { c.S.adv[ch] = 0.5; c.S.capH[ch] = 0.7; c.S.ratio[ch] = 1.4; }
      c.FIT.a = [1, 0]; c.FIT.b = [1, 0]; c.setKnots([[0, 'a'], [END, 'b']]);
      for (const sel of [[0, 0, 0], [1, 1, 1], [2, 2, 0]]) {
        [c.S.sel.hero, c.S.sel.art, c.S.sel.aud] = sel;
        for (const k of ['hero', 'art', 'aud'] as const) { c.S.sw[k].fill(0); c.S.sw[k][c.S.sel[k]] = 1; }
        for (let T = 0; T <= END; T += 0.25) {
          for (const s of c.pose(T, 9, 3, tall ? 0.46 : 1.78).sprites) {
            if (s.h <= 0.012 || (s.alpha !== undefined && s.alpha <= 0.004) || !(s.img in artManifest)) continue;
            if (ART_CHAPTER[s.img] > chapterAt(T)) early.push(`${s.img}@${T}`);
          }
        }
      }
    }
    expect(early).toEqual([]);
  });

  it('keeps the chapter bounds the rail and the words use', () => {
    expect(CHAPTER_BOUNDS[0]).toBe(0);
    expect(CHAPTER_BOUNDS[CHAPTER_COUNT]).toBe(END);
    expect([0, 47.4, 47.5, 138.4, 138.5, 233.9, 234, 267.9, 268, 325.9, 326, 346.9, 347, END].map(chapterAt)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6]);
  });

  it('fetches one chapter ahead of the reader, and stops at the last', () => {
    expect(wantedChapter(0)).toBe(1);
    expect(wantedChapter(60)).toBe(2);
    expect(wantedChapter(END)).toBe(CHAPTER_COUNT - 1);
  });

  it('picks the small drawings only for a small rendered picture, and honours ?art=', () => {
    expect(artSize(SMALL_ART_MAX_PX)).toBe('s');
    expect(artSize(SMALL_ART_MAX_PX + 1)).toBe('l');
    expect(artSize(3840)).toBe('l');
    expect(artSize(3840, 's')).toBe('s');
    expect(artSize(640, 'l')).toBe('l');
    expect(artSize(3840, 'nonsense')).toBe('l');
  });
});
