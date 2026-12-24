/**
 * Character pages (port of `derivations/l2/lib/{rtai,castra,pof}.mjs` characters): a header and the Proof Sheet stages
 * read left to right, lore, concept, in game, animation, voice. Each stage keeps its place even when the only thing to
 * show is a gap, and its state comes from a source:
 *
 *  - snapshot games (`production.characters`): lore from the agent's lore document (`setLore`: a character's written
 *    facets, quoted with their sources); concept / in game from registered media and the snapshot picture, else the
 *    visual facet; animation from registered clips, else the animation facet; voice from registered recordings, the
 *    voice store's cast (`voice_voices`) and the written lines (`voice_lines`, the transcript);
 *  - catalog games (catalogs `characters`, `bestiary`): the pipeline's steps (`pipeline_artifacts`), the record's data,
 *    and the stat sheet for creatures.
 * `unknown` is never `missing`: a stage nothing measures says so.
 */
import type { Lore, ProductionCharacter } from '@pof-std/contracts';
import type { FloorGame } from '../game';
import type { Stage } from '@/lib/floor/types';
import type { ProofRead } from '@/lib/game-status/proof';
import { claimState, proofReader, proofWords } from '../claims';
import { compact, roll, trunc } from '../derive';
import { asItem, type L2Ctx, type L2Entry } from './entry';
import { arr, catalogEntities, gameCatalogs, obj, scalars, stepArtifact, str } from './catalog';
import { openBecause, stepReader, type RecordSteps } from './stepGrade';
import { mediaItems, mediaOf, snapshotImage, some, someKeys, stage } from './media';
import type { OpenFile } from '@/lib/floor/model/shared';
import { openOf } from '../proof/open';
import { speakersOf } from './questVoice';
import { storedLore } from '../sources';
import { readLines, readVoices, type LineRow, type VoiceRow } from './sources';
import { valuesAndNotes, writer, type Writer } from './written';

type Cited = { text: string; source: string; open?: OpenFile };
const SCRIPT_DONE = 'The script is done; none of its lines is recorded.';
const NOT_NEEDED = 'The game\u2019s record says that this does not apply to it.';
/** A facet's checklist as bullets, `state · thing` (the Desk's `checklistOf` reads it back); its note is the source. */
function checklist(game: FloorGame, c: ProductionCharacter, k: 'visual' | 'animation' | 'sound', read: ProofRead): Cited[] {
  return (c.facets[k]?.items ?? []).map((i) => {
    const state = claimState(i, read);
    // A done claim says what shows it where its note stands; a report without its proof says what is missing.
    const said = state === 'reported' ? `Reported done. ${proofWords(i, read)}` : state === 'done' ? proofWords(i, read) : undefined;
    const note = said ? [i.note?.replace(/[.\s]*$/, '.'), said].filter(Boolean).join(' ') : i.note ?? `status snapshot facets.${k}`;
    return compact({ ...cite(`${state === 'na' ? 'n/a' : state} \u00b7 ${i.label}`, note), open: state === 'done' ? openOf(game, i.proof) : undefined });
  });
}

/** Two pictures of one file (a registered copy and the snapshot's own path) are one picture. */
const sameFile = (from: string, path: string) => from.replace(/\\/g, '/').endsWith(path.replace(/\\/g, '/').replace(/^\.?\//, ''));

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

/** The character's entry in the game's lore document. */
const loreOfRow = (lore: Lore | undefined, node: string, id: string) =>
  lore?.characters.find((x) => x.l1 && x.l1.node === node && x.l1.id === id) ?? lore?.characters.find((x) => x.id === id);

function loreStage(lore: Lore | undefined, c: ReturnType<typeof loreOfRow>, w: Writer): Stage {
  if (!lore) return stage('lore', 'Lore highlights', 'unknown', { note: 'No lore has been written for this game yet.', source: 'gs_lore (pof.lore/1), written with setLore: no document' });
  if (!c) return stage('lore', 'Lore highlights', 'unknown', { note: 'The game\u2019s lore does not mention this character.', source: 'gs_lore (pof.lore/1)' });
  const bullets: Cited[] = [];
  const said = new Set<string>();
  for (const [facet, f] of Object.entries(c.facets)) {
    if (bullets.length >= 8) break;
    // One passage often answers two facets (who he is, how he looks): it is quoted once.
    if (f.state === 'done' && f.excerpt && f.source && !said.has(f.excerpt)) {
      said.add(f.excerpt);
      const text = w.quote(`Lore, ${facet}`, f.excerpt);
      if (text) bullets.push(cite(`${facet}: ${text}`, f.source));
    }
  }
  const s = c.score;
  const state = bullets.length ? (s.partial + s.missing ? 'partial' : 'done') : s.partial ? 'partial' : s.missing ? 'missing' : 'unknown';
  return stage('lore', 'Lore highlights', state, {
    bullets, source: 'gs_lore (pof.lore/1) characters[].facets',
    note: s.partial + s.missing + s.unknown
      ? `${s.done} of ${s.done + s.partial + s.missing + s.unknown} lore topics are written${[s.partial && `${s.partial} started`, s.missing && `${s.missing} missing`, s.unknown && `${s.unknown} not checked`].filter(Boolean).map((x) => `, ${x}`).join('')}.`
      : undefined,
  });
}

function voiceStage(ctx: L2Ctx, c: ProductionCharacter, voices: VoiceRow[], lines: LineRow[], soundRoll: string): Stage {
  const read = proofReader(ctx.game);
  const finished = soundRoll === 'done' || soundRoll === 'reported';
  const node = 'characters';
  const id = c.id;
  const media = mediaItems(ctx.game, mediaOf(ctx.media, node, id, 'voice'));
  const cast = voices.find((v) => v.status === 'cast');
  const transcript = lines.slice(0, 4).map((l) => cite(l.text, `voice_lines ${l.questId}/${l.lineId}${l.beatTitle ? ` (${l.beatTitle})` : ''}`));
  let state: string;
  let note: string | undefined;
  if (media.length) {
    state = media.some((m) => m.type === 'audio' && !m.temp) ? 'done' : 'partial';
    // A recording exists, but the game's own list says lines are still open: started, not done.
    if (state === 'done' && (soundRoll === 'partial' || soundRoll === 'missing')) { state = 'partial'; note = 'A recording is here; other sounds on this character\u2019s list are still open.'; }
    else if (state === 'done' && soundRoll === 'reported') { state = 'reported'; note = 'A recording is here; a sound on this character\u2019s list is reported done and not proven.'; }
    else if (state === 'partial') note = 'Only a temporary recording: a stock voice stands in until this one is cast.';
  } else if (cast) {
    state = 'partial';
    note = `The voice is cast (\u201C${cast.name}\u201D); no recording of it is here yet.`;
  } else if (voices.length) {
    state = 'partial';
    note = `${voices.length} candidate voice${voices.length === 1 ? '' : 's'} designed, none cast yet.`;
  } else {
    state = soundRoll === 'unknown' ? 'unknown' : finished ? 'partial' : soundRoll;
    note = state === 'n/a' ? NOT_NEEDED : state === 'unknown' ? 'No voice is designed or cast, and nothing measures this stage.' : 'No voice is designed or cast yet.';
  }
  return stage('voice', 'Playable voice line', state, {
    media, bullets: transcript.length ? transcript : checklist(ctx.game, c, 'sound', read), note,
    source: 'registered recordings (importAssets media) + voice_voices + voice_lines' + (transcript.length ? `; ${lines.length} written line${lines.length === 1 ? '' : 's'}` : ''),
  });
}

function snapshotCharacter(ctx: L2Ctx, c: ProductionCharacter, lore: Lore | undefined, voices: VoiceRow[], lines: LineRow[]): L2Entry {
  const node = 'characters';
  const read = proofReader(ctx.game);
  const items = (k: 'visual' | 'animation' | 'sound') => (c.facets[k]?.items ?? []).map((i) => claimState(i, read));
  const visual = roll(items('visual'));
  const anim = roll(items('animation'));
  const sound = roll(items('sound'));
  const m = (s: string) => mediaItems(ctx.game, mediaOf(ctx.media, node, c.id, s));
  const concept = m('concept');
  const registered = m('ingame');
  const own = snapshotImage(ctx.game, c.image, 'In-game picture (the snapshot\'s character image)', `status snapshot production.characters[${c.id}].image`);
  const ingame = own && !registered.some((x) => sameFile(x.from, own.path)) ? [...registered, own] : registered;
  const clips = m('animation');
  const known = loreOfRow(lore, node, c.id);
  const w = writer(lore ? new Set([...lore.characters, ...lore.places, ...lore.factions, ...lore.threads].map((x) => x.id)) : undefined);
  const pipeline: Stage[] = w.stages([
    loreStage(lore, known, w),
    stage('concept', 'Art concept', concept.length ? 'done' : visual === 'missing' ? 'missing' : 'unknown', {
      media: concept, source: concept.length ? 'registered concept art (importAssets media, stage concept)' : 'status snapshot facets.visual',
      note: concept.length ? 'Concept art is not the in-game look.' : visual === 'missing' ? 'No concept art has been made.' : 'No concept art is attached; whether any exists is not recorded.',
    }),
    stage('ingame', 'In-game look', !ingame.length ? visual : visual === 'reported' ? 'reported' : visual === 'done' || visual === 'unknown' || visual === 'n/a' ? 'done' : 'partial', { media: ingame, bullets: checklist(ctx.game, c, 'visual', read), note: ingame.length ? undefined : visual === 'n/a' ? NOT_NEEDED : visual === 'unknown' ? 'No picture is attached and nothing measures this stage.' : visual === 'done' ? 'Its look is drawn in the game; no picture of it is attached here yet.' : visual === 'reported' ? 'Its look is reported drawn in the game; no picture of it is attached here yet.' : 'No in-game picture is attached yet.', source: 'status snapshot facets.visual + registered in-game pictures' }),
    stage('animation', 'In-game animation', clips.length ? (anim === 'unknown' || anim === 'n/a' ? 'done' : anim) : anim, {
      media: clips, bullets: checklist(ctx.game, c, 'animation', read),
      note: clips.length ? undefined : anim === 'n/a' ? NOT_NEEDED : anim === 'unknown' ? 'No clip is attached and nothing measures this stage.' : anim === 'missing' ? 'No animation has been made.' : anim === 'done' ? 'Its moves are done in the game; no clip of them is attached here yet.' : anim === 'reported' ? 'Its moves are reported done; no clip of them is attached here yet.' : items('animation').some((x) => x === 'done' || x === 'reported') ? 'Some of its moves are done; no clip of them is attached here yet.' : 'Its moves are started, none is finished; no clip of them is attached here yet.',
      source: 'status snapshot facets.animation + registered clips (stage animation)',
    }),
    voiceStage(ctx, c, voices, lines, sound),
  ]);
  // Where its story names it, and its own record in the lore document.
  const cities = (lore?.places ?? []).filter((p) => p.l1 && known && p.mentions.characters.includes(known.id));
  const links = [
    ...cities.map((p) => ({ kind: 'zone', key: p.l1?.id ?? p.id, desc: 'Named in its story' })),
    ...(known ? [{ kind: 'cast', key: `${known.id}/record`, desc: 'Every written passage about it', name: 'Lore record' }] : []),
  ];
  const item = asItem('character', compact({
    kind: 'character', l1: { node, id: c.id, name: c.name },
    header: compact({ name: c.name, type: typeOfRole(c.role), typeBasis: 'derived from the snapshot role text (keyword rule: player/hero, boss, soul, enemy, ally, else npc)', role: w.say('Role', c.role), acts: c.acts }),
    pipeline, links: some(links), asWritten: some(w.asWritten),
    coverageL1: { art: visual, animations: anim, audio: sound },
  }));
  return { kind: 'character', key: c.id, from: { node, id: c.id }, item };
}

/* ------------------------------------------------------------ catalog games */

/** `QuestGiver` -> `Quest giver`: an id of the record as words. */
const spaced = (t: string | undefined): string | undefined => t?.replace(/([a-z])([A-Z])/g, (_, a: string, b: string) => `${a} ${b.toLowerCase()}`);

/** The record's display ratings (`HP 100`, `Speed 50`): a creature on a scale of 0 to 100, never numbers of a fight. */
const RATING = /^(?:HP|ATK|DEF|SPD|INT|Damage|Speed|Range)$/;

function catalogCharacter(catalogId: 'characters' | 'bestiary', e: { id: string; name: string; data?: unknown; categoryPath?: string[] }, steps: RecordSteps, ids: ReadonlySet<string>): L2Entry {
  const w = writer(ids);
  const d = obj(e.data) ?? {};
  const a = (step: string) => stepArtifact(catalogId, e.id, step);
  const pipeline: Stage[] = [];
  let header: Record<string, unknown>;
  let sheet: Record<string, unknown> | undefined;
  const src = (step: string) => `pipeline_artifacts ${catalogId}/${e.id} "${step}"`;
  const made = (key: string, label: string, step: string, yes: string, no: string) => {
    const g = steps.at(step);
    return stage(key, label, g.state, { source: src(step), note: g.state === 'missing' ? no : g.state === 'done' ? yes : `${yes} ${openBecause(g)}` });
  };
  /** Lore that is written stands as its own step stands: text to read does not make an open step done. */
  const loreOf = (step: string, bullets: Cited[], none: string, elsewhere?: string) => {
    const g = steps.at(step);
    if (!bullets.length) return stage('lore', 'Lore highlights', g.state === 'missing' ? 'missing' : 'partial', { note: g.state === 'missing' ? none : w.asWritten.length ? 'What is written so far names parts of the game\u2019s code; read it under Sources.' : 'A lore entry exists but holds no text.', source: src(step) });
    const state = g.state === 'missing' ? 'partial' : g.state;
    return stage('lore', 'Lore highlights', state, { bullets, note: g.state === 'missing' ? elsewhere : g.state === 'partial' ? openBecause(g) : undefined, source: src(step) });
  };
  if (catalogId === 'characters') {
    const role = a('Concept & Role');
    const brief = str(obj(role?.data)?.brief);
    const bullets = brief ? brief.split(/(?<=[.!?])\s+(?=[A-Z])/).flatMap((t) => w.about('Lore', t) ?? []).slice(0, 4).map((t) => cite(t, src('Concept & Role'))) : [w.say('Description', str(d.description))].flatMap((t) => (t ? [cite(t, `seed ${catalogId}/${e.id} description`)] : []));
    const vo = a('VO');
    const script = steps.at('VO');
    const voLines = arr(obj(vo?.data)?.lines).map((l) => str(l)).filter((l): l is string => !!l).slice(0, 4).map((l) => cite(l, src('VO')));
    const loco = a('Locomotion Anim'); const combat = a('Combat Anim');
    pipeline.push(
      loreOf('Concept & Role', bullets, 'Nothing is written about who this is.', 'Only the description of its catalog row; who it is has not been written yet.'),
      made('concept', 'Art concept', 'Concept 2D Art', 'Concept art was produced; no picture of it is attached to the game.', 'No concept art has been made.'),
      made('ingame', 'In-game / 3D look', '3D & Rig', 'The 3D model step has run; no picture of it is attached to the game.', 'No 3D model has been made.'),
      stage('animation', 'Animation', loco || combat ? 'partial' : 'missing', {
        note: loco || combat ? `${[loco && 'Movement', combat && 'combat'].filter(Boolean).join(' and ')} clips are specified; there are no frames to show.` : 'No animation has been specified.',
        source: `${src('Locomotion Anim')} ${loco?.status ?? 'none'}; ${src('Combat Anim')} ${combat?.status ?? 'none'}`,
      }),
      stage('voice', 'Voice line', vo ? 'partial' : 'missing', { bullets: voLines, note: script.state === 'missing' ? 'No lines are written.' : script.state === 'done' ? SCRIPT_DONE : `A script is written; none of its lines is recorded. ${openBecause(script)}`, source: src('VO') }),
    );
    header = compact({ name: e.name, type: 'npc', typeBasis: `catalog characters, role ${str(d.role) ?? 'not stated'}`, role: w.say('Role', spaced(str(d.role))), archetype: spaced(str(d.archetype)) });
    const attrs = scalars(obj(d.attributes));
    if (Object.keys(attrs).length) sheet = { kind: 'npc', stats: attrs, statsSource: `seed characters/${e.id} data.attributes` };
  } else {
    const text = str(obj(a('Lore / Codex')?.data)?.lore);
    const bullets = text ? text.split(/\n\n+/).filter((p) => p.trim().length > 30).flatMap((p) => w.say('Lore', p) ?? []).slice(0, 4).map((p) => cite(p.replace(/\s+/g, ' '), src('Lore / Codex'))) : [];
    const tier = str(d.tier);
    pipeline.push(
      loreOf('Lore / Codex', bullets, 'No lore has been written.'),
      made('concept', 'Art concept', 'Concept 2D Art', 'Concept art was produced; no picture of it is attached to the game.', 'No concept art has been made.'),
      made('ingame', 'In-game / 3D look', '3D & Rig', 'The 3D model step has run; no picture of it is attached to the game.', 'No 3D model has been made.'),
      stage('animation', 'Animation', 'unknown', { note: 'Creature production has no animation step, so nothing measures this.', source: 'pipeline bestiary: no such step' }),
      stage('voice', 'Voice / audio', 'unknown', { note: 'Creature production has no sound step, so nothing measures this.', source: 'pipeline bestiary: no such step' }),
    );
    const ingest = (e as { provenance?: { kind?: string } }).provenance?.kind === 'ingest';
    header = compact({ name: e.name, type: tier === 'boss' ? 'boss' : 'enemy', typeBasis: `bestiary tier ${tier ?? 'not stated'}`, role: [[tier, str(d.role)].filter(Boolean).join(' '), str(d.category)].filter(Boolean).join(', ').replace(/^./, (x) => x.toUpperCase()) || undefined, referenceOnly: ingest || undefined });
    const sb = obj(obj(a('Stat Block')?.data)?.stats);
    const seedStats = Object.fromEntries(arr(d.stats).map((x) => obj(x)).filter((x): x is Record<string, unknown> => !!x && typeof x.label === 'string').map((x) => [String(x.label), x.value]));
    const rated = !sb && !ingest && Object.entries(seedStats).every(([k, v]) => RATING.test(k) && typeof v === 'number' && v >= 0 && v <= 100);
    const block = valuesAndNotes(scalars(sb ?? (rated ? undefined : seedStats)));
    const res = valuesAndNotes(scalars(obj(obj(a('Resistances')?.data)?.resists)));
    sheet = compact({
      kind: tier === 'boss' ? 'boss' : 'enemy',
      stats: someKeys(block.values), statsNotes: someKeys(block.notes),
      statsSource: sb ? src('Stat Block') : rated ? undefined : `seed bestiary/${e.id} stats`,
      ratings: rated ? someKeys(scalars(seedStats)) : undefined, ratingsSource: rated ? `seed bestiary/${e.id} stats (display values, 0-100)` : undefined,
      abilities: some(arr(d.abilities).map((x) => str(x)).filter((x): x is string => !!x).map((id) => ({ id }))),
      resistances: someKeys(res.values), resistanceNotes: someKeys(res.notes),
    });
  }
  // The script step judges the written lines: its "Done" must not read as a finished voice.
  const all = steps.all.map((x) => (x.name === 'VO' && x.state === 'done' ? { ...x, reason: SCRIPT_DONE } : x));
  const item = asItem('character', compact({ kind: 'character', l1: { node: catalogId, id: e.id, name: e.name }, header, pipeline: w.stages(pipeline), sheet, steps: all, asWritten: some(w.asWritten) }));
  return { kind: 'character', key: e.id, from: { node: catalogId, id: e.id }, item };
}

export function characterPages(ctx: L2Ctx): L2Entry[] {
  const out: L2Entry[] = [];
  const chars = ctx.game.snapshot?.production?.characters ?? [];
  if (chars.length) {
    const lore = storedLore(ctx.game)?.lore;
    const voices = readVoices(ctx.game);
    const who = speakersOf(ctx.game);
    const lines = readLines(ctx.game, who);
    for (const c of chars) out.push(snapshotCharacter(ctx, c, lore, who.idsOf(c.id).flatMap((id) => voices.get(id) ?? []), lines.get(c.id) ?? []));
  }
  const cats = gameCatalogs(ctx.game);
  const ids = new Set([...cats].flatMap((c) => catalogEntities(c).map((e) => e.id)));
  for (const cat of ['characters', 'bestiary'] as const) {
    if (!cats.has(cat)) continue;
    const steps = stepReader(cat);
    for (const e of catalogEntities(cat)) {
      const entry = catalogCharacter(cat, e, steps(e.id), ids);
      // Ids are unique per collection only: a second collection's same id is keyed `<node>/<id>`.
      if (out.some((x) => x.key === entry.key)) entry.key = `${cat}/${e.id}`;
      out.push(entry);
    }
  }
  return out;
}
