/**
 * Server-only: the `graph` pages, a record whose content is a graph or sequence (state graph, screen flow, dialogue
 * tree, story arc, tutorial, input scheme). One page per entity of those catalogs in a game that has them; each form
 * has its reader in `graph/`, this file adds what every page carries: what the record is for, its production steps with
 * the judges' reasons, and its siblings.
 */
import type { GraphItem } from '@/lib/floor/model/l2/graph';
import type { StoredCatalogEntity } from '@/lib/catalog/types';
import type { FloorGame } from '../game';
import { catalogEntities, gameCatalogs, obj, str } from './catalog';
import { asItem, type L2Entry } from './entry';
import type { L2Family } from './family';
import { stepReader, type Built, type StepData } from './graph/built';
import { buildControls } from './graph/controls';
import { buildDialogue } from './graph/dialogue';
import { buildLesson } from './graph/lesson';
import { buildScreens } from './graph/screens';
import { buildStates } from './graph/states';
import { buildStory } from './graph/story';
import { recordSteps, writtenCounts } from './graph/steps';
import { capital, wordsOf } from './graph/words';

interface Catalog {
  family: string;
  purpose: string;
  build: (game: FloorGame, entity: StoredCatalogEntity, step: StepData) => Built;
}

export const GRAPH_CATALOGS: Readonly<Record<string, Catalog>> = {
  'state-graph': { family: 'State graph', purpose: 'Decides when a character plays this clip: the states it can be in and what moves it from one to the next.', build: (_g, e, s) => buildStates(e, s) },
  'screen-flow': { family: 'Screen flow', purpose: 'How the player gets to this screen, what it is built from and how they leave it.', build: (_g, e, s) => buildScreens(e, s) },
  'dialog-trees': { family: 'Dialogue', purpose: 'A conversation the player steers: who speaks, what can be answered and what each answer changes.', build: (_g, e, s) => buildDialogue(e, s) },
  'story-arcs': { family: 'Story arc', purpose: 'The order of events across quests: decisions, what they change and the endings they open.', build: (g, e) => buildStory(g, e) },
  'tutorial-beats': { family: 'Tutorial', purpose: 'One lesson: what starts it, what it asks for and how it ends.', build: (_g, e, s) => buildLesson(e, s) },
  'input-schemes': { family: 'Controls', purpose: 'Which button does what, in play and in every menu.', build: (_g, e, s) => buildControls(e, s) },
};

const descOf = (e: StoredCatalogEntity): string | undefined => str(obj(e.data)?.description);

/** An engine name as the page title: `AM_Heavy_Overhead` -> "Heavy overhead". Other names are kept. */
export function graphTitle(e: { name: string; catalogId: string }): string {
  if (/^AM_/.test(e.name)) {
    const side: Readonly<Record<string, string>> = { l: 'left', r: 'right', fwd: 'forward' };
    return capital(wordsOf(e.name).replace(/ (l|r|fwd)$/, (_, s: string) => ` ${side[s]}`).replace(/^i frame/, 'i-frame'));
  }
  return e.catalogId === 'screen-flow' && /[a-z][A-Z]/.test(e.name) ? capital(wordsOf(e.name)) : e.name;
}

function buildPage(game: FloorGame, node: string, e: StoredCatalogEntity): L2Entry {
  const cat = GRAPH_CATALOGS[node];
  const step = stepReader(node, e);
  const built = cat.build(game, e, step);
  const steps = recordSteps(node, e.id);
  const written = writtenCounts(node);
  const description = descOf(e);
  const near = catalogEntities(node).filter((x) => x.id !== e.id && (node !== 'state-graph' || x.categoryPath[1] === e.categoryPath[1]));
  const done = steps.filter((s) => s.state === 'done').length;
  const have = steps.filter((s) => s.state !== 'missing').length;
  const item = {
    kind: 'graph',
    l1: { node, id: e.id, name: e.name },
    title: graphTitle(e),
    ...(description ? { subtitle: description } : {}),
    state: !have ? 'missing' : done === steps.length ? 'done' : 'partial',
    family: cat.family,
    purpose: cat.purpose,
    ...built,
    steps,
    siblings: near.map((x) => { const desc = descOf(x) ?? x.categoryPath[x.categoryPath.length - 1]; return { key: x.id, name: graphTitle(x), ...(desc ? { desc } : {}), written: written.get(x.id) ?? 0 }; }),
    sources: [
      `Design catalog \u201C${node}\u201D, row ${e.id} (${e.name})`,
      ...steps.filter((s) => s.state !== 'missing').map((s) => `pipeline_artifacts ${node}/${e.id} "${s.label}"`),
    ],
  } satisfies GraphItem;
  return { kind: 'graph', key: e.id, from: { node, id: e.id }, item: asItem(`graph:${e.id}`, item) };
}

export const graphFamily: L2Family = {
  kinds: ['graph'],
  index: ({ game }) => {
    const inGame = gameCatalogs(game);
    return Object.keys(GRAPH_CATALOGS).filter((c) => inGame.has(c)).flatMap((node) => catalogEntities(node).map((e) => ({ kind: 'graph' as const, key: e.id, from: { node, id: e.id } })));
  },
  page: ({ game }, kind, key) => {
    if (kind !== 'graph') return null;
    const inGame = gameCatalogs(game);
    for (const node of Object.keys(GRAPH_CATALOGS)) {
      if (!inGame.has(node)) continue;
      const e = catalogEntities(node).find((x) => x.id === key);
      if (e) return buildPage(game, node, e);
    }
    return null;
  },
};
