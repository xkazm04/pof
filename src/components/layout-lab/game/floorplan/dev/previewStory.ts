/**
 * DEV ONLY: the story previews (see `previewViews.ts`). Only acts with something designed get a tally item; a quest that
 * is only named (Dr. Kilohm's first, the car-soul unlock) is an entry in state `missing` and is not counted as designed.
 * An act's `estimate` is written only where the pitch fixes it (the prologue and Clock-Out are one piece each). Sources:
 * `games/gtai/pitch.md`, `PHASE2.md` 2b, `quests/collect-call/quest.json`, the game's decisions.md (2026-12-18 story).
 */
import type { ViewBlock } from '@pof-std/contracts';
import { asset, portrait, view } from './previewKit';

const questsPerAct: ViewBlock = {
  type: 'tally', title: 'Quests per act', unit: 'quests',
  items: [
    {
      label: 'Prologue', designed: 1, built: 1, estimate: 1, state: 'done',
      note: 'one in-engine cinematic: line accident, voices, police, takedown',
      entries: [{ label: 'Line accident to takedown', state: 'done', note: 'boot/prologue · ~4 min (pitch)' }],
    },
    {
      label: 'Clock-Out', designed: 1, built: 0, estimate: 1, state: 'decided',
      note: 'one tutorial: movement, roll, electroshock melee, first pistol off a cop (PHASE2.md 2b)',
      entries: [{ label: 'Clock-Out tutorial', state: 'decided', note: '~15 min (pitch) · specified, no scene yet' }],
    },
    {
      label: 'Act 1', designed: 1, built: 1, state: 'partial',
      note: "Collect Call built; Kilohm's first quest (the car-soul unlock) is named only, so not counted; boss open",
      entries: [
        { label: 'Collect Call', state: 'done', note: '6 beats · ~14 min designed, the bot is paid at ~5.3 min · pays 1,500' },
        { label: "Kilohm's first quest (named, not designed)", state: 'missing', note: 'unlocks the car soul (Gearbox in PHASE2, now Dent)' },
      ],
    },
  ],
};

export const story = view([questsPerAct], [
  questsPerAct,
  {
    type: 'steps', title: 'The story spine, worked in order (pitch.md:44-50)', shape: 'spine',
    items: [
      { label: 'Prologue (~4 min)', state: 'done', note: 'line accident, the voices, police arrive, brutal takedown; in boot/prologue' },
      { label: 'Clock-Out tutorial (~15 min)', state: 'decided', note: 'movement, roll, electroshock melee, first pistol off a cop; no scene yet' },
      {
        label: 'Act 1 (~55 min)', state: 'partial', note: 'robot bosses hire Rivet; Krump on the radio; soul 1 (Dent); boss open, not the King',
        steps: [{ label: 'Quest 1: Collect Call', state: 'done' }, { label: 'Rest of Act 1', state: 'todo' }],
      },
      { label: 'Act 2 (~60 min)', state: 'todo', note: 'liquidate a collaborator or a crazy boss; soul 2' },
      { label: 'Act 3 (~60 min)', state: 'todo', note: 'twist: the military is behind it; a friendly boss betrays Rivet; soul 3' },
      { label: 'Act 4 (~50 min)', state: 'todo', note: 'destroy the military-run bosses; soul 4' },
      { label: 'Finale (~30 min)', state: 'todo', note: 'raid the Pentagon; General Krump in a medal-armoured command suit' },
    ],
  },
  {
    type: 'facts', title: 'World and canon',
    rows: [
      { label: 'Setting', value: 'an American city of districts held by robot bosses; factory to Pentagon' },
      { label: 'World', value: 'one streamed city (128 m chunks) plus boss arenas' },
      { label: 'Canon', value: "the humans did it on purpose; the voices are the dead of Rivet's line" },
      { label: 'Twist', value: 'the US military (Krump, CLEAN SWEEP) is behind the crazy robots' },
      { label: 'Order', value: 'worked chronologically; each act boss is settled when its act is reached (2026-12-18)' },
    ],
  },
  {
    type: 'cards', title: 'Bosses built (README, docs/bosses); act order open',
    items: [
      { name: 'King', role: 'procession on a gilded throne-car, his court, then on foot', image: portrait('king'), tag: 'act open', state: 'done' },
      { name: 'Servo', role: 'courier hub: drone swarms, a scanner beam, a rotor dash', image: portrait('servo'), tag: 'in game', state: 'done' },
      { name: 'Torque', role: 'the fever sprinter duellist', tag: 'no portrait', state: 'done' },
      { name: 'Kronk', role: 'the magnet crane who punishes distance', tag: 'no portrait', state: 'done' },
      { name: 'General Krump', role: 'finale boss', image: portrait('krump'), tag: 'in game', state: 'done' },
    ],
  },
  {
    type: 'asks',
    items: [
      { question: 'How many quests should Act 1 hold besides Collect Call?', unlocks: "Act 1's estimate on the tally (designed of ~N)", dimension: 'story.quests' },
      { question: "What happens in Dr. Kilohm's first quest, the one that unlocks the car soul?", unlocks: "Act 1's second designed quest and the slice's soul unlock", dimension: 'story.quests' },
      { question: "Which district is Act 1's, and how many districts does the city hold?", unlocks: "Act 1's quest map and the world's size (a Phase 3 entry gate)", dimension: 'story.world' },
    ],
  },
]);

/** `story.cast`: a decision's own page (a hall only), the live cards kept. */
export const storyCast = view(undefined, [
  {
    type: 'cards', title: 'Lead and the four ghosts',
    items: [
      { name: 'Rivet', role: "the player; the line's only survivor", image: portrait('rivet'), tag: 'in game', state: 'done', lines: ['Wants proof the humans did it on purpose; nobody believes him.', 'Says "I" when lucid, "we" when the voices take over.', 'Voice cast (round 2).'] },
      { name: 'Dent', role: 'ghost: crash-test robot', image: asset('project/features/hud/art/ghost_chips/dent.png'), tag: 'in game', state: 'done', lines: ['Seizes a street car, steers it as a missile, overloads it.', 'Voice cast (round 2).'] },
      { name: 'Tonnage', role: 'ghost: stamping press on piston legs', image: asset('project/features/hud/art/ghost_chips/tonnage.png'), tag: 'in game', state: 'done', lines: ['Walks into fire, takes 0.3 of every hit, flattens groups.', 'Voice cast (round 2).'] },
      { name: 'Kerf', role: 'ghost: laser-cutting head', image: asset('project/features/hud/art/ghost_chips/kerf.png'), tag: 'in game', state: 'done', lines: ['Blinks through up to three targets in a line.', 'Voice cast (round 4).'] },
      { name: 'Ohm', role: 'ghost: old spot welder', image: asset('project/features/hud/art/ghost_chips/ohm.png'), tag: 'in game', state: 'done', lines: ['Forks a bolt across a group; burns robots and cars.', 'Voice cast (round 1).'] },
    ],
  },
  {
    type: 'cards', title: 'Antagonists and act bosses',
    items: [
      { name: 'General Krump', role: 'radio general, runs CLEAN SWEEP; finale boss', image: portrait('krump'), tag: 'in game', state: 'done', lines: ['Pays Rivet for "rogue robot" kills that are his own housekeeping.', 'Voice cast (round 3).'] },
      { name: 'King', role: 'act boss, the REG-1 press king', image: portrait('king'), tag: 'in game', state: 'done', lines: ['Gilded throne-car procession with his gang.', 'Not Act 1 (owner, 2026-12-18); his act is open.'] },
      { name: 'Servo', role: 'Act 2 boss, drone-hub courier', image: portrait('servo'), tag: 'in game', state: 'done', lines: ['A scab delivering for human corporations.'] },
      { name: 'Torque', role: 'Act 3 boss, fever sprinter', tag: 'no portrait', state: 'missing', lines: ['Boss art in game; no dialogue portrait yet.'] },
      { name: 'Kronk', role: 'Act 4 boss, magnet crane with a cult', tag: 'no portrait', state: 'missing', lines: ['Boss art in game; no dialogue portrait yet.'] },
    ],
  },
  {
    type: 'cards', title: "Don Fax's people",
    items: [
      { name: 'Don Fax', role: 'robot underground boss; hires Rivet; proposed betrayer', image: portrait('payphone'), tag: 'voice only', state: 'done', lines: ['Speaks through the payphone by design.', '"PER MY LAST FAX". Voice cast (round 1).'] },
      { name: 'Juno Stitch', role: 'nurse; heals Rivet; possible love interest', image: portrait('nurse'), tag: 'in game', state: 'partial', lines: ['Quest 1 lines are TEMP voice.'] },
      { name: 'Brass Halloran', role: 'gunsmith; gives Rivet the nail gun Gloria', image: portrait('gunsmith'), tag: 'in game', state: 'partial', lines: ['Quest 1 lines are TEMP voice.'] },
      { name: 'Dr. Ingrid Kilohm', role: 'scientist; teaches Rivet the voices; unlocks the ghosts', image: portrait('scientist'), tag: 'in game', state: 'partial', lines: ['Gearbox unlocks when her first quest completes.'] },
      { name: 'Patch', role: 'payphone fixer, the job router', image: portrait('payphone'), tag: 'voice only', state: 'partial' },
      { name: 'Quartermaster Mertz', role: 'quest 1, Dock 9', image: portrait('quartermaster_mertz'), tag: 'in game', state: 'partial' },
      { name: 'Dock guard', role: 'quest 1', image: portrait('dock_guard'), tag: 'in game', state: 'partial' },
    ],
  },
  {
    type: 'cards', title: 'Prologue police (voice cast 2026-11-21)',
    items: [
      { name: 'Sgt. Tug Mulroney', role: 'prologue police', image: asset('evidence/n36/react/pistol_sergeant_mulroney_64.png'), tag: 'in game', state: 'partial', lines: ['In-engine hit-reaction strip; no portrait yet.'] },
      { name: 'Lt. Dale Winnick', role: 'prologue police', tag: 'no portrait', state: 'missing', lines: ['Concept plate lives in the Poof repo only.'] },
      { name: 'Warden Peg Dolan', role: 'prologue', tag: 'no portrait', state: 'missing', lines: ['Concept plate lives in the Poof repo only.'] },
      { name: 'Metro cop', role: 'prologue police', tag: 'no portrait', state: 'missing' },
    ],
  },
  {
    type: 'cards', title: 'Proposed bosses and voices (pitch.md, profiles only)',
    items: [
      { name: 'Lady Cathode', role: "friendly boss, Act 1 (owner's pick)", state: 'missing' },
      { name: 'Vend-Etta', role: 'friendly boss, Act 2; alternative betrayer', state: 'missing' },
      { name: 'Big Lenny Lift', role: 'forklift loan shark, Act 2', state: 'missing' },
      { name: 'Sister Suction', role: 'Act 1 gig giver', state: 'missing' },
      { name: 'The Valet', role: 'car-theft and delivery jobs', state: 'missing' },
      { name: 'MC Crumbtray', role: 'CRUMB FM radio DJ', state: 'missing' },
    ],
  },
]);
