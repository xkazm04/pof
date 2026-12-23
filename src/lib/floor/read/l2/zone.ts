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
 *    their own measures). A row that names the district itself gets the whole grid. A row on the grid also carries
 *    `city`: the survey capture of the whole city and every captured place on it, so its own capture is shown in
 *    place. Any other row: `map` is `none` and
 *    says so; the captures are the map pieces.
 *  - catalog games (catalog `zone-map`): the record's type, level range and connections (the world graph), the layout
 *    step's sectors and clearing size, the density step's enemy count. A zone drawn as sectors carries the world graph
 *    too (`map.world`, `worldRef`), so the page can say where it sits; only when every record has its coordinates.
 */
import type { InventoryGroup, Lore, SurveyItem } from '@pof-std/contracts';
import type { MediaItem } from '@/lib/floor/types';
import { compact, rowId, trunc } from '../derive';
import { asItem, type L2Ctx, type L2Entry } from './entry';
import { arr, catalogEntities, gameCatalogs, obj, stepArtifact, str } from './catalog';
import { mediaItems, mediaOf, snapshotImage, some } from './media';
import { storedLore, storedSurvey } from '../sources';
import { readable } from '../internalWords';
import { groundOf } from './ground';
import { displayName } from './noteWords';
import { noteWords } from './recordNote';
import { stepReader } from './stepGrade';
import { artState } from './artState';
import { cityOf, zoneStats, zonesOfRow, type City } from './cityGrid';

type Count = { value?: number; unit?: string; note?: string; source?: string };
const none = (note: string): Count => ({ note });

function surveySize(items: readonly SurveyItem[]): { value: [number, number]; unit: string; note: string; source: string } | undefined {
  // Captures that do not fill the box around them measure no size of the place; the page counts the ground they show.
  const box = groundOf(items.map((i) => i.boundsM))?.box;
  if (!box) return undefined;
  const r = (n: number) => Math.round(n * 10) / 10;
  return {
    value: [r(box[0]), r(box[1])], unit: 'm',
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
  const parts = at.zones.map((x, k) => `${k ? '+ ' : ''}${placeName(x)}: ${chunks[k]} chunks`).join(' ');
  return {
    map: { kind: 'grid', ref: g.id, highlight: at.zones, grid: { ...g }, note: `the ${g.id} city grid; this part sits in the highlighted zone${more.length ? 's' : ''} (its exact block is not in the grid)`, source: src },
    size: km2 !== undefined
      ? { value: km2, unit: 'km2', note: `the whole ${at.zones.map(placeName).join(' + ')} zone${more.length ? 's' : ''} (${parts}, ${g.cellM} x ${g.cellM} m each); this part has no separate size`, source: src }
      : { note: `the ${at.zones.map(placeName).join(' + ')} zone covers ${parts}; no source in the game defines the chunk size in metres` },
    zoneStats: more.length ? Object.fromEntries(at.zones.map((x) => [x, zoneStats(city, x)])) : zoneStats(city, z),
    zone: z,
    places: city.places.filter((p) => at.zones.includes(p.zone)).map((p) => compact({ id: p.id, name: placeTitle(p.id), rule: p.rule, doc: trunc(placeDoc(p.doc), 420), written: p.doc })),
  };
}

/** The survey seen from the whole city: the capture that covers all of it, and every row's capture that lies on it. */
interface CityView { base?: SurveyItem; pieces: { key: string; name: string; boundsM: [number, number, number, number] }[] }

function cityView(city: City, groups: readonly InventoryGroup[], survey: readonly SurveyItem[]): CityView {
  const size = city.grid.sizeM;
  if (!size) return { pieces: [] };
  const whole = (b: readonly number[]) => b[0] <= 0 && b[1] <= 0 && b[2] >= size[0] && b[3] >= size[1];
  const pieces: CityView['pieces'] = [];
  for (const g of groups) {
    g.items.forEach((it, i) => {
      if (!zonesOfRow(city, `${it.name} ${it.note ?? ''}`)) return;
      const key = rowId.inventory(g.id, i);
      for (const s of survey) if (s.l1 === key && !whole(s.boundsM)) pieces.push({ key, name: placeName(it.name), boundsM: [s.boundsM[0], s.boundsM[1], s.boundsM[2], s.boundsM[3]] });
    });
  }
  const base = survey.find((s) => whole(s.boundsM) && groups.some((g) => g.items.some((it, i) => rowId.inventory(g.id, i) === s.l1 && !!zonesOfRow(city, `${it.name} ${it.note ?? ''}`))));
  return { ...(base ? { base } : {}), pieces };
}

/** One entry per picture: small copies registered from the snapshot's own picture give way to it (it is the full
 *  size), and it takes over that a copy is the zone map. */
function onePerPicture(media: readonly MediaItem[], image: MediaItem | undefined): MediaItem[] {
  const twin = (m: MediaItem) => !!image && (m.from === image.path || m.from.endsWith(`/${image.path}`));
  const map = media.some((m) => twin(m) && m.kind === 'map');
  const rest = media.filter((m, i) => !twin(m) && media.findIndex((x) => x.from === m.from) === i);
  return image ? [...rest, map ? { ...image, kind: 'map' } : image] : rest;
}

/** A place's name in words: `turf_a` in it is "turf A", as the city map writes it. */
export function placeName(name: string): string {
  return displayName(name).replace(/\b([a-z]+)_([a-z0-9]+)\b/g, (_, a: string, b: string) => `${a} ${b.length === 1 ? b.toUpperCase() : b}`);
}

const placeTitle = (id: string): string => { const t = placeName(id).replace(/_/g, ' '); return t.charAt(0).toUpperCase() + t.slice(1); };

/** What the places table says of a place, without the work order it opens with and the asides that name code or a batch. */
export function placeDoc(doc: string | undefined): string | undefined {
  return readable((doc ?? '').replace(/^w\d+ [A-Z]+-\d+: ?/, '').replace(/\s*\([^()]*\bit\d+\b[^()]*\)/g, '').replace(/^[a-z]/, (c) => c.toUpperCase()));
}

/** A place's note in words; nothing when it only repeats the place's name. */
function placeNote(name: string, note: string | undefined): string | undefined {
  const said = noteWords(note);
  const has = name.toLowerCase();
  return said && said.toLowerCase().split(/\W+/).filter(Boolean).every((w) => has.includes(w)) ? undefined : said;
}

function snapshotZone(ctx: L2Ctx, g: InventoryGroup, i: number, lore: Lore | undefined, survey: SurveyItem[], city: City | undefined, view: CityView | undefined): L2Entry {
  const it = g.items[i];
  const id = rowId.inventory(g.id, i);
  const art = artState(ctx.game, it);
  const captures = survey.filter((s) => s.l1 === id);
  const place = lore?.places.find((p) => p.l1 && p.l1.node === g.id && p.l1.id === id);
  const media = onePerPicture(
    mediaItems(ctx.game, [...mediaOf(ctx.media, g.id, id), ...mediaOf(ctx.media, g.id, id, 'ingame'), ...mediaOf(ctx.media, g.id, id, 'concept')]),
    snapshotImage(ctx.game, it.image, 'In-game picture', `status snapshot production.inventory[${g.id}].items[${i}].image`),
  );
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
  // Who the lore document's page of this place names: a link to each one the game has a row for.
  const cast = new Set((ctx.game.snapshot?.production?.characters ?? []).map((c) => c.id));
  const links = (place?.mentions.characters ?? []).filter((c) => cast.has(c)).map((c) => ({ kind: 'character', key: c, desc: 'In its story' }));
  const onGrid = city ? cityPart(city, `${it.name} ${it.note ?? ''}`) : undefined;
  const item = asItem('zone', compact({
    kind: 'zone', l1: { node: g.id, id, name: placeName(it.name) },
    meta: compact({
      type: g.label, act: it.act, lore: placeNote(it.name, it.note), recordNote: it.note, loreSource: it.note ? `status snapshot production.inventory[${g.id}].items[${i}].note` : undefined, place: place?.id,
      zone: onGrid?.zone, places: onGrid?.places.length ? onGrid.places : undefined,
    }),
    size: onGrid?.size ?? surveySize(captures) ?? { note: captures.length ? 'its survey captures lie apart; no source measures the place as a whole' : 'no source measures its size (no survey capture is written for this row)' },
    counts,
    zoneStats: onGrid?.zoneStats,
    city: onGrid && view ? view : undefined,
    links: some(links),
    map: onGrid?.map ?? { kind: 'none', note: captures.length ? 'No source lays the area out on a grid; the survey captures are its measured map pieces.' : 'No layout, block or capture of this area is written yet.' },
    media: some(media),
    // The state the room's row gives: a finished place whose picture left the game folder is partial.
    state: art.state, stateWhy: art.why,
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
  // The world graph a sectors page carries for "where it sits": only when every record states its coordinates.
  const world = nodes.length > 1 && nodes.every((n) => n.x !== undefined && n.y !== undefined)
    ? { kind: 'graph', nodes, edges, note: 'Each zone sits at its seed (cx, cy); edges are the seeds\' connections (undirected, as listed).', source: 'catalog zone-map seeds: cx, cy, connections' }
    : undefined;
  const steps = stepReader('zone-map');
  return seeds.map((e) => {
    const d = dataOf(e);
    const src = (step: string) => `pipeline_artifacts zone-map/${e.id} "${step}"`;
    const layout = obj(obj(stepArtifact('zone-map', e.id, 'Macro Layout & POIs')?.data)?.layout);
    const density = obj(obj(stepArtifact('zone-map', e.id, 'Area Level & Density')?.data)?.density);
    const brief = str(obj(stepArtifact('zone-map', e.id, 'Concept Brief')?.data)?.brief);
    const diameter = typeof layout?.clearingDiameterM === 'number' ? layout.clearingDiameterM : undefined;
    const sectors = arr(layout?.sectors).map((x) => obj(x)).filter((x): x is Record<string, unknown> => !!x)
      .map((x) => compact({ id: str(x.name) ?? 'sector', label: str(x.label), terrain: trunc(x.terrain, 160), role: trunc(x.role, 160) }));
    // Notes that open on another zone's name, their own nowhere in the opening, were written for that zone: said, not hidden.
    const own = str(d.displayName) ?? e.name;
    const other = brief ? nodes.find((n) => n.id !== e.id && brief.startsWith(n.name) && !brief.slice(0, 240).includes(own.replace(/ \(.*\)$/, ''))) : undefined;
    const enemies = typeof density?.totalEnemies === 'number' ? density.totalEnemies : undefined;
    const item = asItem('zone', compact({
      kind: 'zone', l1: { node: 'zone-map', id: e.id, name: e.name },
      meta: compact({ type: str(d.type), group: str(d.group), levelRange: str(d.levelRange), designStatus: str(d.status), lore: trunc(brief, 600), loreSource: brief ? src('Concept Brief') : undefined, source: 'catalog zone-map seed' }),
      links: some(edges.flatMap((x) => { const to = x.from === e.id ? x.to : x.to === e.id ? x.from : undefined; const n = nodes.find((y) => y.id === to); return n ? [{ kind: 'zone', key: n.id, desc: ['Next to it', n.type].filter(Boolean).join(', ') }] : []; })),
      steps: steps(e.id).all,
      // The layout and density steps follow the brief, so their figures belong to the zone it describes.
      describes: other ? { key: other.id, name: other.name } : undefined,
      inconsistency: other ? `The notes, the layout and the figures filed under this zone describe ${other.name}, another zone of this game. Nothing describes ${own} itself yet.` : undefined,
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
    const lore = storedLore(ctx.game)?.lore;
    const survey = storedSurvey(ctx.game)?.items ?? [];
    const city = cityOf(ctx.game);
    const view = city ? cityView(city, groups, survey) : undefined;
    for (const g of groups) g.items.forEach((_, i) => out.push(snapshotZone(ctx, g, i, lore, survey, city, view)));
  }
  if (gameCatalogs(ctx.game).has('zone-map')) out.push(...catalogZones());
  return out;
}
