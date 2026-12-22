/**
 * Where the game's tables place an enemy: the story waves, the street run, the arena and the test pit, each read from
 * its own table beside the enemies table. `out` is a table that names the enemy to keep it out; `test` is a developer
 * pit no player reaches. A table that is not on disk adds no line.
 */
import type { EnemyAppearance } from '@/lib/floor/model/l2/enemy';
import { compact } from '../derive';
import { arr, obj, str } from './catalog';
import { num, type EnemyTables, type Raw } from './enemyTables';
import { enemyName, wordsOf } from './enemyWords';

interface Group { id: string; count: number }
const groups = (w: Raw | undefined, key: string): Group[] => arr(w?.groups).map(obj).flatMap((g) => {
  const id = str(g?.[key]);
  return id ? [{ id, count: num(g?.count) ?? 1 }] : [];
});
function waveLine(place: string, detail: string, gs: Group[], id: string, state: EnemyAppearance['state']): EnemyAppearance | undefined {
  const mine = gs.filter((g) => g.id === id).reduce((n, g) => n + g.count, 0);
  if (!mine) return undefined;
  const rest = new Map<string, number>();
  for (const g of gs) if (g.id !== id) rest.set(g.id, (rest.get(g.id) ?? 0) + g.count);
  const others = [...rest].map(([k, count]) => ({ id: k, name: enemyName(k), count }));
  return compact({ place, detail, state, count: mine, with: others.length ? others : undefined });
}

const BOSS = 'war_machine';

/** `2nd `, `11th `; nothing for 1, because every 1st wave is every wave. */
function nth(n: number): string {
  if (n === 1) return '';
  const teen = n % 100 > 10 && n % 100 < 14;
  return `${n}${(!teen && ['', 'st', 'nd', 'rd'][n % 10]) || 'th'} `;
}

export function appearancesOf(t: EnemyTables, row: Raw): EnemyAppearance[] {
  const id = str(row.id) ?? '';
  const out: (EnemyAppearance | undefined)[] = [];
  arr(t.sibling('prologue_stage')?.waves).map(obj).forEach((w, i) => {
    const gs = groups(w, 'archetype');
    const mine = arr(w?.groups).map(obj).find((g) => str(g?.archetype) === id);
    const kit = str(mine?.equipment);
    out.push(waveLine('Prologue', [`Wave ${i + 1}: ${wordsOf(str(w?.id) ?? 'wave')}`, kit ? `carries a ${wordsOf(kit).toLowerCase()}` : ''].filter(Boolean).join(', '), gs, id, 'in'));
  });
  const g = t.sibling('gauntlet');
  if (g) {
    const tier = num(row.tier), unlock = tier ? num(arr(g.tier_unlock_wave)[tier - 1]) : undefined, every = num(g.boss_every);
    const bosses = arr(g.boss_rotation).map(str).filter((b): b is string => !!b);
    if (arr(g.roster_exclude).map(str).includes(id)) out.push({ place: 'Endless street', detail: 'Kept out of its waves.', state: 'out' });
    else if (id === BOSS && every) {
      out.push(bosses.length
        ? { place: 'Endless street', detail: `Every ${nth(every)}wave is a boss wave, but ${bosses.map(enemyName).join(', ')} takes its place today.`, state: 'out' }
        : { place: 'Endless street', detail: `The boss of every ${nth(every)}wave.`, state: 'in' });
    } else if (unlock !== undefined) out.push({ place: 'Endless street', detail: `Can appear from wave ${unlock} on.`, state: 'in' });
  }
  const pit = obj(t.sibling('arena')?.pit);
  if (pit) {
    const live = arr(pit.squad_mix).map(str), full = arr(pit.squad_mix_full).map(str);
    if (live.includes(id)) out.push({ place: 'Arena pit', detail: 'In the squad the pit sends today.', state: 'in' });
    else if (full.includes(id)) out.push({ place: 'Arena pit', detail: 'Only in the full squad mix, which is not the one in use.', state: 'out' });
  }
  const waves = t.sibling('enemy_waves');
  const curve = str(waves?.curve);
  if (waves && curve) {
    arr(obj(waves.curves)?.[curve]).map(obj).forEach((w, i) => out.push(waveLine('Test pit', `Wave ${i + 1} on the \u201C${curve}\u201D difficulty curve`, groups(w, 'arch'), id, 'test')));
  }
  return out.filter((a): a is EnemyAppearance => !!a);
}
