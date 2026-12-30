// The scene table of Ink to Life, shared by the served markup and the runtime. Sixteen scenes in the Crate's six
// chapters. The prototype had fourteen; the quest (9) and the story decision (10) were added to chapter 3, so
// the prototype's scenes 9-13 are now 11-15.
//
// The animation keeps the prototype's fourteen poses: `poseOf(scene)` maps a scroll position in scenes to a
// position in poses. The two added scenes hold the shield blueprint's pose (8) and draw their own board on the
// desk, so every keyframe, threshold and timing of the prototype stays as it was.

export const CHAPTERS = [
  { name: 'Start', start: 0 },
  { name: 'Understanding the game', start: 2 },
  { name: 'Development process', start: 7 },
  { name: 'Tests', start: 11 },
  { name: 'Shipping', start: 13 },
  { name: 'Pricing', start: 15 },
] as const;

export const SCENE_COUNT = 16;
export const LAST_SCENE = SCENE_COUNT - 1;

/** Scene indices with a meaning the runtime needs. */
export const SCENE = { sound: 5, quest: 9, choice: 10, combat: 11, story: 12, pricing: 15 } as const;

/** The tabs a chapter shows inside its scenes. */
export const TAB_GROUPS: readonly { chapter: number; items: readonly { goto: number; label: string }[] }[] = [
  {
    chapter: 1,
    items: [
      { goto: 2, label: 'Lore' },
      { goto: 3, label: 'Cast & world' },
      { goto: 4, label: 'Art' },
      { goto: 5, label: 'Sound' },
      { goto: 6, label: 'Systems' },
    ],
  },
  {
    chapter: 2,
    items: [
      { goto: 7, label: 'Boss' },
      { goto: 8, label: 'Equipment' },
      { goto: 9, label: 'Quest' },
      { goto: 10, label: 'Choice' },
    ],
  },
  {
    chapter: 3,
    items: [
      { goto: 11, label: 'Combat' },
      { goto: 12, label: 'Story' },
    ],
  },
  {
    chapter: 4,
    items: [
      { goto: 13, label: 'Steam' },
      { goto: 14, label: 'Web' },
    ],
  },
];

/** Scroll position in scenes -> position in the prototype's fourteen poses (scenes 8-10 hold pose 8). */
export function poseOf(scene: number): number {
  if (scene <= 8) return scene;
  if (scene <= 10) return 8;
  return scene - 2;
}

/**
 * How far the picture is inside the two added scenes (0 outside, 1 from scene 9 to 10). The shield of pose 8
 * fades by this much while the quest and decision boards take the middle of the desk.
 */
export function sideOf(scene: number): number {
  const ramp = (a: number, b: number) => {
    const t = Math.max(0, Math.min(1, (scene - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  return ramp(8.15, 8.85) * (1 - ramp(10.15, 10.85));
}

/**
 * Hash anchors this page accepts, so a link that names a part of the Crate (the redirect keeps `location.hash`)
 * lands on the same part here. `#agent` opens the onboarding dialog instead.
 */
export const ANCHORS: Readonly<Record<string, number>> = {
  top: 0, c1: 0, m1: 1, m2: 1, m3: 1,
  c2: 2, lore: 2, cast: 3, art: 4, aud: 5, sys: 6,
  c3: 7, boss: 7, boss0: 7, boss1: 7, boss2: 7, boss3: 7, boss4: 7, boss5: 7,
  sword: 8, quest: 9, choice: 10,
  c4: 11, c5: 14, steam: 13, web: 14, c6: 15, end: 15,
};
