/**
 * An enemy's attacks and figures from the game's tables. What a hit costs the player follows the game's own rule: a
 * squad gun deals the squad table's value for that gun, a melee blow deals the row's production value, every other
 * weapon deals its own row. A number the tables do not hold is left out, never computed from a neighbour.
 */
import type { EnemyAttack, EnemyFigure } from '@/lib/floor/model/l2/enemy';
import { compact } from '../derive';
import { obj, str } from './catalog';
import { num, type EnemyTables, type Raw } from './enemyTables';
import { enemyName, wordsOf } from './enemyWords';

const HP = 'HP';
const r2 = (v: number) => Math.round(v * 100) / 100;

function planted(row: Raw, squad: Raw): { rounds: number; gap: number; scale: number } | undefined {
  const sig = obj(row.signature);
  const on = (str(squad.signature) ?? '').split('+').includes(str(row.id) ?? '');
  const rounds = num(sig?.burst_rounds), scale = num(sig?.burst_damage_scale);
  return on && rounds && scale ? { rounds, gap: num(sig?.burst_gap_s) ?? 0, scale } : undefined;
}

/** Player health one full attack costs when all of it lands, and how that was read. */
function damageOf(t: EnemyTables, row: Raw, weapon: Raw, id: string, main: boolean): EnemyAttack['damage'] {
  const own = num(obj(t.squad.own_weapon_damage)?.[id]);
  const melee = weapon.melee === true;
  const rounds = num(weapon.burst) ?? 1, pellets = num(weapon.pellets) ?? 1;
  const splash = num(weapon.splash_damage), radius = num(weapon.splash_radius_m);
  const blow = num(row.production_damage);
  if (melee) {
    if (splash) return { value: splash, unit: HP, note: `Everything within ${radius ?? '?'} m of the burst.` };
    if (main && num(weapon.damage) === 0) return blow && id === 'snap' ? { value: blow, unit: HP, note: 'The bite also holds the player in place.' } : undefined;
    const v = main ? blow : num(weapon.damage);
    return v ? { value: v, unit: HP } : undefined;
  }
  if (t.squad.own_weapons === true && own !== undefined && row.explicit_spawn !== true) {
    const p = planted(row, t.squad);
    if (p) return { value: r2(own * p.scale), unit: HP, note: `Spread over ${p.rounds} rounds.` };
    return { value: r2(own * rounds), unit: HP, note: rounds > 1 ? `${rounds} rounds of ${own} each.` : undefined };
  }
  const each = num(weapon.damage);
  if (each === undefined) return undefined;
  const parts = pellets > 1 ? `${pellets} pellets of ${each} each.` : rounds > 1 ? `${rounds} rounds of ${each} each.` : undefined;
  return { value: r2(each * rounds * pellets), unit: HP, note: splash ? `${splash} more at most from the burst, falling off over ${radius ?? '?'} m.` : parts };
}

/** The opening a miss leaves, from the table of the newer kinds. */
const OPENING: Readonly<Record<string, readonly [string, string]>> = {
  pounce: ['land_miss_s', 'Skids past after a missed leap'], hook: ['retract_s', 'Reels an empty cable back in'],
  lob: ['recover_s', 'Settles after the throw'], snap: ['recock_s', 'Re-cocks with its jaw shut'],
  rake: ['rake_recover_s', 'Recovers'], haul_punch: ['punch_recover_s', 'Recovers'], swat: ['swat_recover_s', 'Recovers'],
};

/**
 * A row that starts its attack from farther away than the attack can hit. A blow connects with the player's body, so
 * the player's radius counts; a leap or a lunge carries it closer first.
 */
function outOfReach(t: EnemyTables, row: Raw, w: Raw, own: Raw | undefined): string | undefined {
  const from = num(row.attack_m), reach = num(w.reach_m);
  if (from === undefined || reach === undefined) return undefined;
  const body = w.melee === true ? num(obj(t.sibling('combat')?.rivet)?.radius_m) ?? 0 : 0;
  const carried = Math.max(num(w.lunge_m) ?? 0, num(own?.leap_max_m) ?? 0, num(own?.lunge_max_m) ?? 0);
  return from > r2(reach + body + carried) ? `Set to attack from ${from} m, but it reaches only ${reach} m: from farther away it cannot hit.` : undefined;
}

function attack(t: EnemyTables, row: Raw, main: boolean): EnemyAttack | undefined {
  const id = str(main ? row.weapon : row.alt_weapon);
  const w = id ? obj(t.weapons[id]) : undefined;
  const tell = num(main ? row.telegraph_s : row.alt_telegraph_s);
  if (!id || !w || tell === undefined) return undefined;
  const melee = w.melee === true;
  const own = obj(t.sibling('new_foes')?.[str(row.id) ?? '']);
  const p = main ? planted(row, t.squad) : undefined;
  const rounds = p?.rounds ?? num(w.burst) ?? 1, gap = p?.gap ?? num(w.burst_gap_s) ?? 0;
  const lunge = num(w.lunge_m), lungeV = num(w.lunge_mps), flight = main && id === 'lob' ? num(own?.flight_s) : undefined;
  const open = OPENING[id], openS = open && own ? num(own[open[0]]) : undefined;
  const closeOnly = !main && row.explicit_spawn !== true;
  const damage = closeOnly && num(t.squad.close_damage) !== undefined
    ? { value: num(t.squad.close_damage) ?? 0, unit: HP } : damageOf(t, row, w, id, main);
  const notes = [
    lunge ? `Lunges up to ${lunge} m along the locked line.` : '',
    num(w.knockback_m) ? `Knocks the player back ${num(w.knockback_m)} m.` : '',
    id === 'hook' ? 'Pulls the player in for the haul punch; the hook itself does no damage.' : '',
    id === 'snap_catch' ? 'Catches a roll that starts in front of its open jaw.' : '',
    flight ? `The canister lands ${flight} s after the throw.` : '',
    num(w.relocate_after_shots) ? `Moves to a new firing spot after ${num(w.relocate_after_shots)} shots.` : '',
  ].filter(Boolean);
  return compact({
    id, name: wordsOf(id), role: main ? 'Main attack' : 'Close answer', melee,
    off: closeOnly && str(t.squad.close_answer) !== 'answer' ? 'Built, but switched off: today it runs away instead.' : undefined,
    tellS: tell,
    lockS: main ? num(own?.lock_s) ?? num(t.squad.aim_lock_s) : undefined,
    activeS: r2(flight ?? (rounds > 1 ? (rounds - 1) * gap : lunge && lungeV ? lunge / lungeV : 0)),
    cooldownS: num(w.cooldown_s) ?? 0,
    open: openS && open ? { s: openS, label: open[1] } : undefined,
    reachM: num(w.reach_m) ?? 0,
    short: main ? outOfReach(t, row, w, own) : undefined,
    rounds: !melee ? rounds : undefined,
    damage: damage ? compact(damage) : undefined,
    notes: notes.length ? notes : undefined,
  });
}

export function attacksOf(t: EnemyTables, row: Raw): EnemyAttack[] {
  return [attack(t, row, true), attack(t, row, false)].filter((a): a is EnemyAttack => !!a);
}

/** The figures a designer compares first, each beside the same figure of every enemy in the table. */
export function figuresOf(t: EnemyTables, row: Raw, playerHp: number | undefined): EnemyFigure[] {
  const full = (r: Raw) => {
    const [a, b] = attacksOf(t, r);
    return a?.damage?.value ?? (b && !b.off ? b.damage?.value : undefined);
  };
  const [main] = attacksOf(t, row);
  const defs: [string, string, string | undefined, string | undefined, (r: Raw) => number | undefined][] = [
    ['hp', 'Health', 'hits', 'Counted in hits of the player\u2019s first gun.', (r) => num(r.hp)],
    ['damage', 'Damage, one full attack', HP, `When all of it lands${playerHp ? `, out of the player\u2019s ${playerHp}` : ''}.`, full],
    ['speed', 'Walking speed', 'm/s', undefined, (r) => num(r.speed_mps)],
    ['reach', 'Starts its attack from', 'm', main?.short ?? 'How far it then reaches is on the attack.', (r) => num(r.attack_m)],
    ['tell', 'Warning before the attack', 's', 'Longer is easier to read.', (r) => num(r.telegraph_s)],
    ['turn', 'Turning speed', '\u00B0/s', 'Slow turners can be circled.', (r) => num(r.turn_deg_s)],
  ];
  return defs.flatMap(([key, label, unit, note, of]) => {
    const value = of(row);
    if (value === undefined) return [];
    const others = t.rows.flatMap((r) => { const v = of(r); const id = str(r.id) ?? ''; return v === undefined ? [] : [{ id, name: enemyName(id), value: v }]; })
      .sort((a, b) => a.value - b.value);
    return [compact({ key, label, value, unit, note, others })];
  });
}
