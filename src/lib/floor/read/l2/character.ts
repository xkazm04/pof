/**
 * Character pages (port of `derivations/l2/lib/{rtai,castra,pof}.mjs` characters): a header and the Proof Sheet stages
 * read left to right, lore, concept, in game, animation, voice. Each stage keeps its place even when the only thing to
 * show is a gap, and its state comes from a source:
 *
 *  - snapshot games (`production.characters`): lore from the agent's lore document (`setLore`: a character's written
 *    facets, quoted with their sources); concept / in game from registered media and the snapshot picture, else the
 *    visual facet; animation from registered clips, else the animation facet; voice from registered recordings, the
 *    voice store's cast (`voice_voices`) and the written lines (`voice_lines`, the transcript);
 *  - catalog games (catalogs `characters`, `bestiary`): the pipeline's steps (`pipeline_artifacts`), the seed's data,
 *    and the stat sheet for creatures.
 * `unknown` is never `missing`: a stage nothing measures says so.
 */
import type { Lore, ProductionCharacter } from '@pof-std/contracts';
import type { Stage } from '@/lib/floor/types';
import { compact, roll, trunc } from '../derive';
import { asItem, type L2Ctx, type L2Entry } from './entry';
import { arr, catalogEntities, gameCatalogs, obj, scalars, stepArtifact, stepState, str } from './catalog';
import { mediaItems, mediaOf, snapshotImage, some, someKeys, stage } from './media';
import { readLines, readLore, readVoices, type LineRow, type VoiceRow } from './sources';

type Cited = { text: string; source: string };
const cite = (text: string, source: string): Cited => ({ text: trunc(text, 600) ?? text, source: trunc(source, 600) ?? source });

/** The header type from the role text: a keyword rule, named as such in `typeBasis`. */
export function typeOfRole(role: string | undefined): string {
  const r = (role ?? '').toLowerCase();
  if (/\b(player|protagonist|hero)\b/.test(r)) return 'protagonist';
  if (/\bmini-?boss\b/.test(r)) return 'mini-boss';
  if (/\bboss\b/.test(r)) return 'boss';
  if (/\b(soul|ghost)\b/.test(r)) return 'soul';
  if (/\b(enemy|foe|rival|thrall|guard|cop|police)\b/.test(r)) return 'enemy';
  if (/\b(ally|companion)\b/.test(r)) return 'companion';
  return 'npc';
}

function loreStage(lore: Lore | undefined, node: string, id: string): Stage {
  if (!lore) return stage('lore', 'Lore highlights', 'unknown', { note: 'No lore document is written for this game yet (the agent writes it with setLore); unknown, not missing.' });
  const c = lore.characters.find((x) => (x.l1 && x.l1.node === node && x.l1.id === id)) ?? lore.characters.find((x) => x.id === id);
  if (!c) return stage('lore', 'Lore highlights', 'unknown', { note: 'The lore document does not name this character; unknown, not missing.', source: 'gs_lore (pof.lore/1)' });
  const bullets: Cited[] = [];
  for (const [facet, f] of Object.entries(c.facets)) {
    if (bullets.length >= 5) break;
    if (f.state === 'done' && f.excerpt && f.source) bullets.push(cite(`${facet}: ${f.excerpt}`, f.source));
  }
  const s = c.score;
  const state = bullets.length ? (s.partial + s.missing ? 'partial' : 'done') : s.partial ? 'partial' : s.missing ? 'missing' : 'unknown';
  return stage('lore', 'Lore highlights', state, {
    bullets, source: 'gs_lore (pof.lore/1) characters[].facets',
    note: `${s.done} facets written, ${s.partial} started, ${s.missing} measured missing, ${s.unknown} unmeasured (the lore document's score).`,
  });
}

function voiceStage(ctx: L2Ctx, node: string, id: string, voices: VoiceRow[], lines: LineRow[], soundRoll: string): Stage {
  const media = mediaItems(ctx.game, mediaOf(ctx.media, node, id, 'voice'));
  const cast = voices.find((v) => v.status === 'cast');
  const transcript = lines.slice(0, 4).map((l) => cite(l.text, `voice_lines ${l.questId}/${l.lineId}${l.beatTitle ? ` (${l.beatTitle})` : ''}`));
  let state: string;
  let note: string | undefined;
  if (media.length) {
    state = media.some((m) => m.type === 'audio' && !m.temp) ? 'done' : 'partial';
    if (state === 'partial') note = 'Only TEMP recordings are registered: a stock voice stands in for a cast one.';
  } else if (cast) {
    state = 'partial';
    note = `Cast voice "${cast.name}" chosen; no recording of it is registered for this page yet.`;
  } else if (voices.length) {
    state = 'partial';
    note = `${voices.length} candidate voice${voices.length === 1 ? '' : 's'} designed, none cast.`;
  } else {
    state = soundRoll === 'unknown' ? 'unknown' : soundRoll === 'done' ? 'partial' : soundRoll;
    note = 'No voice designed or cast in the voice store; the state is the snapshot\'s sound facet.';
  }
  return stage('voice', 'Playable voice line', state, {
    media, bullets: transcript, note,
    source: 'registered recordings (importAssets media) + voice_voices + voice_lines' + (transcript.length ? `; ${lines.length} written line${lines.length === 1 ? '' : 's'}` : ''),
  });
}

function snapshotCharacter(ctx: L2Ctx, c: ProductionCharacter, lore: Lore | undefined, voices: Map<string, VoiceRow[]>, lines: Map<string, LineRow[]>): L2Entry {
  const node = 'characters';
  const items = (k: 'visual' | 'animation' | 'sound') => (c.facets[k]?.items ?? []).map((i) => (i.state === 'na' ? 'n/a' : i.state));
  const visual = roll(items('visual'));
  const anim = roll(items('animation'));
  const sound = roll(items('sound'));
  const m = (s: string) => mediaItems(ctx.game, mediaOf(ctx.media, node, c.id, s));
  const concept = m('concept');
  const ingame = [...m('ingame'), snapshotImage(ctx.game, c.image, 'In-game picture (the snapshot\'s character image)', `status snapshot production.characters[${c.id}].image`)]
    .filter((x) => x !== undefined);
  const clips = m('animation');
  const facetNote = (k: 'visual' | 'animation' | 'sound') => (c.facets[k]?.items ?? []).map((i) => `${i.label} ${i.state}${i.note ? ` (${i.note})` : ''}`).join('; ') || undefined;
  const pipeline: Stage[] = [
    loreStage(lore, node, c.id),
    stage('concept', 'Art concept', concept.length ? 'done' : visual === 'missing' ? 'missing' : 'unknown', {
      media: concept, source: concept.length ? 'registered concept art (importAssets media, stage concept)' : 'status snapshot facets.visual',
      note: concept.length ? 'Concept art is not the in-game look.' : 'No concept art is registered for this character.',
    }),
    stage('ingame', 'In-game look', ingame.length ? 'done' : visual, { media: ingame, note: ingame.length ? undefined : facetNote('visual'), source: 'status snapshot facets.visual + registered in-game pictures' }),
    stage('animation', 'In-game animation', clips.length ? (anim === 'unknown' ? 'done' : anim) : anim, {
      media: clips, note: facetNote('animation'), source: 'status snapshot facets.animation + registered clips (stage animation)',
    }),
    voiceStage(ctx, node, c.id, voices.get(c.id) ?? [], lines.get(c.id) ?? [], sound),
  ];
  const item = asItem('character', compact({
    kind: 'character', l1: { node, id: c.id, name: c.name },
    header: compact({ name: c.name, type: typeOfRole(c.role), typeBasis: 'derived from the snapshot role text (keyword rule: player/hero, boss, soul, enemy, ally, else npc)', role: c.role, acts: c.acts }),
    pipeline,
    coverageL1: { art: visual, animations: anim, audio: sound },
  }));
  return { kind: 'character', key: c.id, from: { node, id: c.id }, item };
}

/* ------------------------------------------------------------ catalog games */

function catalogCharacter(catalogId: 'characters' | 'bestiary', e: { id: string; name: string; data?: unknown; categoryPath: string[] }): L2Entry {
  const d = obj(e.data) ?? {};
  const a = (step: string) => stepArtifact(catalogId, e.id, step);
  const pipeline: Stage[] = [];
  let header: Record<string, unknown>;
  let sheet: Record<string, unknown> | undefined;
  const src = (step: string) => `pipeline_artifacts ${catalogId}/${e.id} "${step}"`;
  if (catalogId === 'characters') {
    const role = a('Concept & Role');
    const brief = str(obj(role?.data)?.brief);
    const bullets = brief ? brief.split(/(?<=[.!?])\s+(?=[A-Z])/).slice(0, 4).map((t) => cite(t, src('Concept & Role'))) : str(d.description) ? [cite(str(d.description) ?? '', `seed ${catalogId}/${e.id} description`)] : [];
    const vo = a('VO');
    const voLines = arr(obj(vo?.data)?.lines).map((l) => str(l)).filter((l): l is string => !!l).slice(0, 4).map((l) => cite(l, src('VO')));
    const loco = a('Locomotion Anim'); const combat = a('Combat Anim');
    pipeline.push(
      stage('lore', 'Lore highlights', bullets.length ? 'done' : 'unknown', { bullets }),
      stage('concept', 'Art concept', stepState(a('Concept 2D Art')), { source: src('Concept 2D Art'), note: 'Pipeline outputs are files of the Poof repo, not served as game media until an agent registers them.' }),
      stage('ingame', 'In-game / 3D look', stepState(a('3D & Rig')), { source: src('3D & Rig') }),
      stage('animation', 'Animation', loco?.status === 'pass' || combat?.status === 'pass' ? 'partial' : loco || combat ? 'partial' : 'missing', {
        note: loco || combat ? `Locomotion Anim ${loco?.status ?? 'none'}, Combat Anim ${combat?.status ?? 'none'}: clip specs, no frames to show.` : 'No animation step produced.',
      }),
      stage('voice', 'Voice line', vo ? 'partial' : 'missing', { bullets: voLines, note: vo ? 'Lines written; no audio take.' : 'No VO step.' }),
    );
    header = compact({ name: e.name, type: 'npc', typeBasis: `catalog characters, role ${str(d.role) ?? 'not stated'}`, role: str(d.role), archetype: str(d.archetype) });
    const attrs = scalars(obj(d.attributes));
    if (Object.keys(attrs).length) sheet = { kind: 'npc', stats: attrs, source: `seed characters/${e.id} data.attributes` };
  } else {
    const lore = a('Lore / Codex');
    const text = str(obj(lore?.data)?.lore);
    const bullets = text ? text.split(/\n\n+/).filter((p) => p.trim().length > 30).slice(0, 4).map((p) => cite(p.replace(/\s+/g, ' '), src('Lore / Codex'))) : [];
    const tier = str(d.tier);
    pipeline.push(
      stage('lore', 'Lore highlights', bullets.length ? 'done' : lore ? 'partial' : 'missing', { bullets, note: bullets.length ? undefined : 'No Lore / Codex output for this creature.' }),
      stage('concept', 'Art concept', stepState(a('Concept 2D Art')), { source: src('Concept 2D Art') }),
      stage('ingame', 'In-game / 3D look', stepState(a('3D & Rig')), { source: src('3D & Rig'), note: 'Pipeline renders, not in-engine frames.' }),
      stage('animation', 'Animation', 'unknown', { note: 'The bestiary pipeline has no animation step.' }),
      stage('voice', 'Voice / audio', 'unknown', { note: 'The bestiary pipeline has no audio step.' }),
    );
    const ingest = (e as { provenance?: { kind?: string } }).provenance?.kind === 'ingest';
    header = compact({ name: e.name, type: tier === 'boss' ? 'boss' : 'enemy', typeBasis: `bestiary tier ${tier ?? 'not stated'}`, role: [tier, str(d.role), str(d.category)].filter(Boolean).join(' \u00b7 ') || undefined, referenceOnly: ingest || undefined });
    const sb = obj(obj(a('Stat Block')?.data)?.stats);
    const seedStats = Object.fromEntries(arr(d.stats).map((x) => obj(x)).filter((x): x is Record<string, unknown> => !!x && typeof x.label === 'string').map((x) => [String(x.label), x.value]));
    sheet = compact({
      kind: tier === 'boss' ? 'boss' : 'enemy',
      stats: someKeys(scalars(sb ?? seedStats)),
      statsSource: sb ? src('Stat Block') : `seed bestiary/${e.id} stats (display values)`,
      abilities: some(arr(d.abilities).map((x) => str(x)).filter((x): x is string => !!x).map((id) => ({ id }))),
      resistances: someKeys(scalars(obj(obj(a('Resistances')?.data)?.resists))),
    });
  }
  const item = asItem('character', compact({ kind: 'character', l1: { node: catalogId, id: e.id, name: e.name }, header, pipeline, sheet }));
  return { kind: 'character', key: e.id, from: { node: catalogId, id: e.id }, item };
}

export function characterPages(ctx: L2Ctx): L2Entry[] {
  const out: L2Entry[] = [];
  const chars = ctx.game.snapshot?.production?.characters ?? [];
  if (chars.length) {
    const lore = readLore(ctx.game);
    const voices = readVoices(ctx.game);
    const lines = readLines(ctx.game);
    for (const c of chars) out.push(snapshotCharacter(ctx, c, lore, voices, lines));
  }
  const cats = gameCatalogs(ctx.game);
  for (const cat of ['characters', 'bestiary'] as const) {
    if (!cats.has(cat)) continue;
    for (const e of catalogEntities(cat)) {
      const entry = catalogCharacter(cat, e);
      // Ids are unique per collection only: a second collection's same id is keyed `<node>/<id>`.
      if (out.some((x) => x.key === entry.key)) entry.key = `${cat}/${e.id}`;
      out.push(entry);
    }
  }
  return out;
}
