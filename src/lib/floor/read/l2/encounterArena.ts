/**
 * Server-only: an arena record's written design (`pipeline_artifacts` of its layout, waves, hazards, rules and balance
 * steps) as a plan in metres, waves in seconds and a threat budget. A part no step has written is left out. Sentences
 * are composed from the step's own numbers; the steps' engine names stay under Sources.
 */
import type { Arena, Budget, Hazard, Point, Strike, Wave } from '@/lib/floor/model/l2/encounter';
import { compact } from '../derive';
import { arr, obj } from './catalog';
import { firstSentence, list, num, prose, refOf, text, type Json, type RecordCtx } from './rules/record';

const M = (cm: number) => Math.round(cm) / 100;
const pt = (v: unknown): Point | undefined => {
  const a = Array.isArray(v) ? v : arr(obj(v)?.location);
  const x = num(a[0]), y = num(a[1]);
  return x === undefined || y === undefined ? undefined : [M(x), M(y)];
};
const pts = (v: unknown): Point[] => arr(v).map(pt).filter((p): p is Point => !!p);
const has = <T,>(a: T[]): T[] | undefined => (a.length ? a : undefined);
const words = (id: string) => { const w = id.replace(/^GE_Hazard_/, '').replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase(); return w.charAt(0).toUpperCase() + w.slice(1); };
const n2 = (v: number) => Number(v.toFixed(2));
/** Design prose with its centimetres as metres. */
const said = (ctx: RecordCtx, v: unknown, n = 600): string | undefined => prose(ctx, v, n)?.replace(/(\d[\d,]*) cm\b/g, (_, x: string) => `${M(Number(x.replace(/,/g, '')))} m`);
/** What a run draws anew, by the design's own axis; an axis this list does not know keeps its name. */
const DRAWN: Readonly<Record<string, string>> = {
  'axis-arc-draw': 'Where the first wave appears', 'axis-wave2-edge': 'Which side the second wave comes from', 'axis-leader-modifier': 'What makes its leader stronger', 'axis-disc-delay': 'How long the fire waits before it grows',
};

/** An address is shown by the record's name; without that record, the bare words of the id. */
export function enemyOf(ctx: RecordCtx, archetype: string): { name: string; ref?: { kind: string; key: string } } {
  const link = list(ctx.step('Waves & Spawns')?.links).find((l) => l.role === 'spawn' && String(l.entityId).endsWith(archetype));
  const r = link ? refOf(ctx, `${String(link.catalogId)}::${String(link.entityId)}`) : {};
  return { name: r.name ?? words(archetype), ...(r.ref ? { ref: r.ref } : {}) };
}

function hazardOf(h: Json): Hazard | undefined {
  const at = pts(h.instances).length ? pts(h.instances) : pts([h.location]);
  if (!at.length) return undefined;
  const radii = Object.values(obj(h.radiusCm) ?? {}).map(num).filter((x): x is number => x !== undefined).map(M);
  const growth = obj(h.growth), rate = num(growth?.rateCmPerSec), growS = num(growth?.durationSec);
  const delays = arr(obj(growth?.startDelaySec)?.rolled).map(num).filter((x): x is number => x !== undefined);
  const dmg = num(h.damagePerTick), every = num(h.damageIntervalSec), type = text(h.damageType)?.toLowerCase();
  const dwell = num(h.armDwellSec), warn = num(h.telegraphSec);
  const lines = [
    dwell !== undefined ? `Stay ${dwell} s in one spot and it comes down${warn !== undefined ? `, after a ${warn} s warning` : ''}.` : '',
    dmg !== undefined ? `${dmg}${type ? ` ${type}` : ''} damage${every ? (every === 1 ? ' every second' : ` every ${every} s`) : ', once'}.` : '',
    radii.length > 1 && growS !== undefined && rate !== undefined ? `Its edge moves from ${radii[0]} m to ${radii[radii.length - 1]} m from the centre in ${growS} s.` : '',
    obj(h.rubble) ? 'The rubble blocks that cover for the rest of the fight.' : '',
  ].filter(Boolean).join(' ');
  const id = text(h.ge) ?? text(h.kind) ?? 'hazard';
  return compact({ id, name: words(id), at, text: lines || 'No numbers are written for it.', radii: has(radii), growS, delaysS: has(delays) });
}

const SIDE: Readonly<Record<string, string>> = { N: 'North', E: 'East', S: 'South', W: 'West' };

function wavesOf(ctx: RecordCtx, waves: Json, balance: Json | undefined, areaM2: number, hazards: readonly Hazard[]): Wave[] {
  const axes = list(obj(waves.variation)?.axes);
  const disc = hazards.find((h) => h.radii);
  return list(waves.waveDetails).flatMap((w, i) => {
    const n = num(w.wave) ?? i + 1, count = num(w.count);
    if (count === undefined) return [];
    const rare = obj(w.rarityComposition) ?? {};
    const ranks = ['Normal', 'Magic', 'Rare'].map((k) => [k, num(rare[k]) ?? 0] as const).filter(([, c]) => c > 0);
    const axis = axes.find((a) => new RegExp(`wave-?${n}\\b`, 'i').test(`${String(a.id)} ${String(a.name)}`));
    const pool = Object.values(obj(axis?.points) ?? {}).flatMap(pts);
    const sides = Object.entries(obj(axis?.edges) ?? {}).map(([key, e]) => ({ key, label: SIDE[key] ?? key, spots: [...pts([obj(e)?.leader]), ...pts(obj(e)?.escorts)] })).filter((x) => x.spots.length);
    const r = disc?.radii?.[Math.min(i, disc.radii.length - 1)];
    const rolls = Object.values(obj(obj(balance?.enemyLife)?.[`wave${n}ByRoll`]) ?? {}).map(num).filter((x): x is number => x !== undefined);
    const life = num(w.packLife) ?? (rolls.length ? Math.min(...rolls) : undefined);
    const most = rolls.length ? Math.max(...rolls) : undefined;
    return [compact({
      n, count, ...(({ name, ref }) => ({ enemy: name, ref }))(enemyOf(ctx, text(w.enemyArchetype) ?? 'enemy')),
      makeup: ranks.length > 1 ? ranks.map(([k, c]) => `${c} of ${k.toLowerCase()} rank`).join(', ') : ranks.length ? `all of ${ranks[0][0].toLowerCase()} rank` : undefined,
      everyS: num(w.spawnIntervalSec), delayS: num(w.delayBeforeWaveSec), spots: pts(w.spawnPoints),
      leads: /^leader\b/i.test(text(w.spawnOrder) ?? '') || undefined, pool: has(pool), sides: has(sides), life, lifeTo: most !== life ? most : undefined,
      hurtPerS: num(w.incomingDps), deadlyAfterS: num(w.secondsToEmptyReferenceBuffer),
      floorTaken: r !== undefined && areaM2 ? n2((Math.PI * r * r) / areaM2) : undefined,
    })];
  });
}

function strikesOf(waves: Json): Strike[] {
  return list(obj(waves.attackProfile)?.attacks).flatMap((a) => {
    const name = text(a.name), damage = num(a.damage), tell = num(a.tellMs), active = num(a.activeMs), rec = num(a.recoveryMs);
    return name && damage !== undefined && tell !== undefined && active !== undefined && rec !== undefined
      ? [compact({ name, damage, tellS: tell / 1000, activeS: active / 1000, recoverS: rec / 1000, share: num(a.weight) })] : [];
  });
}

function budgetOf(b: Json | undefined, waves: Json | undefined): Budget | undefined {
  const score = num(b?.derivedThreatScore), target = num(b?.tierTarget), norm = num(b?.tierThreatNorm);
  if (!b || score === undefined || target === undefined || !norm) return undefined;
  const parts = Object.entries(b).flatMap(([k, v]) => {
    const wave = /^wave(\d+)Threat$/.exec(k), value = num(v);
    const label = wave ? `Wave ${wave[1]}` : k === 'hazardPressure' ? 'The floor it takes away' : k === 'shearPressure' ? 'Falling cover' : undefined;
    return label && value ? [{ label, value: Math.round((value / norm) * 10) / 10 }] : [];
  });
  const span = obj(obj(obj(waves?.variation)?.budgetEnvelope)?.derivedThreatScore);
  const measured = /^analytic/i.test(text(b.measurementStatus) ?? '');
  return compact({
    parts, score, target, low: n2(target * 0.9), high: n2(target * 1.1), softest: num(span?.min), hardest: num(span?.max),
    basis: measured ? 'Worked out on paper from the enemy and hazard numbers. No fight has been run to measure it.' : undefined,
  });
}

/** Up to `n` whole sentences. */
const upTo = (t: string | undefined, n: number) => t?.split(/(?<=[.!?])\s+(?=[A-Z])/).slice(0, n).join(' ');

export function arenaOf(ctx: RecordCtx): Arena | undefined {
  const layout = obj(ctx.step('Encounter Layout')?.layout);
  const half = num(layout?.extentCm);
  if (!layout || half === undefined) return undefined;
  const waves = obj(ctx.step('Waves & Spawns')?.waves), balance = obj(ctx.step('Balance')?.balance);
  const rules = obj(ctx.step('Win/Loss Rules')?.winLoss), reset = obj(rules?.resetSemantics);
  const cover = list(layout.coverPoints).flatMap((c) => { const at = pt(c); return at ? [{ at, wideM: M(num(c.widthCm) ?? 100) }] : []; });
  const hazards = list(obj(ctx.step('Hazards')?.hazards)?.hazardList).map(hazardOf).filter((x): x is Hazard => !!x);
  const sideM = M(half * 2);
  const wave = waves ? wavesOf(ctx, waves, balance, sideM * sideM, hazards) : [];
  const total = wave.reduce((a, w) => a + w.count, 0);
  const variation = obj(waves?.variation);
  const mod = list(waves?.waveDetails).map((w) => obj(w.modifier)).find(Boolean);
  const leader = arr(mod?.rolled).flatMap((id) => {
    const m = obj(mod?.[String(id)]), name = text(m?.name), effect = upTo(said(ctx, m?.rule), 1);
    const first = list(variation?.decisionTable).find((d) => name && String(d.roll).includes(name));
    return name && effect ? [compact({ name, effect: effect.replace(/ \u2014 the pool rule.*$/, '.').replace(/ applied after.*$/, '.'), answer: text(first?.correctOrder)?.split(/[.,]/)[0], life: num(m?.leaderLife) })] : [];
  });
  const varies = list(variation?.axes).flatMap((a) => { const ways = num(a.combinations), name = DRAWN[String(a.id)] ?? text(a.name); return ways && name ? [{ name, ways }] : []; });
  const again = [
    [reset?.seed, /^replayed/i, 'A retry repeats the same draw: the same places, the same leader.'],
    [reset?.groundLoot, /^persists/i, 'Loot already on the floor stays there.'],
    [reset?.consumablesSpent, /^not restored/i, 'Consumables spent in the fight are not given back.'],
    [arr(rules?.edgeCases).join(' '), /mutual kill resolves as a win/, 'If the last enemy and the player die in the same moment, it counts as a win.'],
  ] as const;
  return compact({
    sideM, entrance: pt(reset?.respawnLocation), cover, holds: list(layout.tacticalPoints).filter((p) => p.hasNearbyCover === true).map(pt).filter((p): p is Point => !!p),
    hazards, waves: wave, waitsForKills: waves?.waitForKillsBeforeNextWave === true || undefined, strikes: waves ? strikesOf(waves) : [],
    leader: has(leader), budget: budgetOf(balance, waves), varies: has(varies), runs: num(variation?.combinationSpace),
    win: rules ? (text(rules.winCondition) === 'clear-all-waves' ? `Kill every enemy${total ? `: all ${total}, across ${wave.length} waves` : ''}.` : said(ctx, rules.winDetail, 400)) : undefined,
    lose: rules ? (text(rules.lossCondition) === 'player-death' ? 'The player dies. The whole fight starts again: every wave, the fire and the cover.' : said(ctx, rules.lossDetail, 400)) : undefined,
    after: has(again.filter(([v, re]) => typeof v === 'string' && re.test(v)).map(([, , words]) => words)),
    playerLife: num(obj(balance?.referenceBuild)?.buffer),
    thesis: upTo(said(ctx, layout.spatialThesis, 700), 1),
  });
}

export const introOf = (ctx: RecordCtx): string | undefined => firstSentence(said(ctx, ctx.step('Concept Brief')?.brief, 600)?.replace(/ areaLevel [\s\S]*$/, '')) ?? text(ctx.data.theme);
