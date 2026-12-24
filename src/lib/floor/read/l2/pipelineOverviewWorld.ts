/** Server-only: the opening views of things that stand in the world: an effect, a prop, a save point, a generated character. */
import type { Block, BlockOf } from '@/lib/floor/model/l2/pipelineBlocks';
import { compact } from '../derive';
import { arr, obj } from './catalog';
import { label, plainSayer, rgbOf } from './pipelineBlocks';
import { some, type Overview } from './pipelineParts';
import { list, num, text, type Json, type RecordCtx } from './rules/record';

const word = (id: unknown) => label(String(id).split('_').pop() ?? '');
const span = (v: unknown): [number, number] | undefined => { const m = /([\d.]+)\s*[\u2013-]\s*([\d.]+)/.exec(String(v)); return m ? [Number(m[1]), Number(m[2])] : undefined; };

export function vfxOverview(ctx: RecordCtx): Overview {
  const say = plainSayer(ctx);
  const b = obj(ctx.step('Behavior')?.behavior), timing = obj(b?.timing), end = num(timing?.totalDurationS), layers = list(b?.layers);
  const cost = ctx.step('GPU / LOD Budget'), gpu = obj(cost?.gpuBudget), lod = obj(cost?.lodTiers) ?? obj(gpu?.lodTiers) ?? {};
  const phases = list(timing?.phases).flatMap((p) => { const s = span(p.windowS); return s ? [compact({ from: s[0], to: s[1], label: label(String(p.phase)), text: say(p.reads, 220) })] : []; });
  const tracks: BlockOf<'timeline'>['tracks'] = [
    ...some(phases.length > 0 && { label: 'Reads as', tone: 'main' as const, items: phases }),
    ...layers.flatMap((l) => {
      const to = num(l.endsAtS), from = Number(/t = ([\d.]+)/.exec(String(l.spawn))?.[1] ?? 0);
      return to === undefined ? [] : [{ label: word(l.layer), tone: 'light' as const, items: [compact({ from, to, label: num(l.particleCap) !== undefined ? `${num(l.particleCap)} particles` : word(l.layer), text: say(l.job, 220) })] }];
    }),
  ];
  const ms = num(gpu?.gpuMs), limit = num(gpu?.classBudgetMs), peak = num(timing?.peakConcurrentParticles), cap = num(gpu?.particlesCap);
  const meters: BlockOf<'meters'>['items'] = [
    ...some(ms !== undefined && limit !== undefined && { label: 'Time on the graphics card', value: ms, min: 0, max: limit * 1.1, limit, unit: 'ms' }),
    ...some(peak !== undefined && cap !== undefined && { label: 'Particles alive at once', value: peak, min: 0, max: Math.round(cap * 1.1), limit: cap }),
  ];
  const tiers = Object.entries(lod).flatMap(([, v]) => { const o = obj(v), d = text(o?.distanceM), s = num(o?.spawnScalar); return o && d && s !== undefined ? [[d.replace(/^0 <= d < ([\d.]+)$/, 'Closer than $1 m').replace(/^([\d.]+) <= d <= ([\d.]+)$/, '$1 to $2 m').replace(/^d > ([\d.]+)$/, 'Beyond $1 m'), s === 0 ? 'Not drawn' : `${Math.round(s * 100)}% of the particles`, num(o.gpuBudgetMs) !== undefined ? `${num(o.gpuBudgetMs)} ms` : '']] : []; });
  return {
    figures: [...some(end !== undefined && { label: 'Seconds', value: end }), ...some(layers.length > 0 && { label: 'Layers', value: layers.length })],
    blocks: [
      ...some(end !== undefined && tracks.length > 0 && ({ t: 'timeline', title: 'From hit to gone', wide: true, end, tracks } satisfies Block)),
      ...some(meters.length > 0 && ({ t: 'meters', title: 'What it costs', items: meters, note: 'Worked out from the particle counts and sizes, not timed on a machine.' } satisfies Block)),
      ...some(tiers.length > 0 && ({ t: 'table', title: 'By distance', columns: ['Camera', 'Drawn', 'Cost'], rows: tiers } satisfies Block)),
    ],
  };
}

export function propOverview(ctx: RecordCtx): Overview {
  const say = plainSayer(ctx);
  const states = obj(ctx.step('Destruction States')?.destructionStates) ?? {}, act = obj(ctx.step('Interaction')?.interaction), max = num(obj(act?.healthThreshold)?.total);
  const bands = Object.entries(states).flatMap(([k, v]) => {
    const o = obj(v), r = span(o?.hpRange), zero = /^0\b/.test(text(o?.hpRange) ?? '');
    return o && (r || zero) ? [compact({ name: label(k), from: r?.[0] ?? 0, to: r?.[1] ?? 0, range: text(o.hpRange), text: say(text(o.mesh)?.replace(/, \w+\.\w+\)/, ')'), 220) })] : [];
  }).map((b, i, all) => ({ ...b, to: all[i + 1]?.from ?? b.to })); // "80 to 41", then "40 to 1": one bar without gaps
  const tris = Object.entries(obj(ctx.step('3D & LODs')?.triBudget) ?? {}).flatMap(([k, v], i) => { const o = obj(v), n = num(o?.tris), d = num(o?.switchDistanceM); return n === undefined ? [] : [[k.replace('LOD', 'Level '), i === 0 ? 'Up close' : d === undefined ? 'Distance not recorded' : `From ${d} m`, n.toLocaleString('en-US')]]; });
  const phys = obj(ctx.step('Collision & Physics')?.physics), drop = obj(obj(ctx.step('Loot on Destroy')?.lootOnDestroy)?.dropCount), either = obj(drop?.destroy) ?? obj(drop?.intact_open);
  const tint = rgbOf(obj(obj(ctx.step('Material')?.material)?.parameters)?.BaseColorTint);
  const ways = ([['Open it', act?.openBehavior], ['Break it', act?.destroyBehavior]] as const).flatMap(([name, v]) => { const t = say(v, 420); return t ? [{ name, text: t }] : []; });
  const mass = num(phys?.massKg), lo = num(either?.min), hi = num(either?.max);
  return {
    figures: [...some(max !== undefined && { label: 'Life', value: max }), ...some(mass !== undefined && { label: 'Kilograms', value: mass }), ...some(lo !== undefined && hi !== undefined && { label: 'Items inside', value: lo === hi ? lo : `${lo} to ${hi}` })],
    blocks: [
      ...some(max !== undefined && bands.length > 0 && ({ t: 'gauge', title: 'As it takes damage', wide: true, max, unit: 'life', bands } satisfies Block)),
      ...some(ways.length > 0 && ({ t: 'cards', title: 'Two ways to the loot', wide: true, items: ways } satisfies Block)),
      ...some(tris.length > 0 && ({ t: 'table', title: 'Detail by distance', columns: ['Model', 'Camera', 'Triangles'], rows: tris } satisfies Block)),
      ...some(tint && ({ t: 'swatches', title: 'Tint', items: [{ name: 'Weathered wood', rgb: tint }], note: 'A flat sample of the colour laid over the texture.' } satisfies Block)),
    ],
  };
}

export function savePointOverview(ctx: RecordCtx): Overview {
  const say = plainSayer(ctx);
  const load = obj(ctx.step('Load-Time Budget')?.loadBudget), ms = num(load?.projectedMs), target = num(load?.targetMs);
  const t = obj(ctx.step('Save Triggers')?.triggers), auto = list(t?.autosaveTriggers), slots = obj(obj(ctx.step('Cloud / Local Storage')?.storage)?.slotModel);
  const design = obj(ctx.step('Concept Brief')?.designPositions) ?? {};
  const when = (x: Json) => { const e = (text(x.event) ?? '').split(' \u2014 ')[0]; return e; };
  const saves = auto.map((x) => compact({ text: when(x), ...(/^does not save/i.test(text(x.slotRule) ?? '') ? { word: 'Does not save', off: true } : { word: 'Saves' }), said: say(x.note, 220) }));
  const NAMES: Readonly<Record<string, string>> = { restHeals: 'Resting heals', restDoesNotRespawn: 'The world stays as it is', deathCost: 'What death costs', noDeathSave: 'Death never saves', combatRefusal: 'Not in a fight' };
  const rules = Object.entries(design).flatMap(([k, v]) => { const x = say(v, 260); return x ? [{ label: NAMES[k] ?? label(k), text: x }] : []; });
  const manual = arr(slots?.manualSlots).length, built = say(obj(ctx.step('Concept Brief')?.buildState)?.specifiedNotBuilt, 400);
  return {
    figures: [...some(manual > 0 && { label: 'Save slots', value: manual }), ...some(ms !== undefined && { label: 'To load, ms', value: ms })],
    blocks: [
      ...some(rules.length > 0 && ({ t: 'facts', title: 'What a rest means', rows: rules } satisfies Block)),
      ...some(saves.length > 0 && ({ t: 'checks', title: 'When the game saves by itself', items: saves } satisfies Block)),
      ...some(ms !== undefined && target !== undefined && ({ t: 'meters', title: 'How long a load takes', items: [{ label: 'Halfway through the game', value: ms, min: 0, max: Math.round(target * 1.15), limit: target, unit: 'ms' }], note: 'Estimated from what a save holds. No load has been timed yet.' } satisfies Block)),
      ...some(built && ({ t: 'prose', title: 'Written, not built', text: built } satisfies Block)),
    ],
  };
}

export function characterOverview(ctx: RecordCtx): Overview {
  const say = plainSayer(ctx);
  const tries = (step: string) => { const d = ctx.step(step), pick = num(d?.selected); return list(d?.candidates).map((c, i) => ({ c, chosen: i === pick })); };
  const card = ({ c, chosen }: { c: Json; chosen: boolean }, i: number) => compact({
    name: `Try ${i + 1}`, text: say(text(c.verdict)?.replace(/^(PASS|FAIL) \u2014 /, '').replace(/^face gate PASS (?:\u2014|\+) /, 'The face holds: '), 240), ...(chosen ? { word: 'Chosen' } : { word: 'Not used', off: true }),
    facts: [['Made as', text(c.name)?.replace(/_/g, ' ')], ['Triangles', num(c.triangles)?.toLocaleString('en-US')], ['Size', num(c.sizeMB) !== undefined ? `${num(c.sizeMB)} MB` : undefined]].flatMap(([l, v]) => (v ? [{ label: String(l), text: v }] : [])),
  });
  const mesh = tries('3D Generation').map(card), plates = tries('Concept 2D').map(card);
  const gates = (['Face Gate 2D', 'Face Gate 3D'] as const).flatMap((step) => list(ctx.step(step)?.checks).map((k) => {
    const where = step === 'Face Gate 2D' ? 'In the drawing' : 'In the model', seen = say(k.value, 240) ?? '', criterion = say(k.criterion, 200) ?? '';
    const result = typeof k.result === 'string' ? k.result.trim().toLowerCase() : '';
    if (result === 'pass') return { text: criterion, state: 'done', said: `${where}: ${seen}` };
    if (result === 'fail') return { text: criterion || seen, word: 'Failed', off: true, said: criterion && seen ? `${where} it failed: ${seen}` : `${where} it failed.` };
    // Undecided is only a check with no result; a word the page does not know is said as it was written.
    return { text: seen || criterion, state: 'unknown', said: result ? `${where}. Its result reads \u201C${result}\u201D, which is neither a pass nor a fail.` : `${where}. Nobody has decided yet whether it counts.` };
  })).filter((x) => x.text);
  const tier = obj(ctx.step('Game-Tier Convert')?.measured), before = num(obj(tier?.hqMaster)?.triangles), after = num(tier?.triangles);
  const clips = list(obj(ctx.step('Rig & Clips')?.clipCensus)?.clips).map((c) => [label(String(c.preset)), num(c.durationSec) === undefined ? 'Not recorded' : `${num(c.durationSec)} s`, num(c.sizeMB) === undefined ? 'Not recorded' : `${num(c.sizeMB)} MB`]);
  const plays = arr(ctx.step('Playable Wire')?.features).map((x) => say(x, 240)).filter((x): x is string => !!x);
  return {
    intro: 'A hero made end to end by the pipeline: drawn, modelled, rigged, and running in a test project of her own.',
    figures: [...some(after !== undefined && { label: 'Triangles in the game', value: after.toLocaleString('en-US') }), ...some(clips.length > 0 && { label: 'Clips', value: clips.length })],
    blocks: [
      ...some(plates.length > 0 && ({ t: 'cards', title: 'The drawing', note: 'The hero is modelled from the chosen one.', wide: true, items: plates } satisfies Block)),
      ...some(mesh.length > 0 && ({ t: 'cards', title: 'The model, built from that drawing', wide: true, items: mesh } satisfies Block)),
      ...some(gates.length > 0 && ({ t: 'checks', title: 'Does the face hold?', items: gates } satisfies Block)),
      ...some(before !== undefined && after !== undefined && ({ t: 'meters', title: 'Made light enough for a game', items: [{ label: 'As generated', value: before, min: 0, max: before, unit: 'triangles' }, { label: 'In the game', value: after, min: 0, max: before, unit: 'triangles' }] } satisfies Block)),
      ...some(clips.length > 0 && ({ t: 'table', title: 'It moves', columns: ['Clip', 'Length', 'File'], rows: clips } satisfies Block)),
      ...some(plays.length > 0 && ({ t: 'list', title: 'What already plays', items: plays } satisfies Block)),
    ],
  };
}
