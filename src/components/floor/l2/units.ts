/**
 * What a stat key is called and measured in. Pure. The keys are the games' own table columns (combat lab, stat blocks,
 * the spell and item catalogs), their units taken from the code that reads them. A key this file does not know is not
 * guessed at: it stays out of the page's figures and is read under Sources with the whole record.
 */
import type { StatItem } from './parts';

/** `how` turns the stored number into what a reader uses: ticks of 1/60 s, a cosine, a fraction, a factor, an id. */
interface Unit { label: string; unit?: string; how?: 'ticks' | 'cone' | 'fraction' | 'factor' | 'name'; /** 0 means the thing has no such effect. */ off?: boolean }

const u = (label: string, unit?: string, o: Omit<Unit, 'label' | 'unit'> = {}): Unit => ({ label, ...(unit ? { unit } : {}), ...o });
const off = { off: true } as const;
const ticks = (label: string): Unit => u(label, 's', { how: 'ticks' });
const id = (label: string): Unit => u(label, undefined, { how: 'name' });

/** In reading order: the first ones fill the short column of a stage. */
const UNITS: Readonly<Record<string, Unit>> = {
  damage: u('Damage'), swing_damage: u('Swing damage'), Level: u('Level'), 'HP Min': u('Lowest health'), 'HP Max': u('Highest health'), 'To Hit': u('Chance to hit'), 'Armor Class': u('Armour class'), XP: u('Experience it gives'),
  'To Hit (special)': u('Chance to hit, special', undefined, off), 'Special Damage Min': u('Lowest special damage', undefined, off), 'Special Damage Max': u('Highest special damage', undefined, off),
  hp: u('Health'), health: u('Health'), maxHealth: u('Full health'), Damage: u('Damage'), 'Physical Damage': u('Physical damage'),
  'Energy Damage': u('Energy damage'), 'Force Damage': u('Force damage'), 'Damage Min': u('Lowest damage'), 'Damage Max': u('Highest damage'), 'M. Atk': u('Magic attack'),
  damage_type: id('Damage type'), damageType: id('Damage type'), range_m: u('Range', 'm'), Range: u('Range'), reach_m: u('Reach', 'm'), manaCost: u('Mana cost'), cooldown: u('Cooldown', 's'), cooldown_s: u('Cooldown', 's'),
  hitDPS: u('Hit damage, averaged', 'per s'), sustainedDPS: u('Damage kept up', 'per s'), tierTarget: u('Damage its tier allows', 'per s'),
  move_mps: u('Move speed', 'm/s'), moveSpeed: u('Move speed', 'cm/s'), speed_mps: u('Shot speed', 'm/s'), rof_hz: u('Shots', 'per s'), attackSpeed: u('Attacks', 'per s'), 'Attack Speed': u('Attacks', 'per s'), Speed: u('Time of one swing'),
  magazine: u('Magazine', 'rounds'), reload_s: u('Reload', 's', off), pellets: u('Pellets', 'per shot'), armor: u('Armour'), 'Armor Penetration': u('Armour ignored'), 'Armor Min': u('Lowest armour', undefined, off), 'Armor Max': u('Highest armour', undefined, off),
  full_damage: u('Damage at full charge'), charge_min_ticks: ticks('Shortest charge'), charge_full_ticks: ticks('Full charge'), charge_damage: u('Charged damage'), charge_s: u('Charge time', 's'),
  windup_s: u('Wind-up', 's'), windup_ticks: ticks('Wind-up'), active_ticks: ticks('Time it can hit'), active_s: u('Time it can hit', 's'), tell_s: u('Warning', 's'), recovery_ticks: ticks('Recovery'), cycle_s: u('Whole move', 's'),
  cancel_ticks: ticks('Earliest cancel'), combo_window_ticks: ticks('Time to chain the next hit'), shield_break_ticks: ticks('Shield held open'), cone_dot: u('Arc in front', '\u00b0', { how: 'cone' }),
  stun_min_ticks: ticks('Shortest stun'), stun_full_ticks: ticks('Longest stun'), stun_s: u('Stun', 's', off), heavy_stun_ticks: ticks('Stun on heavy enemies'), machine_stun_ticks: ticks('Stun on machines'),
  duration_s: u('Lasts', 's'), madness_cost: u('Madness it adds'), knockback_mps: u('Knockback', 'm/s'), knockback_m: u('Knockback', 'm'), lunge_m: u('Lunge', 'm'),
  chain_hops: u('Bodies it jumps to', undefined, off), chain_radius_m: u('Jump distance', 'm', off), splash_damage: u('Blast damage', undefined, off), splash_radius_m: u('Blast radius', 'm', off),
  dot_dps: u('Lasting damage', 'per s', off), dot_s: u('Lasting damage runs', 's', off), patch_radius_m: u('Ground patch radius', 'm', off), patch_s: u('Ground patch stays', 's', off),
  spread_deg: u('Spread', '\u00b0'), spread_bloom_deg: u('Spread added per shot', '\u00b0'), spread_max_deg: u('Widest spread', '\u00b0'), spread_recover_dps: u('Spread settles', '\u00b0/s'), homing_dps: u('Turns toward its target', '\u00b0/s'),
  tracer_len_m: u('Length of its trail', 'm'), min_lob_m: u('Shortest throw', 'm'), spin_s: u('Spin-up', 's'), fire_move_mult: u('Move speed while firing', '%', { how: 'fraction' }),
  sweep_arc_deg: u('Swept arc', '\u00b0'), sweep_recovery_ticks: ticks('Recovery of the sweep'), step_m: u('Step toward the target', 'm'), step_reach_m: u('Steps toward a target within', 'm'), step_cone_dot: u('Steps toward a target inside', '\u00b0', { how: 'cone' }),
  fire_mode: id('Firing'), hit_class: id('Weight of its hit'), kind: id('Shoots'), round: id('Round'), tier: id('Tier'), swing_style: id('Swing'), vs_shield: id('Against a shield'), interrupt_on: id('Stopped by'), never_finish: id('Cannot finish off'),
  electric: u('Electric'), kills_human: u('Kills a human outright'), enabled: u('Switched on in the game'),
  mana: u('Mana'), maxMana: u('Full mana'), strength: u('Strength'), Strength: u('Strength'), dexterity: u('Dexterity'), intelligence: u('Intelligence'), attackPower: u('Attack power'),
  criticalChance: u('Critical chance', '%', { how: 'fraction' }), 'Crit Chance': u('Critical chance', '%'), criticalDamage: u('Critical damage', '\u00d7'), 'Critical Hit': u('Critical hit on'), characterLevel: u('Level'), monsterLevel: u('Level'), dangerRank: u('Danger', 'of 5'),
  experience: u('Experience it gives'), Value: u('Price', 'gold'), Durability: u('Durability'), Weight: u('Weight'), Accuracy: u('Accuracy'), Stagger: u('Stagger'), 'Max Life': u('Life'), 'Mana Regen': u('Mana back'), 'Off-Hand Bonus': u('Off-hand bonus'),
  'Stun Chance': u('Stun chance'), Knockback: u('Knockback'), 'Bonus Damage vs Beasts': u('Extra damage to beasts'), 'Dark Side Bonus': u('Dark side bonus'),
};

/** Parts of a move that carry their own numbers (`duel.step_m`). */
const PARTS: Readonly<Record<string, string>> = { swing: 'As a single swing', duel: 'In a duel', robot_finish: 'Finishing a robot' };

const WORD: Readonly<Record<string, string>> = { semi: 'One shot per pull', auto: 'Automatic', bullet: 'Bullets', rocket: 'Rockets', thrown: 'Thrown', cone: 'A cone of fire' };
const words = (v: string): string => { const t = WORD[v] ?? v.replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };
const round = (n: number): string => String(Math.round(n * 100) / 100);

export const ORDER: readonly string[] = Object.keys(UNITS);

/** The unit beside its number: a launcher holds 1 round. */
const unitOf = (unit: string, value: string): string => (value === '1' && unit === 'rounds' ? 'round' : unit);

/** `duel.step_m` -> its part and its own key. */
export function partOf(key: string): { part?: string; key: string } {
  const at = key.indexOf('.');
  const part = at > 0 ? PARTS[key.slice(0, at)] : undefined;
  return part ? { part, key: key.slice(at + 1) } : { key };
}

/** The key's value as a tile, or undefined when nobody has named the key, or it says "none of this". */
export function figure(raw: string, v: string | number | boolean): StatItem | undefined {
  const { key } = partOf(raw);
  const f = UNITS[key];
  if (!f || v === '' || (f.off && Number(v) === 0)) return undefined;
  if (typeof v === 'boolean') return { label: f.label, value: v ? 'Yes' : 'No' };
  if (typeof v === 'string') return { label: f.label, value: f.how === 'name' ? words(v) : v, ...(f.unit && /^[\d., -]+$/.test(v) ? { unit: unitOf(f.unit, v) } : {}) };
  const value = f.how === 'ticks' ? round(v / 60) : f.how === 'cone' ? String(Math.round((Math.acos(Math.min(1, Math.max(-1, v))) * 360) / Math.PI)) : f.how === 'fraction' ? round(v * 100) : round(v);
  return { label: f.label, value, ...(f.unit ? { unit: unitOf(f.unit, value) } : {}), ...(f.how === 'ticks' ? { note: `${v} ${v === 1 ? 'step' : 'steps'} of the game\u2019s clock, 60 to a second` } : {}) };
}
