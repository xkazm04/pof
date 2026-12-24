/** The faction and status-effect sheets, read from their step artifacts. */
import type { FactionSheet, StatusSheet } from '@/lib/floor/model/l2/tableSheets';
import { compact } from '../../derive';
import { isInternalWording } from '../../internalWords';
import { arr, obj } from '../catalog';
import { firstSentence, list, num, prose, refOf, text, type Json, type RecordCtx } from './record';

export function factionSheet(ctx: RecordCtx): FactionSheet {
  const tiers = list(ctx.step('Standing & Rep Tiers')?.tiers);
  const by = (rows: Json[]) => new Map(rows.map((r) => [text(r.tier), r]));
  const rewards = by(list(ctx.step('Tier Rewards')?.tierRewards));
  const hooks = by(list(ctx.step('Greeting & Disposition Hooks')?.greetingHooks));
  const names = new Map(tiers.map((t) => [num(t.index), text(t.tier)]));
  return {
    type: 'faction',
    ladder: tiers.map((t) => {
      const k = text(t.tier);
      return compact({
        tier: k ?? 'Tier', from: num(t.minPoints), to: num(t.maxPoints), trade: typeof t.tradeAllowed === 'boolean' ? t.tradeAllowed : undefined, discountPct: num(t.discountPct), decayPerDay: num(t.decayPerDay),
        label: text(t.label, 1000), reward: firstSentence(prose(ctx, rewards.get(k)?.reward)), greeting: text(hooks.get(k)?.en, 600)?.replace(/\{(\w+)\}/g, '[your $1]'), mood: text(hooks.get(k)?.disposition),
      });
    }),
    moves: list(ctx.step('Action \u2192 Reputation')?.actionDeltas).flatMap((a) => {
      const delta = num(a.delta);
      const lo = num(a.minTierIndex);
      return [compact({
        action: text(a.action) ?? 'Action', delta, sets: a.mode === 'set' ? true : undefined, often: text(a.cooldown)?.replace(/\s*[\u2014;].*$/, ''),
        cap: text(a.capGroup), from: lo ? names.get(lo) : undefined,
      })];
    }).sort((a, b) => (b.delta ?? -Infinity) - (a.delta ?? -Infinity)),
    members: list(ctx.step('NPC Members')?.members).map((m) => {
      const { ref } = refOf(ctx, m.catalogEntity, 'characters');
      return compact({ name: text(m.name) ?? 'Member', role: (text(m.role) ?? '').split(' \u2014 ')[0] || 'Member', post: prose(ctx, m.post)?.replace(/^./, (c) => c.toUpperCase()), ref });
    }),
  };
}

const HOLD: Readonly<Record<string, string>> = { highest: 'The strongest one wins', refresh: 'A new hit restarts the clock', additive: 'Every hit adds one' };

/** The engine's numbers, read out of the design's own note about what is compiled today. */
function engineDelta(effect: Json, balance: Json | undefined): StatusSheet['engine'] {
  const note = arr(obj(effect.buildState)?.delta).map(String).join(' ');
  const m = /duration ([\d.]+) s, period ([\d.]+) s and a STATIC Health -([\d.]+)/i.exec(note);
  const cross = obj(effect.crossReferences);
  const [far, real] = [num(cross?.derivedLaunchDistanceM), num(cross?.realizedLaunchDistanceM)];
  const out: NonNullable<StatusSheet['engine']> = [];
  if (m) {
    const design = (v: unknown) => (num(v) === undefined ? 'not recorded' : `${num(v)} s`);
    out.push({ label: 'Lasts', design: design(effect.duration), built: `${Number(m[1])} s` }, { label: 'Ticks every', design: design(effect.period), built: `${Number(m[2])} s` });
    out.push({ label: 'Damage per tick', design: num(balance?.referenceHit) !== undefined ? 'grows with the hit' : 'set by the hit', built: `always ${Number(m[3])}` });
  }
  if (far !== undefined && real !== undefined && far !== real) out.push({ label: 'Throws the target', design: `${far} m`, built: `${real} m` });
  return out.length ? out : undefined;
}

function whatItDoes(e: Json): StatusSheet['does'] {
  const x = obj(e.crossReferences) ?? {};
  const out: NonNullable<StatusSheet['does']> = [];
  const mag = num(e.magnitude);
  if (e.controlType === 'disorient' && mag !== undefined) out.push({ label: 'Movement speed', value: `${Math.round(mag * 100)}% of normal`, ...(num(x.dazedWalkSpeedCmS) !== undefined && num(x.walkSpeedCmS) !== undefined ? { note: `Walking falls from ${(num(x.walkSpeedCmS) as number) / 100} to ${(num(x.dazedWalkSpeedCmS) as number) / 100} m/s.` } : {}) });
  if (e.blocksAttacks === true) out.push({ label: 'Attacks', value: 'Blocked' });
  if (e.blocksCasts === true) out.push({ label: 'Spells', value: 'Blocked' });
  if (e.controlType === 'displacement') {
    if (mag !== undefined) out.push({ label: 'Launch speed', value: `${mag / 100} m/s` });
    if (num(x.derivedAirborneSec) !== undefined) out.push({ label: 'In the air', value: `${num(x.derivedAirborneSec)} s`, note: 'Lands, then the effect ends.' });
    if (num(x.derivedLaunchDistanceM) !== undefined) out.push({ label: 'Thrown', value: `${num(x.derivedLaunchDistanceM)} m` });
  }
  return out.length ? out : undefined;
}

/** What a test checklist already settles about an effect nobody has designed yet. */
function fromChecks(checks: readonly string[]): StatusSheet['does'] {
  const all = checks.join('\n');
  const slow = /at most a (\d+)% reduction/.exec(all);
  const out: NonNullable<StatusSheet['does']> = [];
  if (slow) out.push({ label: 'Slows movement by', value: `${slow[1]}% at most` });
  if (/writes no damage/.test(all)) out.push({ label: 'Damage', value: 'None' });
  if (/highest-stack law/.test(all)) out.push({ label: 'When hit again', value: 'The strongest one wins' });
  if (/cleanse removes/.test(all)) out.push({ label: 'Cleanse', value: 'Ends it at once' });
  return out.length ? out : undefined;
}

export function statusSheet(ctx: RecordCtx): StatusSheet {
  const e = obj(ctx.step('Effect Logic')?.effect);
  const b = obj(ctx.step('Balance')?.balance);
  const gate = ctx.step('Test Gate');
  const [mag, period, duration] = [num(e?.magnitude), num(e?.period), num(e?.duration)];
  const count = period && duration ? Math.round(duration / period) : 0;
  const ladder = list(obj(b?.postResist)?.ladder).flatMap((r) => {
    const res = num(r.fireResistance); const total = num(r.totalOver4s);
    return res === undefined || total === undefined ? [] : [compact({ label: `${Math.round(res * 100)}%`, total, perSecond: num(r.appliedDps), unit: 'damage', note: text(r.note) })];
  });
  const scaled = list(obj(b?.resistanceScaling)?.tiers).flatMap((r) => {
    const immune = r.mechanism === 'tag'; const m = num(r.distanceM);
    return !immune && m === undefined ? [] : [compact({ label: text(r.archetype)?.replace(/^./, (c) => c.toUpperCase()) ?? 'Target', total: immune ? 0 : m as number, unit: 'm thrown', note: immune ? 'Immune' : r.liveToday === false ? 'Planned: this resistance is not in the game yet' : undefined })];
  });
  const rivals = list(obj(b?.ailmentLadder)?.rows).flatMap((r) => {
    const [total, dps] = [num(r.total), num(r.dps)];
    const name = text(r.ailment);
    return total === undefined || dps === undefined || !name ? [] : [compact({ name: name.replace(/\s*\(.*\)/, '').replace(/^./, (c) => c.toUpperCase()), total, perSecond: dps, window: text(r.window) ?? '', stacking: text(r.stacking) ?? '', here: /the design/.test(name) ? true : undefined })];
  });
  const listed = !e && Array.isArray(gate?.checks) ? gate.checks.map((c) => String(c).replace(/^[A-Z]-?\d+\s*/, '')) : [];
  // A state's tag reads as the state; a check that still names engine parts is counted and not shown.
  const open = listed.map((c) => c.replace(/\b(removes|grants) State\.([A-Z][a-z]+)/g, (_, does: string, x: string) => `${does} the ${x.toLowerCase()} state`)).filter((c) => !isInternalWording(c));
  const src = refOf(ctx, obj(e?.crossReferences)?.sourceAbility ?? obj(e?.crossReferences)?.referenceHitSource, 'spellbook');
  const seedRef = src.ref ? src : refOf(ctx, /spellbook::[\w-]+/.exec(text(ctx.data.description) ?? '')?.[0], 'spellbook');
  const hit = num(b?.referenceHit);
  return compact({
    type: 'status' as const, family: ctx.entity.categoryPath?.[0],
    duration, period: period || undefined, stacking: text(e?.stacking) ? HOLD[text(e?.stacking) as string] ?? text(e?.stacking) : undefined, maxStacks: num(e?.maxStacks),
    dispellable: typeof e?.dispellable === 'boolean' ? e.dispellable : undefined, damageType: text(e?.sourceDamageType),
    immunity: num(obj(e?.crossReferences)?.immunityWindowSec),
    tick: mag !== undefined && mag < 0 && count > 0 && period && duration ? {
      amount: -mag, count, perSecond: Math.round((-mag / period) * 1000) / 1000, total: Math.round(-mag * count * 1000) / 1000,
      basis: hit !== undefined ? `For a hit that dealt ${hit} damage.` : 'As designed.',
    } : undefined,
    does: e ? whatItDoes(e) : fromChecks(listed),
    resist: ladder.length ? ladder : scaled.length ? scaled : undefined, rivals: rivals.length ? rivals : undefined,
    engine: e ? engineDelta(e, b) : undefined,
    checks: open.length ? open.slice(0, 14) : undefined, checksLeftOut: listed.length > open.length ? listed.length - open.length : undefined,
    sources: seedRef.name ? [compact({ name: seedRef.name, ref: seedRef.ref })] : undefined,
  });
}
