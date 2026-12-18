#!/usr/bin/env node
/**
 * Three game-case cover variants per showcase game, drawn by codex-draw with frames of the RUNNING game as references,
 * so the posters sell what the game really is: node scripts/showcase-build/posters.mjs  -> poof-showcase/covers/queue.json
 * then: node scripts/showcase-concepts/codex-draw.mjs --queue <that> --out C:/Users/kazda/kiro/poof-showcase/covers --workers 4
 */
import fs from 'node:fs';
import { LANES } from './lanes.mjs';

const root = 'C:/Users/kazda/kiro/poof-showcase';
const HERO = {
  'browser-strategy': ['Driftmarket', 'Your best building might sail away tomorrow.', 'a steam tug towing a whole windmill on its raft across a turquoise lagoon toward a lantern-lit floating market town of lashed timber docks, striped awnings and coral below the water'],
  'mm-dnd-rpg': ['The Last Seat Home', 'Bring the dead home. Learn when to let go.', 'a party of five young adventurers on a snowbound night railway platform under paper lanterns, two ghostly conductors in torn uniforms drifting toward them, the last train glowing behind'],
  jrpg: ['Knucklefall League', 'Lose a limb. Build a champion.', 'battered junkyard brawler robots in orange, red and teal slugging it out in a rain-soaked floodlit scrapyard arena, a giant fist assembled from broken robot limbs rising above them'],
  'mech-shooter': ['Switchback Aces', 'Run hot. Shake the missiles. Own the canyon.', 'an orange and white combat mech boosting low through a red sandstone canyon beside a pipeline, a white-hot ejected heat sink pulling a swarm of missiles away'],
  'browser-arpg': ['Bells of Cinder Abbey', 'Ring the bell. Make the monster worth killing.', 'a knight in blackened plate with a great axe facing a horde of burning skeletons in a gothic abbey nave on fire, a huge bronze bell sending out a ring of golden light'],
  'decision-hero-story': ['Be Me Till Midnight', 'They save the city. You cover their dates.', 'a nervous man in a mustard and teal superhero jacket on a candlelit rooftop restaurant date with a charmed woman in a wine-red dress, an explosion lighting the city skyline behind them'],
  'hex-tbs': ['Towers of the Tusklands', 'Take your castle to war.', 'a colossal war mammoth carrying a stone tower and a small chapel on its back, archers on the battlements, leading spearmen against an orc horde across a golden steppe with snowy mountains'],
  'wasteland-racing': ['Split the Floe', 'Cut the ice. Choose who makes it home.', 'a rusted orange tracked racing crawler with a side-mounted saw throwing ice spray across a frozen sea, a slab carrying a rival truck breaking away into black water, a frozen icebreaker under a low sun'],
  'crpg-fallout': ['The Town We Tow', 'Every bullet hole comes home.', 'armoured trailers lived in by survivors, with laundry, plants and solar panels, parked as a barricade on a cracked desert highway under a collapsed overpass, raiders behind wrecked cars at sunset'],
  'battle-chess': ['A Murder in Four Takes', 'Direct both armies. Make every death magnificent.', 'a 1920s silent-film stage where costumed actors stand on a giant chessboard: a bishop with a dagger over a fallen prince, a widowed queen in black lace, arc lamps and a hand-cranked camera'],
};
// Round 2 (owner, 2026-12-18): game-case covers, not movie posters, and no tagline.
const VARIANTS = [
  ['hero', 'Classic boxed-game cover art: the protagonist (or the hero vehicle or machine) large in the foreground in a confident action stance, the world of the game behind, the title logo large across the upper third, composed to sell on a shop shelf'],
  ['ensemble', 'Ensemble boxed-game cover art: the cast, key enemies and machines of the game arranged in a layered, dynamic collage around a central figure, as on classic RPG and action game covers, the title logo bold at the top'],
  ['collector', "Collector's edition cover: a dark premium cover with one iconic object or emblem from the game rendered as embossed metal, enamel or carved material, lit dramatically, the title logo in a refined treatment, much negative space"],
];
const out = `${root}/covers`;
fs.mkdirSync(out, { recursive: true });
const q = [];
for (const l of LANES) {
  const [title, tagline, scene] = HERO[l.id];
  const refs = [`${root}/report/img/${l.id}-a1.jpg`, `${root}/report/img/${l.id}-a3.jpg`].filter((f) => fs.existsSync(f));
  for (const [v, style] of VARIANTS) {
    void tagline; // covers carry the title only
    q.push({ name: `${l.id}--${v}`, aspect: 'portrait', refs, prompt: `The front cover of a boxed video game, the printed artwork of a game case (the whole image is the flat cover artwork, edge to edge, no case, no hands, no mockup). ${style}. The game: ${scene}. The attached images are frames from the real game: keep its characters, vehicles, architecture, colours and mood recognisable, as cover art painted by a top game-box illustrator. Lettering: ONLY the title "${title}" as a crafted game logo, spelled exactly. No tagline, no subtitle, no other words, no studio or platform logos, no age rating, no barcode, no credits.` });
  }
}
fs.writeFileSync(`${out}/queue.json`, JSON.stringify(q, null, 1));
console.log(q.length, 'posters queued');
