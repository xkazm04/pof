/**
 * Server-only: the opening view of a pipeline record, in the shape that suits its catalog: a cutscene on a clock, a
 * material as its settings, movement clips on a compass, a contract as its beats. Every part is read from the record's
 * steps and left out when its step wrote nothing. A catalog without a treatment here opens on what its first steps wrote.
 */
import type { Block, BlockOf } from '@/lib/floor/model/l2/pipelineBlocks';
import { compact, trunc } from '../derive';
import { arr, obj } from './catalog';
import { label, plainSayer, rgbOf } from './pipelineBlocks';
import { listWords } from './graph/words';
import { at, shortName, some, type Overview } from './pipelineParts';
import { propOverview, savePointOverview, vfxOverview, characterOverview } from './pipelineOverviewWorld';
import { STORY_CHECK } from './questProduction';
import { linkOf, list, num, refTo, text, type RecordCtx } from './rules/record';

/** A beat's place on the clock; an end nobody recorded is said, never read as 0:00. */
const when = (from: number | undefined, to: number | undefined): string | undefined =>
  (from === undefined ? undefined : to === undefined ? `From ${at(from)}, end not recorded` : `${at(from)} to ${at(to)}`);

function cutscene(ctx: RecordCtx): Overview {
  const say = plainSayer(ctx);
  const sheet = ctx.step('Beat Sheet & Shot List'), beats = list(sheet?.beats), end = num(sheet?.totalDurationSecs);
  const span = (x: Record<string, unknown>) => { const from = num(x.tcIn), to = num(x.tcOut); return from === undefined ? undefined : compact({ from, to }); };
  const shots = beats.flatMap((b) => list(b.shots));
  const tracks: BlockOf<'timeline'>['tracks'] = [];
  if (beats.length) tracks.push({ label: 'Beats', tone: 'main', items: beats.flatMap((b, i) => { const s = span(b); return s ? [compact({ ...s, label: String(num(b.index) ?? i + 1), text: say(b.description, 200) })] : []; }) });
  if (shots.length) tracks.push({ label: 'Shots', items: shots.flatMap((x, i) => { const s = span(x); return s ? [compact({ ...s, label: String(i + 1), text: say(x.note, 200) })] : []; }) });
  const clips = list(ctx.step('Blocking / Body Anim')?.clipTimeline);
  for (const who of [...new Set(clips.map((c) => text(c.actor)).filter((x): x is string => !!x))]) {
    tracks.push({ label: label(who), tone: 'body', items: clips.filter((c) => c.actor === who).flatMap((c) => { const s = span(c); return s ? [{ ...s, label: shortName(String(c.clip)) }] : []; }) });
  }
  const fx = list(obj(ctx.step('VFX')?.vfx)?.systems).flatMap((x) => {
    const t = /tc ([\d.]+)(?:[\u2013-]([\d.]+)|, ([\d.]+) s)?/.exec(String(x.beat));
    if (!t) return [];
    const from = Number(t[1]), to = t[2] ? Number(t[2]) : t[3] ? from + Number(t[3]) : undefined;
    return [compact({ from, to, label: shortName(String(x.system).replace(/ \(.*/, '')), text: say(x.description, 200) })];
  }).sort((a, b) => a.from - b.from);
  if (fx.length) tracks.push({ label: 'Effects', tone: 'light', items: fx });
  const sound = list(obj(ctx.step('Music & SFX')?.musicSfx)?.sfxCues).flatMap((x) => { const from = num(x.tc); return from === undefined ? [] : [compact({ from, label: trunc((say(x.description, 200) ?? shortName(String(x.cue))).split(/ \u2014 |, /)[0], 40) ?? 'Sound', text: say(x.description, 200) })]; });
  if (sound.length) tracks.push({ label: 'Sounds', tone: 'sound', items: sound });
  const caps = list(obj(ctx.step('Subtitles & Loc')?.closedCaptions)?.entries).flatMap((x) => { const from = num(x.tc), t = text(x.source); return from === undefined || !t ? [] : [compact({ from, to: num(x.holdSecs) ? from + (num(x.holdSecs) ?? 0) : undefined, label: t })]; });
  if (caps.length) tracks.push({ label: 'Captions', tone: 'sound', items: caps });
  const spine = obj(ctx.step('Concept Brief')?.dramaticSpine) ?? {};
  const drama = (['question', 'want', 'cost', 'turn', 'answer'] as const).flatMap((k) => { const t = say(spine[k], 260)?.replace(/\s*\((?:[^()]*\btc=[^()]*)\)/g, '').replace(/^tc=\d+ \u2014 /, ''); return t ? [{ label: label(k), text: t.charAt(0).toUpperCase() + t.slice(1) }] : []; });
  return {
    figures: [...some(end !== undefined && { label: 'Seconds', value: end }), ...some(beats.length > 0 && { label: 'Beats', value: beats.length }), ...some(shots.length > 0 && { label: 'Shots', value: shots.length })],
    blocks: [
      ...some(end !== undefined && tracks.length > 0 && ({ t: 'timeline', title: 'On one clock', wide: true, end, tracks } satisfies Block)),
      ...some(beats.length > 0 && ({
        t: 'cards', title: 'Beat by beat', wide: true, ordered: true,
        items: beats.map((b, i) => {
          const whole = say(b.description, 420) ?? '', head = whole.split(/(?<=[.!?])\s+/)[0], rest = whole.slice(head.length).trim();
          return compact({ name: trunc(head, 200) ?? `Beat ${i + 1}`, tag: when(num(b.tcIn), num(b.tcOut)), text: rest || undefined, facts: say(b.shot, 260) ? [{ label: 'Camera', text: say(b.shot, 260) ?? '' }] : undefined });
        }),
      } satisfies Block)),
      ...some(drama.length > 0 && ({ t: 'facts', title: 'The drama', rows: drama } satisfies Block)),
    ],
  };
}

const RANGE = /(-?[\d.]+)\s*[-\u2013]\s*([\d.]+)\s*$/;

function material(ctx: RecordCtx): Overview {
  const p = obj(ctx.step('Parameters')?.params) ?? {}, units = obj(p.units) ?? {};
  const waiting = new Set(arr(p.notAppliedToAsset).map(String));
  const tint = Object.keys(p).find((k) => /tint/i.test(k)), rgb = tint ? rgbOf(p[tint]) : undefined;
  const meters = Object.entries(p).flatMap(([k, v]) => {
    const value = num(v), unit = text(units[k]), r = unit ? RANGE.exec(unit) : null;
    if (value === undefined || !r) return [];
    const what = unit?.replace(/,? working range.*$/, '').replace(RANGE, '').replace(/^unitless\b\s*/, '').trim();
    return [compact({ label: label(k), value, min: Number(r[1]), max: Number(r[2]), text: what && what.length > 3 ? what.charAt(0).toUpperCase() + what.slice(1) : undefined, flag: waiting.has(k) ? 'Not on the asset yet' : undefined })];
  });
  const cost = obj(ctx.step('LOD/Perf Budget')?.perfBudget), used = num(cost?.instructionCount), limit = num(cost?.target);
  const surface = obj(ctx.step('Surface Type')?.surfaceType), say = plainSayer(ctx);
  const maps = obj(ctx.step('Maps')?.requiredMaps) ?? {};
  return {
    figures: [...some(text(surface?.class) && { label: 'Surface', value: label(text(surface?.class) ?? '') }), ...some(used !== undefined && { label: 'Instructions', value: used })],
    blocks: [
      ...some(rgb && ({ t: 'swatches', title: 'Tint', items: [{ name: 'The colour laid over the stone texture', rgb }], note: 'A flat sample. In the game it multiplies the texture, so the wall reads darker and rougher.' } satisfies Block)),
      ...some(meters.length > 0 && ({ t: 'meters', title: 'Its settings, each on its working range', items: meters } satisfies Block)),
      ...some(used !== undefined && limit !== undefined && ({ t: 'meters', title: 'What it costs to draw', items: [{ label: 'Shader instructions', value: used, min: 0, max: Math.round(limit * 1.1), limit }], note: say(cost?.note, 220) } satisfies Block)),
      ...some(Object.keys(maps).length > 0 && ({ t: 'list', title: 'Textures it needs', items: Object.keys(maps).map(label) } satisfies Block)),
      ...some(surface && ({ t: 'facts', title: 'When something touches it', rows: [['Footsteps', surface.footstepCue]].flatMap(([l, v]) => { const t = /NOT PRODUCED/.test(String(v)) ? 'No footstep sound has been made for it yet.' : say(v, 260); return t ? [{ label: String(l), text: t }] : []; }) } satisfies Block)),
    ].filter((b) => b.t !== 'facts' || b.rows.length > 0),
  };
}

const SAMPLE = /^(.+)@\((-?[\d.]+),\s*(-?[\d.]+)\)$/;

function movement(ctx: RecordCtx): Overview {
  const made = (step: string) => { const d = ctx.step(step); return { created: arr(d?.created).map(String), skipped: arr(d?.skipped).map(String) }; };
  const points = made('Blend Space Grid').created.flatMap((x) => { const m = SAMPLE.exec(x); return m ? [{ name: label(m[1]), deg: Number(m[2]), speed: Number(m[3]) / 100 }] : []; })
    .filter((p, i, all) => all.findIndex((q) => q.name === p.name) === i); // straight back is listed twice, at 180 and -180
  const clips = made('Import Mixamo Clips'), names = [...clips.created, ...clips.skipped];
  const used = new Set(points.map((p) => p.name));
  const roll = made('AM_Roll Montage').created;
  const speeds = [...new Set(points.map((p) => p.speed))].filter((x) => x > 0).sort((a, b) => a - b);
  return {
    intro: names.length && speeds.length ? `How the player walks, runs, steps sideways and rolls: ${names.length} recorded clips, mixed by direction and speed.` : undefined,
    figures: [...some(names.length > 0 && { label: 'Clips', value: names.length }), ...some(points.length > 0 && { label: 'Blend points', value: points.length }), ...some(speeds.length > 0 && { label: 'Top speed, m/s', value: speeds[speeds.length - 1] })],
    blocks: [
      ...some(points.length > 0 && ({ t: 'compass', title: 'Which clip plays, by direction and speed', points, note: 'Forward is up. The game mixes the nearest clips, so a diagonal walk is part forward, part sideways.' } satisfies Block)),
      ...some(names.length > 0 && ({ t: 'checks', title: 'The clips', items: names.map((n) => (used.has(label(n)) ? { text: label(n), word: 'Moves the player' } : { text: label(n), word: 'Outside the mix', off: true })), note: roll.length ? 'The roll is its own move, played whole when the player presses it.' : undefined } satisfies Block)),
    ].map((b) => compact(b)),
    caveat: ctx.step('Playable Gate') ? undefined : 'Nobody has played it and passed it yet.',
  };
}

function contract(ctx: RecordCtx): Overview {
  const say = plainSayer(ctx);
  const plan = obj(ctx.step('Plan')?.plan), guards = obj(ctx.step('Guards')?.guards), pack = obj(ctx.step('Package')?.package);
  if (!plan) return { blocks: [] };
  const beats = list(plan.beats), cast = list(plan.characters), lines = obj(pack?.lines), fresh = new Set(list(pack?.newCharacters).map((c) => String(c.id)));
  const checks = list(obj(guards?.verdict)?.guards).map((g) => {
    const said = list(g.findings).map((f) => text(f.message, 200)?.replace(/\(unmeasured\)/, '').replace(/ \[[\w-]+\]$/, '')).filter((x): x is string => !!x);
    return compact({ text: STORY_CHECK[String(g.guard)] ?? label(String(g.guard)), state: g.state === 'green' ? 'done' : 'partial', said: said.length ? said.join(' ') : g.state === 'green' ? undefined : 'It has not passed yet.' });
  });
  const total = num(lines?.total), recorded = num(lines?.recorded);
  const quest = text(ctx.data.questId);
  return {
    intro: say(plan.logline, 600),
    figures: [...some(beats.length > 0 && { label: 'Beats', value: beats.length }), ...some(cast.length > 0 && { label: 'Characters', value: cast.length }), ...some(total !== undefined && { label: 'Lines written', value: total }), ...some(recorded !== undefined && { label: 'Recorded', value: recorded })],
    links: [...(quest ? [{ kind: 'quest', key: quest, desc: 'Its page as a quest' }] : []), ...cast.flatMap((c) => linkOf(refTo(ctx, 'characters', String(c.id)), 'In this contract'))],
    blocks: [
      ...some(say(plan.logline) && ({ t: 'prose', title: 'The story in one breath', lead: true, wide: true, text: say(plan.logline) ?? '' } satisfies Block)),
      ...some(beats.length > 0 && ({ t: 'cards', title: 'What happens', wide: true, ordered: true, items: beats.map((b, i) => compact({ name: text(b.title) ?? `Beat ${i + 1}`, text: say(b.summary, 520) })) } satisfies Block)),
      ...some(cast.length > 0 && ({ t: 'table', title: 'Who is in it', columns: ['Name', 'Part', 'In the game'], rows: cast.map((c) => [text(c.name) ?? label(String(c.id)), label(String(c.role ?? '')), fresh.has(String(c.id)) || c.status === 'new' ? 'New' : 'Already there']) } satisfies Block)),
      ...some(checks.length > 0 && ({ t: 'checks', title: 'Checked before it is built', items: checks } satisfies Block)),
      ...some(say(plan.goal) && ({ t: 'prose', title: 'What it is for', text: say(plan.goal, 1200) ?? '' } satisfies Block)),
      ...some(say(plan.whyNotFiller) && ({ t: 'prose', title: 'Why it earns its place', text: say(plan.whyNotFiller, 1200) ?? '' } satisfies Block)),
    ],
  };
}

function codex(ctx: RecordCtx): Overview {
  const say = plainSayer(ctx);
  const body = ctx.step('Lore Body'), graph = obj(ctx.step('Cross-References')?.graph);
  const nodes = new Map(list(graph?.nodes).map((n) => [String(n.id), (text(n.label) ?? String(n.id)).split(/ \u2014 | \[/)]));
  const name = (id: unknown) => nodes.get(String(id))?.[0] ?? label(String(id));
  const rules = obj(ctx.step('Unlock Rules')?.unlockRules);
  const unlock = ([['On the usual path', rules?.primary], ['Otherwise', rules?.fallback]] as const).flatMap(([l, r]) => { const t = say(obj(r)?.trigger, 300); return t ? [{ label: l, text: t }] : []; });
  const edges = list(graph?.edges).map((e) => [name(e.from), label((text(e.label) ?? '').split(' \u2014 ')[0]).toLowerCase(), name(e.to)]);
  return {
    figures: [...some(nodes.size > 1 && { label: 'Linked to', value: nodes.size - 1 })],
    blocks: [
      ...some(typeof body?.loreBody === 'string' && ({ t: 'prose', title: 'What the player reads', lead: true, text: trunc(body.loreBody, 4000) ?? '' } satisfies Block)),
      ...some(unlock.length > 0 && ({ t: 'facts', title: 'When the player gets to read it', rows: unlock } satisfies Block)),
      ...some(edges.length > 0 && ({ t: 'table', title: 'What it ties together', columns: ['This', 'does what', 'to this'], rows: edges } satisfies Block)),
    ],
  };
}

function hud(ctx: RecordCtx): Overview {
  const say = plainSayer(ctx);
  const logic = obj(ctx.step('State Logic')?.stateLogic), states = obj(logic?.states) ?? {}, low = num(logic?.lowHealthThreshold), crit = num(logic?.criticalThreshold);
  const palette = list(obj(ctx.step('Accessibility')?.palette)?.tokens), colour = (token: string) => rgbOf(palette.find((t) => t.token === token)?.hex);
  const pct = (v: number) => Math.round(v * 100);
  const bands: BlockOf<'gauge'>['bands'] = low === undefined || crit === undefined ? [] : [
    { name: 'full', from: 100, to: pct(low) }, { name: 'low', from: pct(low), to: pct(crit) }, { name: 'critical', from: pct(crit), to: 0 }, { name: 'dead', from: 0, to: 0 },
  ].filter((b) => obj(states[b.name])).map((b) => compact({
    ...b, name: label(b.name), range: b.from === b.to ? 'At 0%' : b.to === 0 ? `${b.from}% and below` : b.from === 100 ? `Above ${b.to}%` : `${b.from}% down to ${b.to}%`,
    text: say(obj(states[b.name])?.note, 300), rgb: b.name === 'dead' ? undefined : colour(b.name === 'full' ? 'FillColorFull' : 'FillColorLow'),
  }));
  const tokens = palette.flatMap((t) => { const rgb = rgbOf(t.hex); return rgb ? [compact({ name: label(String(t.token)), rgb, text: [say(t.appliesTo, 160), text(t.ratio) ? `contrast ${text(t.ratio)}` : undefined].filter(Boolean).join('; ') })] : []; });
  /** `ratio <= lowHealthThreshold` as a sentence, each named setting by its value. */
  const when = (v: unknown) => {
    const t = (text(v) ?? '').replace(/\b[a-z]+[A-Z]\w*\b/g, (k) => { const n = num(logic?.[k]); return n === undefined ? k : /dwell/i.test(k) ? `${n} s` : `${pct(n)}%`; })
      .replace(/\bratio\b/gi, 'life').replace(/\bdwell\b/g, 'time in this state').replace(/ <= /g, ' at or below ').replace(/ >= /g, ' at least ').replace(/ > /g, ' above ').replace(/ < /g, ' below ');
    return say(t, 200) ?? '';
  };
  const moves = list(logic?.transitions).map((x) => [label(String(x.from)), label(String(x.to)), when(x.trigger)]);
  return {
    blocks: [
      ...some(bands.length > 0 && ({ t: 'gauge', title: 'What the bar shows as life runs out', wide: true, max: 100, unit: '%', bands } satisfies Block)),
      ...some(tokens.length > 0 && ({ t: 'swatches', title: 'Its colours, measured on the dark ground', items: tokens } satisfies Block)),
      ...some(moves.length > 0 && ({ t: 'table', title: 'What changes its state', columns: ['From', 'To', 'When'], rows: moves } satisfies Block)),
    ],
  };
}

function iconSet(ctx: RecordCtx): Overview {
  const say = plainSayer(ctx);
  const atlas = obj(ctx.step('Atlas')?.atlas), tax = obj(ctx.step('Taxonomy')?.taxonomy), members = list(tax?.members);
  const cells = num(atlas?.slots) ?? num(tax?.pageSlots), count = num(tax?.count);
  const nameOf = (m: (typeof members)[number]) => text(m.school) ?? text(m.name) ?? 'Group';
  // A family without a count cannot take places on the sheet: it is named below instead of drawn as none.
  const uncounted = members.filter((m) => num(m.count) === undefined).map(nameOf);
  const groups = members.filter((m) => num(m.count) !== undefined).map((m) => compact({ name: nameOf(m), count: num(m.count) as number, rgb: /^none/.test(text(m.accent) ?? '') ? undefined : rgbOf(m.accent), text: text(m.glyph) ? `Marked with a ${text(m.glyph)}` : undefined, names: arr(m.rows).map((r) => label(String(r).split('_').pop() ?? '')) }));
  return {
    figures: [...some(count !== undefined && { label: 'Icons planned', value: count }), ...some(members.length > 0 && { label: 'Families', value: members.length }), ...some(cells !== undefined && { label: 'Places on the sheet', value: cells })],
    blocks: [
      ...some(cells !== undefined && groups.length > 0 && ({ t: 'sheet', title: 'The sheet, family by family', wide: true, columns: Math.round(Math.sqrt(cells)), cells, groups, note: `A colour marks a damage type. Families that deal no elemental damage carry none. ${uncounted.length ? `The sheet is incomplete: how many icons ${listWords(uncounted)} ${uncounted.length === 1 ? 'has' : 'have'} is not recorded, so ${uncounted.length === 1 ? 'it is' : 'they are'} not drawn.` : 'The empty places are kept for later icons.'}` } satisfies Block)),
      ...some(atlas && ({ t: 'facts', title: 'How each icon is drawn', rows: [['Size', atlas.cellSize], ['Room inside', atlas.liveArea], ['Layout', atlas.gridLayout]].flatMap(([l, v]) => { const t = say(v, 200); return t ? [{ label: String(l), text: t }] : []; }) } satisfies Block)),
    ],
  };
}

const BY_CATALOG: Readonly<Record<string, (ctx: RecordCtx) => Overview>> = {
  cutscenes: cutscene, materials: material, 'player-movement': movement, contracts: contract, codex, 'hud-elements': hud, 'icon-sets': iconSet,
  vfx: vfxOverview, props: propOverview, 'save-points': savePointOverview, 'character-pipeline': characterOverview,
};

export const overviewOf = (ctx: RecordCtx): Overview => BY_CATALOG[ctx.catalogId]?.(ctx) ?? { blocks: [] };
