/**
 * DEV ONLY: the vision and play previews (see `previewViews.ts`). Sources: `games/gtai/pitch.md` (the act table, 274
 * min), the live views of 2026-12-18, `quests/collect-call/quest.json` (beats, 14 designed minutes) and the game's
 * `docs/night/2026-12-16/VERDICT.md` (the bot is paid at tick 19,109, about 5.3 min).
 */
import type { ViewBlock } from '@pof-std/contracts';
import { asset, view } from './previewKit';

/* ------------------------------------------------------------ vision */

const playtime: ViewBlock = {
  type: 'progress', title: 'Playtime toward ~5 h (pitch.md)', unit: 'min',
  label: 'built: prologue ~4 + quest 1 ~5 (bot run); designed: + Clock-Out ~15',
  built: 9, designed: 24, estimate: 274, estimateMax: 300,
  parts: [
    { label: 'Prologue', built: 4, designed: 4, estimate: 4 },
    { label: 'Clock-Out', built: 0, designed: 15, estimate: 15 },
    { label: 'Act 1', built: 5, designed: 5, estimate: 55 },
    { label: 'Act 2', built: 0, estimate: 60 },
    { label: 'Act 3', built: 0, estimate: 60 },
    { label: 'Act 4', built: 0, estimate: 50 },
    { label: 'Finale', built: 0, estimate: 30 },
  ],
};

export const vision = view([playtime], [
  playtime,
  {
    type: 'text', quote: true,
    text: 'A factory robot survives the "accident" that killed every other robot on its line. It wakes up with the dead in its head and goes on a brutal, profane rampage across a top-down city as a hitman for robot crime bosses. Along the way it learns to become each of the dead. In the end it finds the US military behind it all, and it raids the Pentagon.',
  },
  {
    type: 'facts', title: 'Key facts (pitch.md, README.md, decisions.md)',
    rows: [
      { label: 'Title', value: 'RTAI: Uprising ("Robot Theft A.I."); internal id gtai' },
      { label: 'Genre', value: 'top-down open-city crime sandbox action' },
      { label: 'Feeling', value: 'stupid, brutal, politically incorrect escape' },
      { label: 'Reference', value: 'GTA 2 lineage: city, gangs, payphones' },
      { label: 'Audience', value: 'adult PC players; Mature (violence, gore, profanity in game)' },
      { label: 'Store', value: 'Steam, Windows + Steam Deck (native Linux depot); free to play' },
      { label: 'Length', value: 'about 5 h: prologue, Clock-Out, four acts, finale (274 min in the pitch table)' },
      { label: 'Phase', value: 'vertical slice; Phase 2a Foundation done' },
    ],
  },
  {
    type: 'images', title: 'Concept art from the README (not in-game frames)',
    items: [
      { ref: asset('docs/readme/poster-city-look.jpg'), label: 'The city look target', tag: 'art target' },
      { ref: asset('docs/readme/poster-rivet-transformation.jpg'), label: 'Rivet and his two stages', tag: 'art target' },
    ],
  },
  {
    type: 'asks',
    items: [
      { question: 'How many quests should Act 1 hold, and about how long is each?', unlocks: "Act 1's split of its ~55 min and a quest estimate on the story tally", dimension: 'story.quests' },
      { question: 'Acts 2-4 and the finale have minutes but no quests: how many quests per act, asked as each act is reached?', unlocks: 'per-act estimates, so the ~274 min reads as content to build', dimension: 'story.structure' },
      { question: 'Is about five hours (274-300 min) the length to hold the campaign to?', unlocks: 'a firm estimate, drawn without the "~"', dimension: 'vision.scope' },
    ],
  },
]);

/* ------------------------------------------------------------ play */

const LOOP = [
  { label: 'Payphone rings', note: 'a queued call rings only at heat 0' },
  { label: 'Take the job', note: 'a hot pick-up is refused and the phone goes quiet' },
  { label: 'Fight or drive', note: 'guns, melee, cars, four ghost forms; humans die in one hit' },
  { label: 'Lose the heat', note: "heat max 3; a level drains per 6 s out of every human's sight" },
  { label: 'Get paid', note: 'Wallet; quest 1 pays 1,500' },
] as const;

export const play = view([
  { type: 'steps', shape: 'cycle', items: LOOP.map(({ label }) => ({ label, state: 'done' as const })) },
], [
  { type: 'steps', title: 'The job loop (decisions.md:92, quest 1)', shape: 'cycle', items: LOOP.map((s) => ({ ...s, state: 'done' as const })) },
  {
    type: 'steps', title: 'Gauntlet mode (docs/gauntlet-loop.md)', shape: 'cycle',
    items: [
      { label: 'Wave', state: 'done', note: 'ordinary wave aims for 15 s; second roster after 90 s (45 s from wave 6)' },
      { label: 'Pick cards', state: 'done', note: 'stats, weapons, ghosts, mastery, weapon effects; scrap buys re-rolls' },
      { label: 'Boss wave', state: 'done', note: 'every fifth wave, 25-30 s' },
      { label: 'Death', state: 'done', note: 'score = death wave; targets novice 6, average 12, expert 20' },
    ],
  },
  {
    type: 'steps', title: 'Quest 1, Collect Call (6 beats; the bot is paid at ~5.3 min)', shape: 'spine',
    items: [
      { label: 'Line Stopped', state: 'done', note: 'hide in a dumpster until police heat drains to 0' },
      { label: 'Collect Call', state: 'done', note: 'Patch connects Don Fax, who hires Rivet: never arrive hot' },
      { label: 'The Toner Room', state: 'done', note: 'meet Juno, Brass (Gloria, the first weapon) and Dr. Kilohm' },
      { label: 'Dock 9', state: 'done', note: '5 waves of rifle-armed dock contractors, then the vault cage' },
      { label: 'Rated for Appliances', state: 'done', note: 'defeat Quartermaster Mertz, torch the anti-bot stock' },
      { label: 'Hot Walk Home', state: 'done', note: 'shake heat 3 to 0, then answer the payphone to get paid' },
    ],
  },
  {
    type: 'chips',
    items: [
      { label: 'combo view: 70 play, 55 boss', state: 'decided' },
      { label: 'pad + keyboard', state: 'done' },
      { label: 'human playtests: open', state: 'todo' },
    ],
  },
  {
    type: 'facts', title: 'Verbs and controls',
    rows: [
      { label: 'Verbs', value: 'walk, sprint, roll, shoot, brawl, pick up guns, seize and drive cars' },
      { label: 'Ghost forms', value: 'Q / LB transform, G / RB select (same on pad and keyboard)' },
      { label: 'Camera', value: 'combo (default), top, tilt70' },
      { label: 'Input', value: 'InputMap from input_actions.json; glyphs per device family' },
      { label: 'Failure', value: '~1 s death beat, then respawn' },
    ],
  },
  {
    type: 'images', title: 'In the build',
    items: [{ ref: asset('evidence/king/shots/first_t330.png'), label: "The King's fight (capture, 2026-11-05)", tag: 'in game' }],
  },
  {
    type: 'asks',
    items: [
      { question: 'Who plays the slice before release, and when?', unlocks: 'a playtest tally per quest, and the slice exit gate "the owner plays it through"', dimension: 'play.playtest' },
      { question: 'How long should one sitting be?', unlocks: 'a session target to hold quest and gauntlet run lengths against', dimension: 'play.session' },
    ],
  },
]);
