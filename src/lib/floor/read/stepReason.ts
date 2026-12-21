/**
 * Why a production step stands where it does, in plain words: the one place every record page takes a step's reason
 * from (characters, weapons, abilities, spells, items, rules tables, encounters, pipelines). Pure. The check's own
 * words are written for the tool that wrote them ("UNGRADED: content invariant ..."); they stay on the step as `raw`
 * and are read under Sources. A reason nobody has worded here falls back to the step's status, never to the raw text.
 */

/** What each step settles, for a step nobody has started ("Not started. This step decides ..."). */
const DECIDES: Readonly<Record<string, string>> = {
  'Concept Brief': 'what it is for and why a player wants it',
  'Base Type & Rarity': 'the base it rolls on, its rarity, item level and built-in bonus',
  Affixes: 'which bonuses it can roll and how many',
  'Damage / Implicit': 'its combat numbers',
  Economy: 'its price and how much power that buys',
  Material: 'what its surface is made of',
  'Icon 2D Art': 'its picture in the bag and the shop',
  '3D Mesh': 'its model in the world',
  'Tooltip / Compare': 'the exact words the player reads',
  'Test Gate': 'how the running game proves it works',
  'UE Packaging': 'where it lives in the engine project',
  'Affix Definition': 'which stat it changes and by which rule',
  'Tiers & Item Level': 'the value range of each tier and when it opens',
  'Spawn Rules': 'which items it can appear on and how often',
  'Drop Generation': 'how often a kill drops something, and how many',
  'Rarity Odds': 'how rare each drop is',
  'Magic Find & Smart Loot': 'how luck and dry streaks bend the odds',
  'Currency & Unique Pools': 'which currency and unique items can drop',
  'Item Base Links': 'which items can drop',
  'Balance / Drop Sim': 'what an hour of play yields',
  'Inputs & Output': 'what goes in and what comes out',
  'Station & Skill': 'where it is made and the skill it needs',
  'Cost & Yield': 'what it costs against what it is worth',
  'Discovery / Unlock': 'how the player learns it',
  'Craft FX / Audio': 'how making it looks and sounds',
  'Recipe UI': 'how the recipe reads on screen',
  Localization: 'its text in every language',
  'Effect Logic': 'its strength, length, ticking and stacking',
  Balance: 'whether its numbers hold up',
  // Characters and creatures.
  'Concept & Role': 'who it is and what it is there to do',
  'Lore / Codex': 'the story the player reads about it',
  'Stat Block': 'its health, damage, armor and speed',
  Resistances: 'which kinds of damage it shrugs off',
  'Monster Rarity': 'its stronger variants and what they add',
  Abilities: 'what it can do in a fight',
  'AI Behavior': 'what it notices, chases and attacks',
  'Encounter Balance': 'how hard it is to fight, alone and in a group',
  'Concept 2D Art': 'how it looks on paper',
  '3D & Rig': 'its model and the skeleton that moves it',
  'Sprite Render': 'its frames as flat pictures',
  'Material / Outfit': 'its clothes and surfaces',
  'Locomotion Anim': 'how it walks, runs and turns',
  'Combat Anim': 'how it attacks and takes a hit',
  VO: 'who speaks',
  'Behavior (NPC)': 'what it does when nobody fights it',
  'Icon 2D Art (portrait)': 'its portrait',
  // Abilities and spells.
  Targeting: 'what it can hit, how far and how wide',
  'Combo / Synergy': 'what it works well with',
  Animation: 'the movement of casting it',
  VFX: 'the effects and when they fire',
  'Applies Status': 'which lasting effect it leaves on a target',
};

/** Where a catalog's step settles something else than the shared text says. */
const OWN: Readonly<Record<string, Readonly<Record<string, string>>>> = {};

/** Field names of the checks that do not read as words by themselves. */
const FIELD: Readonly<Record<string, string>> = {
  ilvl: 'item level', implicit: 'built-in bonus', statTarget: 'which stat it changes', baseDPS: 'base damage per second', critChancePct: 'critical chance', critMulti: 'critical multiplier',
  tree: 'behavior tree', aggroRange: 'the distance at which it attacks', leash: 'how far it gives chase', attackSelection: 'how it picks an attack', onHitIgnite: 'whether a hit sets fire',
  bed: 'the background layer', oneShots: 'single sounds', gridSpec: 'the beat grid', loopAuthoring: 'how the loop was cut', bases: 'items that can drop',
};
const field = (f: string): string => FIELD[f] ?? f.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase();
const listOf = (names: readonly string[]): string => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
const fields = (raw: string): string => listOf(raw.split(',').map((x) => x.trim()).filter((x) => /^\w+$/.test(x)).map(field));

const RULES: readonly (readonly [RegExp, string | ((m: RegExpMatchArray) => string)])[] = [
  [/^SOURCED:(?: seeded from ([^(;]+?) \()?/, (m) => `Copied from the ${m[1] ?? 'Diablo I'} reference; not made for this game.`],
  [/^UNGRADED:/, 'Written. It cannot be graded yet: nobody has set the limits that apply to it.'],
  [/non-decreasing/, 'The rule check refused it: the top value does not rise from tier to tier.'],
  [/^field "\w+": (\w+ has no unit.*?)(?: \u2014|$)/, (m) => `Written, but these values name no unit: ${fields([...m[1].matchAll(/(\w+) has no unit/g)].map((x) => x[1]).join(','))}.`],
  [/missing: ([\w, ]+?) \(declared gap:.*not in the reference/, (m) => `Copied from a reference that does not state ${fields(m[1])}.`],
  [/not in the reference/, 'Copied from a reference that leaves some of the needed fields out.'],
  [/not found in UE Source/, 'The design is written. The engine code it names does not exist yet.'],
  [/not found in (?:seed_|author_)/, 'The design is written. Its row is not yet in the data the game loads.'],
  [/^(\d+) UE declaration\(s\) not realized/, (m) => `The design is written. ${m[1]} planned engine ${m[1] === '1' ? 'asset is' : 'assets are'} not in the project yet.`],
  [/no packageable file outputs/, 'The design is written. No finished file exists to put into the engine project.'],
  [/no test matched/, 'The checks are written down. The engine test that would run them is not built yet.'],
  [/report: \d+ passed/, 'Its test passed in the running engine.'],
  [/swatch preview/, 'Only a colour swatch stands in for it; no picture or model was generated.'],
  [/no generation history/, 'A picture is marked as chosen, but there is no record of it being generated.'],
  [/^candidate \d+/, 'A picture was generated and chosen.'],
  [/^unresolved:/, 'Written. It names another record that does not exist yet.'],
  [/links? resolve|no links declared/, 'Passed: every link to another record is good.'],
  [/power target:.*?=(-?[\d.]+) is outside .*?\(allowed (-?[\d.]+)\D+?([\d.]+)\)/, (m) => `Too ${Number(m[1]) < Number(m[2]) ? 'weak' : 'strong'} for its tier: it deals ${m[1]} damage per second, and ${m[2]} to ${m[3]} is allowed.`],
  [/has 0 item/, 'The list the check counts is still empty.'],
  [/missing(?: numeric field\(s\))?: (\w+(?:, \w+)*)/, (m) => `Written, but still open: ${fields(m[1])}.`],
];

const BY_STATUS: Readonly<Record<string, string>> = {
  pass: 'Passed its automatic check.', deferred: 'Written. It waits for a check in the engine.',
  pending: 'Written. Its automatic check has not passed yet.', fail: 'Failed its automatic check.',
};

/** What a step settles; the same label can settle different things in different catalogs. */
export function stepPurpose(step: string, catalogId?: string): string | undefined {
  return (catalogId ? OWN[catalogId]?.[step] : undefined) ?? DECIDES[step];
}

/** The reason a step stands where it does, in one or two plain sentences (`status` undefined: nobody has started it). */
export function stepReason(step: string, status: string | undefined, raw: string | null | undefined, catalogId?: string): string {
  if (!status) {
    const what = stepPurpose(step, catalogId);
    return what ? `Not started. This step decides ${what}.` : 'Not started.';
  }
  for (const [re, say] of RULES) {
    const m = raw?.match(re);
    if (m) return typeof say === 'string' ? say : say(m);
  }
  return BY_STATUS[status] ?? 'Written.';
}
