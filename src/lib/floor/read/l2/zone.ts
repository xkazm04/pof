/**
 * Zone and boss-arena pages (port of the prototype's `zone` entries): meta, size, counts, a map abstraction, media and
 * the survey captures. Every count carries its source, or no value and the reason (a missing value is not zero).
 *
 *  - snapshot games: every item of an inventory group of kind `environments` (districts, arenas) is a zone row
 *    (`<group>-<n>`). Size is measured from its survey captures (`setSurvey`, the union of their `boundsM`); characters
 *    and events placed there come from the lore document's place (`setLore`) when it names the row; media are the
 *    registered files for the row and the snapshot picture. A row whose own words name a zone (or a place) of the
 *    game's district table sits on the city grid (`./cityGrid`): `map` is `grid` with the whole grid inline, the zones
 *    it sits in highlighted, and its size is the whole zone's (the part has no separate size; the survey captures keep
 *    their own measures). A row that names the district itself gets the whole grid. Any other row: `map` is `none` and
 *    says so; the captures are the map pieces.
 *  - catalog games (catalog `zone-map`): the seed's type, level range and connections (the world graph), the layout
 *    step's sectors and clearing size, the density step's enemy count. A zone drawn as sectors carries the world graph
 *    too (`map.world`, `worldRef`), so the page can say where it sits; only when every seed has its coordinates.
 */
import type { InventoryGroup, Lore, SurveyItem } from '@pof-std/contracts';
import { compact, rowId, trunc } from '../derive';
import { asItem, type L2Ctx, type L2Entry } from './entry';
import { arr, catalogEntities, gameCatalogs, obj, stepArtifact, str } from './catalog';
import { mediaItems, mediaOf, snapshotImage, some } from './media';
import { readLore, readSurvey } from './sources';
import { cityOf, zoneStats, zonesOfRow, type City } from './cityGrid';

type Count = { value?: number; unit?: string; note?: string; source?: string };
const none = (note: string): Count => ({ note });

function surveySize(items: readonly SurveyItem[]): { value: [number, number]; unit: string; note: string; source: string } | undefined {
  if (!items.length) return undefined;
  const x0 = Math.min(...items.map((i) => i.boundsM[0])); const y0 = Math.min(...items.map((i) => i.boundsM[1]));
  const x1 = Math.max(...items.map((i) => i.boundsM[2])); const y1 = Math.max(...items.map((i) => i.boundsM[3]));
  const r = (n: number) => Math.round(n * 10) / 10;
  return {
    value: [r(x1 - x0), r(y1 - y0)], unit: 'm',
    note: `width x depth of the ${items.length === 1 ? 'survey capture' : `${items.length} survey captures together`} (world metres)`,
    source: 'gs_survey (pof.survey/1) items[].boundsM',
  };
}

/** Where a snapshot row sits on the city grid: its map, size, zone measures and places; undefined off the grid. */
function cityPart(city: City, text: string): { map: Record<string, unknown>; size: { value?: number | number[]; unit?: string; note: string; source?: string }; zoneStats: Record<string, unknown>; zone?: string; places: Record<string, unknown>[] } | undefined {
  const at = zonesOfRow(city, text);
  if (!at) return undefined;
  const g = city.grid;
  const src = g.source;
  if ('whole' in at) {
    return {
      map: { kind: 'grid', ref: g.id, highlight: [], grid: { ...g }, note: `the whole ${g.id} city grid`, source: src },
      size: g.sizeM ? { value: g.sizeM, unit: 'm', note: `${g.cols} x ${g.rows} chunks of ${g.cellM} m`, source: src } : { note: `${g.cols} x ${g.rows} chunks; no source in the game defines the chunk size in metres` },
      zoneStats: Object.fromEntries(g.legend.map((z) => [z, zoneStats(city, z)])),
      places: city.places.map((p) => ({ id: p.id, zone: p.zone })),
    };
  }
  const [z, ...more] = at.zones;
  const chunks = at.zones.map((x) => g.chunksPerZone[x] ?? 0);
  const km2 = g.cellM ? +((chunks.reduce((a, b) => a + b, 0) * g.cellM * g.cellM) / 1e6).toFixed(2) : undefined;
  const parts = at.zones.map((x, k) => `${k ? '+ ' : ''}${x}: ${chunks[k]} chunks`).join(' ');
  return {
    map: { kind: 'grid', ref: g.id, highlight: at.zones, grid: { ...g }, note: `the ${g.id} city grid; this part sits in the highlighted zone${more.length ? 's' : ''} (its exact block is not in the grid)`, source: src },
    size: km2 !== undefined
      ? { value: km2, unit: 'km2', note: `the whole ${at.zones.join(' + ')} zone${more.length ? 's' : ''} (${parts}, ${g.cellM} x ${g.cellM} m each); this part has no separate size`, source: src }
      : { note: `the ${at.zones.join(' + ')} zone covers ${parts}; no source in the game defines the chunk size in metres` },
    zoneStats: more.length ? Object.fromEntries(at.zones.map((x) => [x, zoneStats(city, x)])) : zoneStats(city, z),
    zone: z,
    places: city.places.filter((p) => at.zones.includes(p.zone)).map((p) => compact({ id: p.id, rule: p.rule, doc: trunc(p.doc, 160) })),
  };
}

function snapshotZone(ctx: L2Ctx, g: InventoryGroup, i: number, lore: Lore | undefined, survey: SurveyItem[], city: City | undefined): L2Entry {
  const it = g.items[i];
  const id = rowId.inventory(g.id, i);
  const captures = survey.filter((s) => s.l1 === id);
  const place = lore?.places.find((p) => p.l1 && p.l1.node === g.id && p.l1.id === id);
  const media = [
    ...mediaItems(ctx.game, [...mediaOf(ctx.media, g.id, id), ...mediaOf(ctx.media, g.id, id, 'ingame'), ...mediaOf(ctx.media, g.id, id, 'concept')]),
    snapshotImage(ctx.game, it.image, 'In-game picture (the snapshot item\'s image)', `status snapshot production.inventory[${g.id}].items[${i}].image`),
  ].filter((m) => m !== undefined);
  const counts: Record<string, Count> = {
    quests: none('no source places quests per zone row'),
    npcs: none('no source counts characters per zone row'),
    interactables: none('no source counts interactables per zone row'),
    enemies: none('no source counts enemies per zone row'),
  };
  if (place) {
    counts.events = { value: place.mentions.events.length, unit: 'story events', source: 'gs_lore places[].mentions.events' };
    counts.characters = { value: place.mentions.characters.length, unit: 'characters', note: trunc(place.mentions.characters.join(', '), 4000), source: 'gs_lore places[].mentions.characters' };
  }
  if (captures.length) counts.captures = { value: captures.length, unit: 'survey captures', source: 'gs_survey items[].l1' };
  const onGrid = city ? cityPart(city, `${it.name} ${it.note ?? ''}`) : undefined;
  const item = asItem('zone', compact({
    kind: 'zone', l1: { node: g.id, id, name: it.name },
    meta: compact({
      type: g.label, act: it.act, lore: it.note, loreSource: it.note ? `status snapshot production.inventory[${g.id}].items[${i}].note` : undefined, place: place?.id,
      zone: onGrid?.zone, places: onGrid?.places.length ? onGrid.places : undefined,
    }),
    size: onGrid?.size ?? surveySize(captures) ?? { note: 'no source measures its size (no survey capture is written for this row)' },
    counts,
    zoneStats: onGrid?.zoneStats,
    map: onGrid?.map ?? { kind: 'none', note: captures.length ? 'No source lays the area out on a grid; the survey captures are its measured map pieces.' : 'No layout, block or capture of this area is written yet.' },
    media: some(media),
    state: it.state,
    absent: it.state === 'todo' && !media.length && !captures.length ? 'planned: nothing is built or captured yet' : undefined,
    survey: some(captures),
  }));
  return { kind: 'zone', key: id, from: { node: g.id, id }, item };
}

function catalogZones(): L2Entry[] {
  const seeds = catalogEntities('zone-map');
  const dataOf = (e: { data?: unknown }) => obj(e.data) ?? {};
  const byShort = new Map(seeds.map((e) => [str(dataOf(e).id) ?? e.id, e.id]));
  const nodes = seeds.map((e) => {
    const d = dataOf(e);
    return compact({ id: e.id, name: str(d.displayName) ?? e.name, x: typeof d.cx === 'number' ? d.cx : undefined, y: typeof d.cy === 'number' ? d.cy : undefined, type: str(d.type), status: str(d.status) });
  });
  const edges: { from: string; to: string; type: string }[] = [];
  for (const e of seeds) {
    for (const c of arr(dataOf(e).connections)) {
      const to = byShort.get(String(c));
      if (to && !edges.some((x) => (x.from === to && x.to === e.id) || (x.from === e.id && x.to === to))) edges.push({ from: e.id, to, type: 'adjacent' });
    }
  }
  // The world graph a sectors page carries for "where it sits": only when every seed states its coordinates.
  const world = nodes.length > 1 && nodes.every((n) => n.x !== undefined && n.y !== undefined)
    ? { kind: 'graph', nodes, edges, note: 'Each zone sits at its seed (cx, cy); edges are the seeds\' connections (undirected, as listed).', source: 'catalog zone-map seeds: cx, cy, connections' }
    : undefined;
  return seeds.map((e) => {
    const d = dataOf(e);
    const src = (step: string) => `pipeline_artifacts zone-map/${e.id} "${step}"`;
    const layout = obj(obj(stepArtifact('zone-map', e.id, 'Macro Layout & POIs')?.data)?.layout);
    const density = obj(obj(stepArtifact('zone-map', e.id, 'Area Level & Density')?.data)?.density);
    const brief = str(obj(stepArtifact('zone-map', e.id, 'Concept Brief')?.data)?.brief);
    const diameter = typeof layout?.clearingDiameterM === 'number' ? layout.clearingDiameterM : undefined;
    const sectors = arr(layout?.sectors).map((x) => obj(x)).filter((x): x is Record<string, unknown> => !!x)
      .map((x) => compact({ id: str(x.name) ?? 'sector', label: str(x.label), terrain: trunc(x.terrain, 160), role: trunc(x.role, 160) }));
    const enemies = typeof density?.totalEnemies === 'number' ? density.totalEnemies : undefined;
    const item = asItem('zone', compact({
      kind: 'zone', l1: { node: 'zone-map', id: e.id, name: e.name },
      meta: compact({ type: str(d.type), group: str(d.group), levelRange: str(d.levelRange), designStatus: str(d.status), lore: trunc(brief, 600), loreSource: brief ? src('Concept Brief') : undefined, source: 'catalog zone-map seed' }),
      size: diameter !== undefined ? { value: diameter, unit: 'm (clearing diameter)', source: src('Macro Layout & POIs') } : { note: 'no layout step produced: no size in any source' },
      counts: {
        quests: none('no source maps quests to zones'),
        npcs: none('no per-zone NPC list in any source'),
        interactables: none('no per-zone interactable count in any source'),
        enemies: enemies !== undefined ? { value: enemies, source: src('Area Level & Density') } : none('no Area Level & Density step produced'),
      },
      map: sectors.length
        ? compact({ kind: 'sectors', diameterM: diameter, sectors, source: src('Macro Layout & POIs'), worldRef: world ? 'world' : undefined, world })
        : { kind: 'graph', nodes, edges, highlight: [e.id], source: 'catalog zone-map seeds: cx, cy, connections', note: 'The world graph from the seeds; this zone is highlighted.' },
    }));
    return { kind: 'zone' as const, key: e.id, from: { node: 'zone-map', id: e.id }, item };
  });
}

export function zonePages(ctx: L2Ctx): L2Entry[] {
  const out: L2Entry[] = [];
  const groups = (ctx.game.snapshot?.production?.inventory ?? []).filter((g) => g.kind === 'environments');
  if (groups.length) {
    const lore = readLore(ctx.game);
    const survey = readSurvey(ctx.game);
    const city = cityOf(ctx.game);
    for (const g of groups) g.items.forEach((_, i) => out.push(snapshotZone(ctx, g, i, lore, survey, city)));
  }
  if (gameCatalogs(ctx.game).has('zone-map')) out.push(...catalogZones());
  return out;
}
