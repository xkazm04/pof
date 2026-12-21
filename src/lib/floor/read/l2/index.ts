/**
 * The L2 read models (`FloorL2Index`, `FloorL2`), port of the prototype's `derivations/l2/stage-l2.mjs`: one builder
 * per kind family, over live sources only (the status snapshot, the agent's lore and survey documents, registered
 * media, the voice store, the combat lab, the production catalogs). Economy entries and achievements come from the
 * story group's derivation (`../l1/storyPages.ts`) so a row and its page cannot disagree.
 *
 * `index[node][rowId]` lists every page an L1 row opens (a row can open several kinds). A page lookup builds only the
 * family of the asked kind. A page carries `mediaFacts` (keyed by media path) for its files that ingest measured.
 */
import type { FloorL2, FloorL2Index, L2Kind } from '@/lib/floor/types';
import { L2_KINDS } from '@/lib/floor/types';
import type { FloorGame } from '../game';
import { storyL2Pages } from '../l1/storyPages';
import { createKeep } from '../keep';
import { dependOnGameFiles } from '../sources';
import { armsPages } from './arms';
import { withRecords } from './related';
import { characterPages } from './character';
import { l2Ctx } from './entry';
import { eager, type L2Family, type L2IndexEntry } from './family';
import { graphicsPages } from './graphics';
import { mediaFactsFor } from './media';
import { questmapPages } from './questmap';
import { armsNames, characterNames, questmapNames, zoneNames } from './names';
import { zonePages } from './zone';
import { assetFamily } from './asset';
import { audioFamily } from './audio';
import { enemyFamily } from './enemy';
import { encounterFamily } from './encounter';
import { graphFamily } from './graph';
import { itemFamily } from './item';
import { tableFamily } from './table';
import { pipelineFamily } from './pipeline';
import { questFamily } from './quest';
import { beatFamily } from './beat';
import { dimensionFamily } from './dimension';

/** Every family but the story group's economy and achievement pages, which live with their rows (`../l1/storyPages`). */
const FAMILIES: readonly L2Family[] = [
  eager(['questmap'], questmapPages, questmapNames), eager(['character'], characterPages, characterNames, withRecords), eager(['zone'], zonePages, zoneNames),
  eager(['weapon', 'ability', 'spell'], armsPages, armsNames, withRecords), eager(['graphics'], graphicsPages),
  assetFamily, audioFamily, enemyFamily, encounterFamily, graphFamily, itemFamily, tableFamily, pipelineFamily, questFamily, beatFamily, dimensionFamily,
];

const STORY_KINDS: ReadonlySet<L2Kind> = new Set(['economy', 'achievement']);

/** The story pages come from two whole rooms (`../l1/storyPages`); one build serves the index, the directory and a page. */
const keepStory = createKeep<ReturnType<typeof storyL2Pages>>();
const storyOf = (game: FloorGame) => keepStory(game, () => storyL2Pages(game));

export function isL2Kind(kind: string): kind is L2Kind {
  return (L2_KINDS as readonly string[]).includes(kind);
}

/** Every page of the game's families, by name (no page is built that a family can name without building). */
export function allL2Entries(game: FloorGame, families: readonly L2Family[] = FAMILIES): L2IndexEntry[] {
  const ctx = l2Ctx(game);
  return families.flatMap((f) => f.index(ctx));
}

/** The families an L1 row can open: the game-level graphics page opens from no row, so the index never asks for it. */
const ROW_FAMILIES = FAMILIES.filter((f) => !f.kinds.includes('graphics'));

export const buildL2Index = (game: FloorGame): FloorL2Index => l2IndexWithNames(game).index;

/** The index, and the names the families gave their pages (`names.get(node)?.get(rowId)`), for the directory. */
export function l2IndexWithNames(game: FloorGame): { index: FloorL2Index; names: Map<string, Map<string, string>> } {
  dependOnGameFiles(game);
  const index: FloorL2Index = {};
  const names = new Map<string, Map<string, string>>();
  const call = (node: string, id: string, name: string | undefined) => {
    if (!name) return;
    const n = names.get(node) ?? new Map<string, string>();
    names.set(node, n);
    if (!n.has(id)) n.set(id, name);
  };
  const add = (node: string, id: string, kind: L2Kind, key: string) => {
    const n = (index[node] ??= {});
    const list = (n[id] ??= []);
    if (!list.some((x) => x.kind === kind && x.key === key)) list.push({ kind, key });
  };
  for (const e of allL2Entries(game, ROW_FAMILIES)) if (e.from) { add(e.from.node, e.from.id, e.kind, e.key); call(e.from.node, e.from.id, e.name); }
  const story = storyOf(game);
  for (const p of story.pages) if (p.item.kind === 'economy' || p.item.kind === 'achievement') call(p.item.l1.node, p.item.l1.id, p.item.title);
  for (const [node, rows] of Object.entries(story.index)) for (const [id, list] of Object.entries(rows)) for (const x of list) add(node, id, x.kind, x.key);
  return { index, names };
}

/** A page with the ingest facts of its GIFs and audio (`mediaFacts`, keyed by media path) when any has them. */
function withFacts(game: FloorGame, page: FloorL2): FloorL2 {
  const facts = mediaFactsFor(game, page.item);
  return facts ? { ...page, mediaFacts: facts } : page;
}

/** One page, or null when the game has no page of that kind and key. */
export function buildL2Page(game: FloorGame, kind: string, key: string): FloorL2 | null {
  if (!isL2Kind(kind)) return null;
  if (STORY_KINDS.has(kind)) {
    const page = storyOf(game).pages.find((p) => p.item.kind === kind && p.key === key);
    return page ? withFacts(game, page) : null;
  }
  const hit = FAMILIES.find((f) => f.kinds.includes(kind))?.page(l2Ctx(game), kind, key);
  return hit ? withFacts(game, { gameId: game.id, key: hit.key, item: hit.item }) : null;
}

/** Pages per kind, for reports and tests. */
export function l2Counts(game: FloorGame): Partial<Record<L2Kind, number>> {
  const out: Partial<Record<L2Kind, number>> = {};
  for (const e of allL2Entries(game)) out[e.kind] = (out[e.kind] ?? 0) + 1;
  for (const p of storyOf(game).pages) out[p.item.kind] = (out[p.item.kind] ?? 0) + 1;
  return out;
}
