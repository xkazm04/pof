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
import { armsPages } from './arms';
import { characterPages } from './character';
import { l2Ctx, type L2Ctx, type L2Entry } from './entry';
import { graphicsPages } from './graphics';
import { mediaFactsFor } from './media';
import { questmapPages } from './questmap';
import { zonePages } from './zone';

type Family = (ctx: L2Ctx) => L2Entry[];

/** The builder that answers each kind (economy and achievement live with the story group). */
const FAMILY: Readonly<Partial<Record<L2Kind, Family>>> = {
  questmap: questmapPages,
  character: characterPages,
  zone: zonePages,
  weapon: armsPages,
  ability: armsPages,
  spell: armsPages,
  graphics: graphicsPages,
};

const STORY_KINDS: ReadonlySet<L2Kind> = new Set(['economy', 'achievement']);

export function isL2Kind(kind: string): kind is L2Kind {
  return (L2_KINDS as readonly string[]).includes(kind);
}

/** Every page of the game's families, each family built once. */
export function allL2Entries(game: FloorGame): L2Entry[] {
  const ctx = l2Ctx(game);
  const families = [...new Set(Object.values(FAMILY))];
  return families.flatMap((f) => f(ctx));
}

export function buildL2Index(game: FloorGame): FloorL2Index {
  const index: FloorL2Index = {};
  const add = (node: string, id: string, kind: L2Kind, key: string) => {
    const n = (index[node] ??= {});
    const list = (n[id] ??= []);
    if (!list.some((x) => x.kind === kind && x.key === key)) list.push({ kind, key });
  };
  for (const e of allL2Entries(game)) if (e.from) add(e.from.node, e.from.id, e.kind, e.key);
  const story = storyL2Pages(game);
  for (const [node, rows] of Object.entries(story.index)) for (const [id, list] of Object.entries(rows)) for (const x of list) add(node, id, x.kind, x.key);
  return index;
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
    const page = storyL2Pages(game).pages.find((p) => p.item.kind === kind && p.key === key);
    return page ? withFacts(game, page) : null;
  }
  const family = FAMILY[kind];
  if (!family) return null;
  const hit = family(l2Ctx(game)).find((e) => e.kind === kind && e.key === key);
  return hit ? withFacts(game, { gameId: game.id, key: hit.key, item: hit.item }) : null;
}

/** Pages per kind, for reports and tests. */
export function l2Counts(game: FloorGame): Partial<Record<L2Kind, number>> {
  const out: Partial<Record<L2Kind, number>> = {};
  for (const e of allL2Entries(game)) out[e.kind] = (out[e.kind] ?? 0) + 1;
  for (const p of storyL2Pages(game).pages) out[p.item.kind] = (out[p.item.kind] ?? 0) + 1;
  return out;
}
