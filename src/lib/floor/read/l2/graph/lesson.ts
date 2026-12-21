/** A `tutorial-beats` row: what starts the lesson, which controls it takes away, its steps and every way it ends. */
import type { GraphCheck, GraphDoc, GraphEdge, GraphLesson, GraphNode } from '@/lib/floor/model/l2/graph';
import type { StoredCatalogEntity } from '@/lib/catalog/types';
import { arr, obj, str } from '../catalog';
import { linkTo, type Built, type StepData } from './built';
import { graphChecks } from './checks';
import { capital, wordsOf } from './words';

const WORDS: GraphDoc['words'] = { node: 'step', nodes: 'steps', edge: 'move', edges: 'moves' };

/** Identifiers inside a sentence as words ("attemptIndex < 2" -> "attempt index < 2"). */
const soften = (t: string): string => t
  // `attemptIndex` counts from 0: "< 2" is the first two tries, "== 2" the third.
  .replace(/^Timeout with attemptIndex < (\d+)$/, (_, n: string) => (n === '1' ? 'Time runs out on try 1' : `Time runs out, try ${n} or earlier`))
  .replace(/^Timeout with attemptIndex == (\d+)$/, (_, n: string) => `Time runs out on try ${Number(n) + 1}`)
  .replace(/\b[a-z]+[A-Z]\w*\b/g, (m) => wordsOf(m)).replace(/ == /g, ' = ');

/** The gates a lesson is skipped or repeated by, one by one: a saved setting, a level, a mark counted often enough. */
const whenOf = (t: string): string => t.split(' OR ').map((c) => c
  .replace(/^SaveProfileFlag:(\w+)$/, (_, f: string) => `the player\u2019s saved settings say \u201C${wordsOf(f)}\u201D`)
  .replace(/^player_level >= (\d+)$/, 'the player is level $1 or higher')
  .replace(/^GameplayTagStackCount:[\w.]*?(\w+\.\w+) >= (\d+)$/, (_, tag: string, n: string) => `\u201C${wordsOf(tag.replace('.', '_'))}\u201D was counted ${n} times`)).join(', or ');

const actions = (csv: string | undefined): string[] => (csv ?? '').split(',').map((x) => x.trim()).filter(Boolean).map((x) => capital(wordsOf(x)));

export function sequenceGraph(sequence: Record<string, unknown> | undefined): GraphDoc | undefined {
  const steps = arr(sequence?.steps).map(obj);
  if (!steps.length) return undefined;
  const ids = steps.map((s) => str(s?.id)).filter((x): x is string => !!x);
  const reach = new Map(arr(sequence?.reachability).map((x) => { const r = obj(x); return [str(r?.node), str(r?.exits) ?? ''] as const; }));
  const edges: GraphEdge[] = [];
  const nodes: GraphNode[] = steps.flatMap((s, i): GraphNode[] => {
    const id = str(s?.id);
    if (!id) return [];
    const text = str(s?.description) ?? '';
    const exits = reach.get(id) ?? '';
    const end = /^terminal\b/.test(exits) || (!exits && /\bTerminal\.?$/.test(text));
    if (!end) {
      for (const to of ids.filter((x) => new RegExp(`\\b${x}\\b`).test(exits))) {
        const said = text.split(/\.\s+/).find((t) => new RegExp(`\u2192\\s*${to}\\b`).test(t))?.split('\u2192')[0].trim();
        const wait = new RegExp(`\\b${to} after (\\w+)`).exec(exits)?.[1];
        const held = wait ? sequence?.[wait] : undefined;
        const secs = typeof held === 'number' ? held : obj(held)?.firstEntry;
        const label = said === 'Tag arrives' && str(sequence?.advanceOn) ? capital(wordsOf(str(sequence?.advanceOn) as string)) : said ? soften(said) : typeof secs === 'number' ? `After ${secs} s` : undefined;
        edges.push({ id: `${id}>${to}`, from: id, to, ...(label ? { label } : {}), kind: 'go' });
      }
    }
    return [{ id, title: capital(wordsOf(id.replace(/_terminal$/, '')).replace(/^wait /, 'wait for ')), role: end ? 'end' : i === 0 ? 'entry' : 'step', ...(text ? { facts: [{ label: 'What happens', items: [text] }] } : {}) }];
  });
  return { entry: nodes[0]?.id, nodes, edges, relation: 'own', words: WORDS, about: 'The lesson step by step, from the prompt to every way it can end.' };
}

function lessonOf(step: StepData): GraphLesson | undefined {
  const trigger = obj(step('Trigger')?.trigger);
  const box = obj(step('Lock / Sandbox')?.sandbox);
  const ends = obj(step('Success / Skip / Fail')?.outcomes);
  const keys = arr(step('Localization')?.keys);
  const note = str(trigger?.note)?.split(/ AND |\. /)[0];
  const lesson: GraphLesson = {
    ...(note ? { trigger: capital(note.replace(/^Fires when /, '')) } : str(trigger?.event) ? { trigger: capital(wordsOf(str(trigger?.event) as string)) } : {}),
  };
  const when = (str(trigger?.condition) ?? '').split(' AND ').filter(Boolean).map((c) => {
    const m = /^GameplayTag_Missing:(.+)$/.exec(c.trim());
    return m ? `Not yet \u201C${m[1].split('.').slice(1).join(' ').toLowerCase()}\u201D` : soften(c.trim());
  });
  if (when.length) lesson.triggerWhen = when;
  if (str(box?.lockedInputs)) lesson.locked = actions(str(box?.lockedInputs));
  if (str(box?.activeInputs)) lesson.allowed = actions(str(box?.activeInputs));
  if (str(box?.unlockCondition)) lesson.unlock = (str(box?.unlockCondition) as string).split(' OR ').map((x) => wordsOf(x.replace(/^On/, ''))).join(', or ');
  const outcomes = (['success', 'skip', 'fail'] as const).flatMap((k) => {
    const o = obj(ends?.[k]);
    return o ? [{ key: k, name: OUTCOME[k], ...(str(o.condition) ? { when: whenOf(str(o.condition) as string) } : {}), ...(str(o.effect) ? { effect: capital(str(o.effect) as string) } : {}) }] : [];
  });
  if (outcomes.length) lesson.outcomes = outcomes;
  const lines = keys.flatMap((k) => { const m = /^(\w+):\s*en "(.+?)"(?:\s*\u00b7|$)/.exec(str(k) ?? ''); return m ? [{ key: m[1], name: capital(m[1].replace(/^TUT_[A-Z]+_/, '').replace(/_/g, ' ').toLowerCase()), text: m[2].replace(/\{(\w+)\}/g, (_, w: string) => (w === 'glyph' ? '[the button]' : `[${w.replace(/_/g, ' ')}]`)) }] : []; });
  if (lines.length) lesson.lines = lines;
  return Object.keys(lesson).length ? lesson : undefined;
}

const OUTCOME = { success: 'Learned', skip: 'Skipped', fail: 'Not learned yet' } as const;
type OutcomeKey = keyof typeof OUTCOME;

/**
 * The endings the rules name against the steps drawn: a step that is one says which, and one that is no step is said
 * in words. The source keeps skipping out of the steps on purpose, so it is never drawn as one.
 */
export function endings(graph: GraphDoc, sequence: Record<string, unknown> | undefined, outcomes: GraphLesson['outcomes'] = []): { graph: GraphDoc; checks: GraphCheck[] } {
  const terminals = obj(sequence?.terminals);
  const at = new Map((Object.keys(OUTCOME) as OutcomeKey[]).flatMap((k) => (graph.nodes.some((n) => n.id === terminals?.[k]) ? [[str(terminals?.[k]) as string, k] as const] : [])));
  const nodes = graph.nodes.map((n) => { const k = at.get(n.id); return k ? { ...n, body: `Ends as \u201C${OUTCOME[k]}\u201D` } : n; });
  const drawn = new Set<string>(at.values());
  const checks = !terminals ? [] : outcomes.filter((o) => !drawn.has(o.key)).map((o): GraphCheck => ({
    key: `end-${o.key}`, tone: 'note', title: `\u201C${o.name}\u201D is not drawn`, nodes: [],
    text: new RegExp(`\\bbefore ${graph.entry} runs\\b`).test(str(terminals[o.key]) ?? '')
      ? 'It is decided before the first step: the lesson is passed over and none of these steps runs.'
      : 'The rules name it as an ending, but no step here is it.',
  }));
  return { graph: { ...graph, nodes }, checks };
}

export function buildLesson(_entity: StoredCatalogEntity, step: StepData): Built {
  const sequence = obj(step('Step Sequence')?.sequence);
  const steps = sequenceGraph(sequence);
  const lesson = lessonOf(step);
  const ended = steps ? endings(steps, sequence, lesson?.outcomes) : undefined;
  const graph = ended?.graph;
  const checks: Built['checks'] = graph && ended ? [...graphChecks(graph, { every: true }), ...ended.checks] : [{ key: 'none', tone: 'note', title: 'No steps written', text: 'Nothing says yet what the player is asked to do.', nodes: [] }];
  const tries = sequence?.maxRetries; const each = sequence?.timeoutPerStep;
  if (typeof tries === 'number' && typeof each === 'number') checks.push({ key: 'limit', tone: 'good', title: 'It always ends', text: `The player gets ${tries} tries of ${each} s; after the last one the lesson lets go on its own.`, nodes: [] });
  const links = [...arr(step('VFX / Audio Cue')?.links), ...arr(step('Pointer / Highlight 2D')?.links)].flatMap((l) => {
    const o = obj(l);
    const role: Readonly<Record<string, string>> = { 'instructor-wind-up': 'Gives the lesson', 'success-highlight': 'Shown on success', 'pointer-overlay': 'Carries the pointer' };
    return str(o?.catalogId) && str(o?.entityId) && role[str(o?.role) ?? ''] ? linkTo(str(o?.catalogId) as string, str(o?.entityId) as string, role[str(o?.role) as string]) : [];
  });
  return { form: 'tutorial', checks, ...(graph ? { graph } : {}), ...(lesson ? { lesson } : {}), ...(links.length ? { links } : {}) };
}
