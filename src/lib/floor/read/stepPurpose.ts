/**
 * What each production step settles, in plain words: "Not started. This step decides ..." and "This step is about ...".
 * The words belong to a catalog and a step together: one label ("Icon 2D Art", "Material") settles different things for
 * an item, a loot table or an effect. `SHARED` holds only what is true of every catalog that has the step; a step in
 * neither list has no purpose text at all. Pure.
 */
type Words = Readonly<Record<string, string>>;

const SHARED: Words = {
  'Concept Brief': 'what it is and why the game needs it',
  'Icon 2D Art': 'its small picture',
  Material: 'what its surface is made of',
  'Base Type & Rarity': 'the base it rolls on, its rarity, item level and built-in bonus',
  Affixes: 'which bonuses it can roll and how many',
  'Damage / Implicit': 'its combat numbers',
  Economy: 'its price and how much power that buys',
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
  'Behavior (NPC)': 'what it does when nobody fights it',
  'Icon 2D Art (portrait)': 'its portrait',
  VO: 'the lines spoken aloud',
  // Abilities and spells.
  Targeting: 'what it can hit, how far and how wide',
  'Combo / Synergy': 'what it works well with',
  VFX: 'the effects and when they fire',
  'Applies Status': 'which lasting effect it leaves on a target',
  // Fights, scenes, story and texts.
  'Encounter Layout': 'the shape of the room, its cover and its safe spots', 'Waves & Spawns': 'who arrives, when and where', 'Win/Loss Rules': 'how the fight ends and what a retry costs',
  Hazards: 'what the room itself does to the player', '3D / Terrain': 'the model of the place', 'Ambient / Audio': 'what the place sounds like',
  Council: 'which story idea is taken, out of those proposed', Plan: 'the beats, the cast and the goal', Guards: 'whether the plan breaks a rule of the game', Package: 'the new characters, their art and the lines to record', 'In-game': 'whether it plays in the running game',
  'Beat Sheet & Shot List': 'what happens, shot by shot', 'Blocking / Body Anim': 'who moves where, and when', 'Facial / Lipsync': 'what the faces do', Lighting: 'the light of each moment',
  'Music & SFX': 'what is heard, and when', 'Skip / Replay Rules': 'what happens when the player skips it', 'Subtitles & Loc': 'its text on screen, in every language',
  'Lore Body': 'the text the player reads', 'Unlock Rules': 'when the player gets to read it', 'Cross-References': 'what else in the world it is tied to', Illustration: 'its picture', 'Spoiler Tagging': 'what stays hidden, and until when', 'Audio Sting': 'the sound of unlocking it',
  Accessibility: 'how it reads for every player',
};

const WANTED = 'what it is for and why a player wants it';

const OWN: Readonly<Record<string, Words>> = {
  items: { 'Concept Brief': WANTED, 'Icon 2D Art': 'its picture in the bag and the shop' },
  affixes: { 'Concept Brief': WANTED },
  'crafting-recipes': { 'Concept Brief': WANTED },
  spellbook: { 'Concept Brief': WANTED, 'Effect Logic': 'what it does to whoever it hits', Animation: 'the movement of casting it' },
  'loot-tables': { 'Concept Brief': 'what a kill should pay out, and why', 'Icon 2D Art': 'the small picture that stands for the table' },
  'status-effects': { 'Concept Brief': 'what it does to a target and why the game needs it', 'Icon 2D Art': 'the small picture that shows it is active', 'Effect Logic': 'its strength, length, ticking and stacking' },
  vendors: {
    'Inventory Pool': 'what is on the shelf', 'Pricing & Restock': 'what things cost and when the shelf fills up again', 'Reputation Modifiers': 'what a good standing is worth here',
    'Buy/Sell/Repair': 'how a sale and a repair work', 'Economy Sim': 'whether a player can afford the goods', 'Shop UI': 'how the shop reads on screen',
  },
  factions: {
    'Standing & Rep Tiers': 'the ranks and the points between them', 'Action \u2192 Reputation': 'which acts raise or lower the standing', 'Tier Rewards': 'what each rank gives', 'Greeting & Disposition Hooks': 'how its people greet the player',
    'NPC Members': 'who speaks for it', 'Standing UI': 'how the standing reads on screen', 'Heraldry Icon': 'its emblem',
  },
  currencies: { 'Economy Rules': 'where it is earned and where it is spent' },
  'combat-map': { Material: 'the surfaces of the place' },
  'zone-map': { Material: 'the surfaces of the place' },
  vfx: { Material: 'how its particles look' },
  'hud-elements': { Animation: 'how it moves' },
};

/** What a step settles in this catalog; without a catalog only what holds in all of them. */
export const stepPurpose = (step: string, catalogId?: string): string | undefined => (catalogId ? OWN[catalogId]?.[step] : undefined) ?? SHARED[step];

/** Steps of the combat catalog that shape a place; the catalog also holds chains of weapon strikes, which have none. */
const PLACE_ONLY: ReadonlySet<string> = new Set(['Encounter Layout', 'Waves & Spawns', 'Win/Loss Rules', 'Hazards', '3D / Terrain', 'Ambient / Audio', 'Material']);
export const chainReason = (step: string): string | undefined => (PLACE_ONLY.has(step) ? 'Not started. The step was written for places to fight in; what it means for a chain of strikes is not said.' : undefined);
