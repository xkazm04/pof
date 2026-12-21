/**
 * The synthetic scale set: "Pillars of Fortune at production scale", a GENERATED fixture for performance gates and a
 * dev flag only (owner decision 6: never in the product header, never mixed into a real game). It replaces the
 * prototype's 3.7 MB `l1-scale.json` with its generator: the same plan (6,476 rows at `scale: 1`, 64,760 at the
 * 10x gate), the same production model, a seeded PRNG, so a seed gives the same rows every run.
 *
 * Honesty: the pseudo-game is `scale`, every collection says `synthetic: true` and `real: false`, every row `syn: true`
 * with an id starting `syn-`. Steps and owner facets come from the real Pillars collections passed in (`base`); a
 * collection Pillars has no node for (props, audio) is `proposedNode: true` with a generic asset pipeline.
 *
 * Production model (the prototype's `derivations/l1/scale-fixture.mjs`): each row draws a progress point (22 % barely
 * started, 44 % mid, 24 % late, 10 % complete); steps before it are mostly done, the step at it partial, steps after
 * it missing. Owner facets roll up their steps; an owner facet no step measures stays `unknown`.
 */
import type { Facet, FloorL1, L1Coverage, Row } from '@/lib/floor/types';
import { rollupCoverage, type CoverageState } from '@/lib/floor/states';

export const SCALE_GAME_ID = 'scale';
export const SCALE_SEED = 20261220;

interface PlanEntry { node: string; title: string; rows: number; kindHint: FloorL1['kindHint']; base?: string }

/** The prototype's plan: 6,476 rows in all. `base` names the real Pillars collection the pipeline comes from. */
export const SCALE_PLAN: readonly PlanEntry[] = [
  { node: 'items', title: 'Items', rows: 1800, kindHint: 'library', base: 'items' },
  { node: 'bestiary', title: 'Bestiary', rows: 600, kindHint: 'library', base: 'bestiary' },
  { node: 'characters', title: 'Characters', rows: 300, kindHint: 'library', base: 'characters' },
  { node: 'spellbook', title: 'Abilities', rows: 400, kindHint: 'library', base: 'spellbook' },
  { node: 'props', title: 'Props', rows: 1200, kindHint: 'library' },
  { node: 'vfx', title: 'Effects', rows: 500, kindHint: 'library', base: 'vfx' },
  { node: 'audio', title: 'Audio', rows: 1200, kindHint: 'library' },
  { node: 'achievements', title: 'Achievements', rows: 120, kindHint: 'table', base: 'achievements' },
  { node: 'quests', title: 'Quests', rows: 156, kindHint: 'story', base: 'quests' },
  { node: 'codex', title: 'Codex', rows: 200, kindHint: 'library', base: 'codex' },
];

const GENERIC_STEPS = ['Concept Brief', 'Concept 2D Art', 'Mesh', 'Material', 'UE Import', 'Test Gate'];
const GENERIC_OWNER: readonly { key: string; label: string; derivedFrom: string[] }[] = [
  { key: 'concept', label: 'Concept', derivedFrom: ['Concept Brief'] },
  { key: 'art', label: 'Art / icon', derivedFrom: ['Concept 2D Art'] },
  { key: 'mesh', label: 'Mesh or sprite', derivedFrom: ['Mesh', 'Material'] },
  { key: 'inEngine', label: 'In engine', derivedFrom: ['UE Import', 'Test Gate'] },
];
const ADJ = ['Ashen', 'Gloomforged', 'Runed', 'Cinder', 'Hollow', 'Grim', 'Saltworn', 'Thorned', 'Duskwoven', 'Ember', 'Barrow', 'Storm-etched'];
const NOUN = ['Oath', 'Vigil', 'Penance', 'Eclipse', 'Requiem', 'Litany', 'Reckoning', 'Lament', 'Covenant', 'Tithe', 'Harrow', 'Warden'];
const RARITY = ['Common', 'Uncommon', 'Rare', 'Epic', 'Legendary'];

/** mulberry32, as the prototype's generator. */
function prng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** L1 cells have no `proposed` (a plan word, not a production state): it reads as started. */
const asL1 = (s: CoverageState): L1Coverage => (s === 'proposed' ? 'partial' : s);

function progressPoint(r: () => number): number {
  const band = r();
  if (band < 0.22) return r() * 0.2;
  if (band < 0.66) return 0.2 + r() * 0.4;
  if (band < 0.9) return 0.6 + r() * 0.35;
  return 1;
}

function stepStates(n: number, point: number, r: () => number): CoverageState[] {
  return Array.from({ length: n }, (_, i) => {
    const at = (i + 0.5) / n;
    if (point >= 1 || at < point - 0.5 / n) return r() < 0.95 ? 'done' : 'partial';
    if (at <= point + 0.5 / n) return 'partial';
    return 'missing';
  });
}

function pipelineOf(entry: PlanEntry, base: readonly FloorL1[]) {
  const real = entry.base ? base.find((c) => c.node === entry.base) : undefined;
  const steps = real ? real.facets.filter((f) => f.group === 'step').map((f) => f.label) : [];
  if (!real || steps.length === 0) return { steps: GENERIC_STEPS, owner: GENERIC_OWNER, proposedNode: !real };
  const owner = real.facets.filter((f) => f.group === 'owner').map((f) => ({ key: f.key, label: f.label, derivedFrom: f.derivedFrom ?? [] }));
  return { steps, owner, proposedNode: false };
}

export interface ScaleOptions {
  /** Row multiplier: 1 = the prototype's 6,476 rows, 10 = the 10x performance gate. */
  scale?: number;
  seed?: number;
}

/** The synthetic collections, generated. `base` = the real Pillars collections the pipelines come from. */
export function makeScaleCollections(base: readonly FloorL1[], opts: ScaleOptions = {}): FloorL1[] {
  const scale = opts.scale ?? 1;
  const r = prng(opts.seed ?? SCALE_SEED);
  return SCALE_PLAN.map((entry) => {
    const { steps, owner, proposedNode } = pipelineOf(entry, base);
    const stepKey = (s: string) => `step:${s}`;
    const facets: Facet[] = [
      ...owner.map((o) => ({ key: o.key, label: o.label, source: `derived: synthetic roll-up of ${o.derivedFrom.join(', ') || 'no step'}`, group: 'owner' as const, measured: o.derivedFrom.length > 0, derivedFrom: o.derivedFrom })),
      ...steps.map((s) => ({ key: stepKey(s), label: s, source: 'derived: synthetic production model', group: 'step' as const, measured: true })),
    ];
    const count = Math.round(entry.rows * scale);
    const rows: Row[] = Array.from({ length: count }, (_, i) => {
      const states = stepStates(steps.length, progressPoint(r), r);
      const byStep = new Map(steps.map((s, k) => [s, states[k]]));
      const coverage: Record<string, L1Coverage> = {};
      for (const o of owner) coverage[o.key] = o.derivedFrom.length ? asL1(rollupCoverage(o.derivedFrom.map((s) => byStep.get(s) ?? 'unknown'))) : 'unknown';
      steps.forEach((s, k) => { coverage[stepKey(s)] = asL1(states[k]); });
      const name = `${ADJ[Math.floor(r() * ADJ.length)]} ${NOUN[Math.floor(r() * NOUN.length)]}`;
      return {
        id: `syn-${entry.node}-${String(i + 1).padStart(5, '0')}`,
        name,
        subtitle: entry.node === 'items' ? RARITY[Math.floor(r() * RARITY.length)] : `synthetic ${entry.title.toLowerCase()}`,
        coverage,
        syn: true,
      };
    });
    return {
      gameId: SCALE_GAME_ID, node: entry.node, title: `${entry.title} (synthetic)`, source: `synthetic: seed ${opts.seed ?? SCALE_SEED}, scale ${scale}`,
      real: false, synthetic: true, ...(proposedNode ? { proposedNode: true } : {}), kindHint: entry.kindHint, rows, total: count, facets,
    };
  });
}
