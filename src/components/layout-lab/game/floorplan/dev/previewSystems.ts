/**
 * DEV ONLY: the systems and look previews (see `previewViews.ts`), from the live views of 2026-12-18 (the game repo's
 * `project/features`, `core/save`, `project/data/tables/palette.json`, settings.json, the provenance log). Generator
 * services are named by what they make, not by vendor.
 */
import type { ViewBlock } from '@pof-std/contracts';
import { asset, portrait, view } from './previewKit';

/* ------------------------------------------------------------ systems */

const systemsBuilt: ViewBlock = {
  type: 'checklist', title: 'Systems built', source: 'game repo project/features, core/save',
  items: [
    { label: 'Combat: guns, melee, kills', state: 'done', evidence: 'features/combat; quest 1 plays through' },
    { label: 'Four ghost forms', state: 'done', evidence: 'features/souls: Dent, Tonnage, Kerf, Ohm' },
    { label: 'Police heat ladder 1-3', state: 'done', evidence: 'features/police/heat_ladder.gd' },
    { label: 'Cars: drive, hijack, crash, pursuit', state: 'done', evidence: 'features/vehicles' },
    { label: 'Generated city, deterministic 60 Hz sim', state: 'done', evidence: 'seeded city; native parity bit for bit (gate.json)' },
    { label: 'Five bosses', state: 'done', evidence: 'King, Servo, Torque, Kronk, Krump' },
    { label: 'Gauntlet wave mode', state: 'done', evidence: 'docs/gauntlet-loop.md; features/gauntlet' },
    { label: 'Save: autosave + checkpoints', state: 'partial', evidence: 'GTSV pairs in core/save; folder disagrees with STANDARDS', problem: 'p-save-folder' },
    { label: 'Campaign state', state: 'partial', evidence: 'features/campaign: cash only; NQ-04 rest planned' },
    { label: 'Rebinding screen', state: 'todo', evidence: 'bindings are data (SAV-10); no settings row yet' },
  ],
};

export const systems = view([systemsBuilt], [
  systemsBuilt,
  { type: 'figure', value: '1 hit', unit: 'kills a human', label: 'fights are crowds and waves' },
  {
    type: 'chips',
    items: [{ label: 'Autosave, 2 slots', state: 'decided' }, { label: 'Single-player', state: 'decided' }, { label: 'No AI at play time', state: 'decided' }],
  },
  {
    type: 'facts', title: 'Key facts',
    rows: [
      { label: 'Combat', value: 'guns, melee, signature kills; bosses telegraphed with phases' },
      { label: 'Ghosts', value: 'Dent car missile, Tonnage 0.3 damage taken, Kerf blink-cut x3, Ohm forked bolt' },
      { label: 'Police', value: 'heat ladder max 3; squads; chasers share one flow field' },
      { label: 'Economy', value: 'campaign cash per job; scrap and salvage in the wave modes' },
      { label: 'Save', value: 'autosave only, auto_a / auto_b; replay-to-hash checkpoints; Auto-Cloud' },
      { label: 'Generated', value: 'the city (byte-deterministic, seeded); quests are authored' },
      { label: 'Physics', value: 'never decides an outcome (SIM-03); crowds have no bodies' },
      { label: 'Multiplayer', value: 'none; only network traffic is opt-in crash reports' },
    ],
  },
  {
    type: 'bars', title: 'Gauntlet death-wave targets (tools/gauntlet/targets.json)', unit: 'wave',
    items: [{ label: 'novice', value: 6 }, { label: 'average', value: 12, highlight: true }, { label: 'expert', value: 20 }],
  },
  {
    type: 'bars', title: 'Scrap per kill by composer tier (run_economy.json)', unit: 'scrap',
    items: [{ label: 'tier 1', value: 1 }, { label: 'tier 2', value: 2 }, { label: 'tier 3', value: 4 }, { label: 'tier 4', value: 6 }, { label: 'tier 5', value: 25 }],
  },
  {
    type: 'checklist', title: 'Accessibility (settings.json)', source: 'project/data/tables/settings.json',
    items: [
      { label: 'Reduced motion', state: 'done' },
      { label: 'Subtitle size', state: 'done' },
      { label: 'Hit reaction setting', state: 'done' },
      { label: 'Pad aim assist, rumble, glyph family', state: 'done' },
      { label: 'Remapping screen', state: 'todo', evidence: 'bindings are data (SAV-10); no settings row yet' },
      { label: 'Deck text at least 9 px', state: 'todo', evidence: 'REL-09; never measured on a Deck' },
    ],
  },
]);

/* ------------------------------------------------------------ look */

/** A swatch's colour is the game's own palette data (`#rrggbb` on the wire), not a Poof colour: written as its six digits. */
const sw = (name: string, hex6: string, rule: string) => ({ name, color: `#${hex6}`, rule });

export const look = view([
  {
    type: 'swatches', title: 'Palette (project/data/tables/palette.json)',
    items: [
      sw('Paper', 'F2E8D5', 'pavements, roofs'), sw('Ink', '1B1517', 'lines, hatching'), sw('Charcoal', '514748', 'the streets'),
      sw('Vermilion', 'E8502A', "threat, Rivet's collar"), sw('Teal', '1FB5A8', 'the dead only'), sw('Blood', 'A30509', 'blood only'),
      sw('Amber', 'EDAB42', 'fire, current'), sw('Cop blue', '3A4766', 'police'),
    ],
  },
], [
  {
    type: 'text',
    text: "Inked Grime with a risograph texture (owner's pick, 2026-11-04): brush-ink outlines, flat fills and print grain, seen from above. Police are blue, red is only for blood, teal only for the souls, vermilion for threat and Rivet's collar.",
  },
  {
    type: 'swatches', title: 'Palette tokens (project/data/tables/palette.json)',
    items: [
      sw('Paper', 'F2E8D5', 'pavements, roofs, sticker rim'), sw('Ink', '1B1517', 'lines, hatching, darkest wash'),
      sw('Charcoal', '514748', 'the streets'), sw('Wash', '6C6161', 'mid wash'), sw('Steel', '8F8881', 'robots before the print'),
      sw('Vermilion', 'E8502A', "threat, hazard, Rivet's collar"), sw('Teal', '1FB5A8', 'the dead only'),
      sw('Blood', 'A30509', 'blood only, never UI'), sw('Blood dark', '540005', 'pools, dried splats'),
      sw('Amber', 'EDAB42', 'fire, heat, current'), sw('Cop blue', '3A4766', 'uniforms, cruisers'), sw('Cop blue hi', '4F86E0', 'badges, light bars'),
    ],
  },
  {
    type: 'images', title: 'In the build and art targets',
    items: [
      { ref: portrait('rivet'), label: 'Rivet bust', tag: 'in game' },
      { ref: portrait('krump'), label: 'General Krump', tag: 'in game' },
      { ref: portrait('king'), label: 'King crest', tag: 'in game' },
      { ref: asset('project/features/hud/art/ghost_chips/dent.png'), label: 'Dent chip', tag: 'in game' },
      { ref: asset('project/features/bosses/krump/art/krump_general_acts.png'), label: 'Krump boss sheet', tag: 'in game' },
      { ref: asset('evidence/n36/react/pistol_sergeant_mulroney_64.png'), label: 'Mulroney hit reactions', tag: 'in game' },
      { ref: asset('evidence/king/shots/first_t330.png'), label: 'King fight', tag: 'in game' },
      { ref: asset('docs/readme/poster-city-look.jpg'), label: 'City look', tag: 'art target' },
      { ref: asset('docs/readme/poster-ghost-dent.jpg'), label: 'Dent concept', tag: 'art target' },
      { ref: asset('docs/readme/poster-boss-servo.jpg'), label: 'Servo concept', tag: 'art target' },
    ],
  },
  {
    type: 'cards', title: 'Providers and tools (steam/ai-provenance tool field)',
    items: [
      { name: 'Image generation (agent CLI)', role: 'built-in image tool; image model not reported', tag: 'images', state: 'done', lines: ['From owner-approved targets; keyed, cut and packed by code.', 'Most of 2,312 logged files.'] },
      { name: 'Audio generation', role: 'sound effects, designed voices (TTS), music', tag: 'audio', state: 'done', lines: ['80 SFX, 23 voice lines (TEMP), 4 music files in the build.', 'Called directly: PoF audio-gen refused (POF-GAP 1-3).'] },
      { name: 'Logo generation', role: "logo lockup, owner's pick 2026-11-05", tag: 'logo', state: 'done', lines: ['Model not recorded.'] },
      { name: 'Code and Pillow', role: 'tiles, marks, recolours, cuts, procedural tools', tag: 'tools', state: 'done', lines: ['e.g. tools/art/city_marks.py; human_edits recorded per file.'] },
    ],
  },
  { type: 'figure', value: '2,164', unit: 'traced files in project/', label: 'provenance log, on disk' },
  {
    type: 'bars', title: 'Traced files on disk by folder (provenance log)', unit: 'files',
    items: [
      { label: 'characters', value: 1094, highlight: true }, { label: 'city', value: 332 }, { label: 'combat', value: 237 },
      { label: 'souls', value: 107 }, { label: 'bosses', value: 100 }, { label: 'sfx', value: 79 }, { label: 'hud', value: 64 },
      { label: 'prologue', value: 54 }, { label: 'voice', value: 23 }, { label: 'quest', value: 22 }, { label: 'fx', value: 20 },
      { label: 'vehicles', value: 10 },
    ],
  },
  {
    type: 'facts', title: 'Motion, interface, sound',
    rows: [
      { label: 'Animation', value: '2D cutout rigs for the 16 nearest within 14 m; atlas frames beyond; cards 5 drawn + 3 mirrored' },
      { label: 'Interface', value: 'printed paper HUD, portraits in the subtitle box; no bundled font (p-no-font)' },
      { label: 'Music', value: 'diegetic radio: 3 loops + stinger; adaptive score not decided' },
      { label: 'SFX', value: 'every gun its own cue; hits on the hit tick; wind-ups whine' },
    ],
  },
  {
    type: 'asks',
    items: [
      { question: 'An adaptive score, or the diegetic radio only?', unlocks: 'the music plan and how many tracks to make', dimension: 'look.music' },
      { question: 'About how many voiced lines should the campaign hold?', unlocks: "a voice-recorded progress (quest 1's 23 lines are TEMP today)", dimension: 'story.dialogue' },
    ],
  },
]);
