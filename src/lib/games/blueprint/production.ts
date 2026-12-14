import { z } from 'zod';

export const outcomes = ['pass', 'pending', 'deferred', 'fail'] as const;
export const readings = ['reached', 'blocked', 'waiting', 'unmeasured'] as const;
export const dimensions = {
  pipelines: 'Pipelines', steps: 'Named steps', entities: 'Seed entities', gates: 'Artifact checks',
  readiness: 'Step readiness', lifecycle: 'Lifecycle', craft: 'Craft grades', judges: 'Judge verdicts',
  features: 'Engine features',
};
export type Dimension = keyof typeof dimensions;
export const lenses = Object.keys(dimensions) as Dimension[];
export const coverageKeys = ['pipelines', 'steps', 'entities'] as const;
export const evidenceId = z.string().min(1).brand<'EvidenceId'>();
const record = z.object({
  id: evidenceId, name: z.string(), catalog: z.string(), entity: z.string().optional(), step: z.string().optional(),
  state: z.string(), level: z.string().optional(), detail: z.string(), facts: z.record(z.string(), z.string()),
});
const project = z.object({
  id: z.enum(['pof', 'gtai', 'unknown']), title: z.string(), engine: z.string(),
  target: z.object({ count: z.number(), expected: z.number() }).nullable(),
  pipelines: record.array(), steps: record.array(), entities: record.array(),
  gates: record.extend({ state: z.enum(outcomes) }).array(),
  craft: record.array(), judges: record.array(), features: record.array(),
});
export const productionSchema = z.object({ pof: project, gtai: project, unknown: project });
export type Production = z.infer<typeof productionSchema>;
export type Project = z.infer<typeof project>;
export type Evidence = z.infer<typeof record>;
export interface Selection {
  game: keyof Production;
  lens: Dimension;
  filter?: string;
  catalog?: string;
  entity?: string;
  step?: string;
  id?: string;
}

export function records(project: Project, lens: Dimension): Evidence[] {
  return project[lens === 'lifecycle' ? 'entities' : lens === 'readiness' ? 'steps' : lens];
}

export function stateOf(row: Evidence, lens: Dimension) {
  if (lens === 'steps' || lens === 'entities') return row.facts.Checks === '0' ? 'unproduced' : 'produced';
  return row.state;
}

export function filtersOf(row: Evidence, lens: Dimension) {
  const values = [stateOf(row, lens)];
  if (row.level && lens !== 'steps') values.push(row.level);
  if (row.facts.Ladder === 'Outside current ladder') values.push('outside');
  return values;
}

export function measure(project: Project, lens: typeof coverageKeys[number]) {
  const inventory = records(project, lens);
  const items = lens === 'pipelines' ? inventory.filter(row => row.state !== 'planned' && row.state !== 'unregistered') : inventory;
  return { total: items.length, produced: items.filter(row => stateOf(row, lens) === 'produced').length };
}

export function matches(text: string, query: string) {
  const haystack = text.toLowerCase();
  return query.toLowerCase().trim().split(/\s+/).every(word => haystack.includes(word));
}
