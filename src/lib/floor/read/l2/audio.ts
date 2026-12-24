/**
 * Server-only: the `audio` pages, one per inventory row of sounds (music, effects, ambience, voice sets) and one per
 * sound of a catalog game (`./audioCatalog`).
 *
 * What a page can play comes from the game itself: the sound files the row's note names (`./audioCues`), the voiced
 * lines of a quest it names, media filed for the row. Where the game plays a sound comes from its own cue tables; a
 * game that makes its sound in code shows that code's parts. When a record has no file, recordings Poof keeps for the
 * game that nothing claims are offered as exactly that.
 */
import path from 'node:path';
import type { StatusSnapshot } from '@pof-std/contracts';
import type { L2Kind } from '@/lib/floor/types';
import type { Cue, ScriptLine, Take } from '@/lib/floor/model/l2/audio';
import { compact, rowId, trunc } from '../derive';
import type { FloorGame } from '../game';
import { resolveGameFile } from '../places';
import { voiceLines } from '../sources';
import { asItem, type L2Ctx, type L2Entry } from './entry';
import type { L2Family } from './family';
import { actOf } from './asset';
import { areaOf } from '../area';
import { fileWords } from './assetPictures';
import { catalogAudioPage, soundCatalogs } from './audioCatalog';
import { cuesInNote, filesInNote, inCue, soundBase, soundStem, type NoteCue } from './audioCues';
import { soundFacts, soundShown } from './audioMeasure';
import { soundWhy } from './audioState';
import { codeSounds, cueTable, namedFile, readScript, soundFiles, soundGaps, type CueRow, type SoundGaps } from './audioSources';
import { catalogEntities } from './catalog';
import { countVoices, namesQuest, questVoices, voiceProgress, type LineVoice } from './questVoice';
import { registeredMedia, some, type RegisteredMedia } from './media';
import { claimWords, proofReader } from '../claims';
import { openOf } from '../proof/open';
import { artState } from './artState';
import { cueWords, displayName, plainNote } from './noteWords';

type Inventory = NonNullable<StatusSnapshot['production']>['inventory'][number];

const SOUND_KINDS: ReadonlySet<string> = new Set(['music', 'sfx', 'ambience', 'voice']);
export const audioGroups = (game: FloorGame): Inventory[] => (game.snapshot?.production?.inventory ?? []).filter((g) => SOUND_KINDS.has(g.kind ?? ''));

const cap = (t: string): string => (t.charAt(0).toUpperCase() + t.slice(1)).replace(/\b(ui|fm|ai|hud|npc)\b/gi, (w) => w.toUpperCase());
const PLAYS = 6;
const TAKES = 60;

/** The registered recording of a game file (its measures and words were taken at ingest). */
function filed(all: readonly RegisteredMedia[], rel: string): RegisteredMedia | undefined {
  return all.find((m) => m.path === rel) ?? all.find((m) => m.media.from.replace(/\\/g, '/').endsWith(`/${rel}`));
}

function takeOf(game: FloorGame, all: readonly RegisteredMedia[], rel: string, extra: Partial<Take> = {}): Take | undefined {
  const at = resolveGameFile(game.id, rel, { gameRoot: game.root });
  if (!at.ok) return undefined;
  const m = filed(all, rel)?.media;
  const now = soundFacts(game.id, at.data.abs);
  // What ingest measured stands until this read's own measures are in.
  const known = now.state !== 'known' && m?.type === 'audio' && m.peaks?.length && m.durationMs !== undefined
    ? { durationS: Math.round(m.durationMs / 10) / 100, peaks: m.peaks.map((p) => Math.round(Math.min(1, Math.max(0, p)) * 100)) } : soundShown(now);
  return compact({ id: rel, name: cap(fileWords(rel)), path: rel, bytes: at.data.size, ...known, ...(m?.temp ? { temp: true } : {}), ...(m?.text ? { text: trunc(m.text, 4000) } : {}), ...extra }) as Take;
}

/** The takes and the cue ledger a note's names lead to. */
function fromNote(game: FloorGame, all: readonly RegisteredMedia[], cues: readonly NoteCue[], gaps: SoundGaps): { takes: Take[]; cues: Cue[]; moments: number } {
  if (!cues.length) return { takes: [], cues: [], moments: 0 };
  const files = soundFiles(game);
  const table = cueTable(game);
  const takes: Take[] = [];
  const out: Cue[] = [];
  const moments = new Set<string>();
  const plays = (rows: readonly CueRow[], reused: boolean) => (rows.length ? {
    plays: rows.slice(0, PLAYS).map((r) => compact({ name: cap(fileWords(r.id)), text: cueWords(r.text), sound: reused ? cap(fileWords(r.sound)) : undefined })),
    ...(rows.length > PLAYS ? { morePlays: rows.length - PLAYS } : {}),
  } : {});
  for (const c of cues) {
    // An open name ("foe_...") collects what the named ones left.
    const mine = files.filter((f) => inCue(c, f) && !(c.open && cues.some((o) => !o.open && inCue(o, f))));
    const name = cap(fileWords(c.stem));
    const group = !c.open ? name : mine.length && cues.some((o) => !o.open && o.stem.startsWith(`${c.stem}_`)) ? `${name}, others` : `${name} cues`;
    for (const f of mine) { const t = takes.length < TAKES && !takes.some((x) => x.path === f) ? takeOf(game, all, f, { group }) : undefined; if (t) takes.push(t); }
    const bases = new Set(mine.flatMap((f) => [soundBase(f), soundStem(f)]));
    const played = table.filter((r) => bases.has(r.sound));
    // "ghost_* reuse shared files": no file has that name, but the cue table does, and says which sound it plays.
    const reused = mine.length ? [] : table.filter((r) => r.id.toLowerCase().startsWith(`${c.stem}_`));
    for (const r of [...played, ...reused]) moments.add(r.id);
    if (!mine.length && !reused.length && c.stated === undefined && c.open && !gaps.notSearched) continue;
    // Nothing found where not everything could be looked at is not a count of zero.
    const unsure = !mine.length && !reused.length && !!(gaps.notSearched ?? gaps.unread);
    out.push({ id: c.stem + (c.open ? '*' : ''), name: group, ...(unsure ? {} : { found: mine.length }), ...(c.stated !== undefined ? { stated: c.stated } : {}), ...plays(played.length ? played : reused, !played.length) });
    for (const s of new Set(reused.map((r) => r.sound))) {
      const f = files.find((x) => soundBase(x) === s || soundStem(x) === s);
      const t = f && !takes.some((x) => x.path === f) && takes.length < TAKES ? takeOf(game, all, f, { group: 'Shared sounds they reuse', shared: true }) : undefined;
      if (t) takes.push(t);
    }
  }
  return { takes, cues: out, moments: moments.size };
}

interface Lines { takes: Take[]; script: ScriptLine[]; links: { kind: string; key: string; desc: string }[]; said?: string }

/** The lines of the quest a row names ("Quest 1 collect-call (23 lines)"), with the voice and speaker every page gives them. */
function questLines(game: FloorGame, all: readonly RegisteredMedia[], name: string): Lines {
  const rows = voiceLines(game).filter((r) => r.questId.length > 3 && namesQuest(name, r.questId));
  const out: Lines = { takes: [], script: [], links: [] };
  if (!rows.length) return out;
  const voices = questVoices(game, all);
  const seen = new Set<string>();
  const states: LineVoice[] = [];
  const spoken = new Map<string, number>();
  for (const r of rows) {
    const text = trunc(r.text, 4000);
    if (!text || seen.has(r.lineId)) continue;
    seen.add(r.lineId);
    const who = voices.speaker(r.questId, r.speaker);
    const voice = voices.line(r.questId, r.lineId);
    const t = voice.file ? takeOf(game, all, voice.file, { group: trunc(r.beatTitle, 200), speaker: who.name, text, ...(voice.state === 'temporary' ? { temp: true } : {}) }) : undefined;
    if (t) out.takes.push(t);
    states.push(voice);
    if (who.character) spoken.set(who.character, (spoken.get(who.character) ?? 0) + 1);
    out.script.push(compact({ id: r.lineId, speaker: who.name, text, beat: trunc(r.beatTitle, 200), take: t?.id, voice: voice.unsearched ? undefined : voice.state, voiceNote: voice.note, voiceFix: voice.fix }) as ScriptLine);
  }
  out.links = [...spoken].map(([key, n]) => ({ kind: 'character', key, desc: `Speaks ${n} ${n === 1 ? 'line' : 'lines'}` }));
  out.said = voiceProgress(countVoices(states)).text;
  return out;
}

/** Recordings in Poof's folder for the game that no record claims (trial builds and experiments left out). */
function looseRecordings(game: FloorGame, all: readonly RegisteredMedia[]): Take[] {
  const claimed = new Set(all.map((m) => m.path));
  return areaOf(game).files.filter((f) => /\.(wav|ogg|mp3)$/i.test(f) && !claimed.has(f) && !/^(explore|media|strips)\//.test(f)).sort().slice(0, 6)
    .map((f) => takeOf(game, all, f, { name: cap(fileWords(f).replace(/^\d+ /, '')) })).filter((t): t is Take => t !== undefined);
}

function inventoryPage(ctx: L2Ctx, inv: Inventory, index: number): L2Entry {
  const { game } = ctx;
  const it = inv.items[index];
  const id = rowId.inventory(inv.id, index);
  const note = it.note ?? '';
  const art = artState(game, it);
  const all = registeredMedia(game);
  const own = [...(ctx.media.get(`${inv.id}\u0000${id}`)?.values() ?? [])].flat().filter((m) => m.media.type === 'audio')
    .map((m) => takeOf(game, all, m.path, { name: trunc(m.name, 600) })).filter((t): t is Take => t !== undefined);
  const inNote = cuesInNote(note), files = filesInNote(note);
  // Only a record that sends the reader to the folder can be left unanswered by it.
  const gaps = inNote.length || files.length || inv.kind === 'voice' ? soundGaps(game) : {};
  const named = fromNote(game, all, inNote, gaps);
  const voiced: Lines = inv.kind === 'voice' ? questLines(game, all, it.name) : { takes: [], script: [], links: [] };
  const takes: Take[] = [];
  for (const t of [...own, ...voiced.takes, ...named.takes]) if (!takes.some((x) => x.id === t.id)) takes.push(t);
  let script = voiced.script;
  for (const f of files) {
    if (script.length || path.posix.extname(f) !== '.json') continue;
    const rel = namedFile(game, f);
    if (rel) script = readScript(game, rel).map((l) => ({ ...l, speaker: game.snapshot?.production?.characters.find((c) => c.id === l.speaker)?.name ?? cap(fileWords(l.speaker)) }));
  }
  const code = codeSounds(game, files).map((c) => ({ ...c, makes: c.makes.map((m) => ({ ...m, name: displayName(m.name.charAt(0).toLowerCase() + m.name.slice(1)) })) }));
  const cast = game.snapshot?.production?.characters ?? [];
  const links = [
    ...(it.act ? [{ kind: 'questmap', key: rowId.act(it.act), desc: 'The act it belongs to' }] : []),
    ...(voiced.script.length ? voiced.links : cast.flatMap((c) => { const n = script.filter((l) => l.speaker === c.name).length; return n ? [{ kind: 'character', key: c.id, desc: `Speaks ${n} ${n === 1 ? 'line' : 'lines'}` }] : []; })),
  ];
  const why = art.why ?? (art.state === 'done' ? claimWords(it, proofReader(game)) : undefined) ?? soundWhy(it.state, note, named.cues, voiced.said ?? (script.length ? voiceProgress(countVoices(script.map(() => ({ state: 'none' as const, unsearched: gaps.notSearched ?? gaps.unread })))).text : undefined));
  const recordings = takes.length ? [] : looseRecordings(game, all);
  // What the search left open is said only where it matters: nothing of the record's own was found.
  const short = !takes.length || named.cues.some((c) => c.found === undefined);
  return {
    kind: 'audio', key: id, from: { node: inv.id, id },
    item: asItem(`audio/${id}`, {
      kind: 'audio', l1: { node: inv.id, id, name: it.name }, title: it.name, state: art.state, open: art.state === 'done' ? openOf(game, it.proof) : undefined,
      collection: { id: inv.id, label: inv.label, count: inv.items.length },
      ...(it.act ? { act: actOf(game, it.act) } : {}), ...(plainNote(note) ? { note: trunc(plainNote(note), 4000) } : {}), ...(why ? { why } : {}),
      takes, ...(gaps.notSearched ? { notSearched: gaps.notSearched } : {}), ...(gaps.unread && short ? { unread: gaps.unread } : {}), ...(some(named.cues) ? { cues: named.cues } : {}), ...(named.moments ? { moments: named.moments } : {}), ...(some(script) ? { script } : {}), ...(some(code) ? { code } : {}),
      ...(some(recordings) ? { recordings } : {}), ...(links.length ? { links } : {}),
      sources: [`GET /api/games/${game.id}/status production.inventory[${inv.id}]`, ...(note ? [`The production\u2019s note, word for word: ${trunc(note, 3000)}`] : []), ...(takes.length ? ['the sound files of the game folder'] : []),
        ...(named.cues.some((c) => c.plays?.length) ? ['the game\u2019s sound tables'] : []), ...(script.length ? ['the written lines'] : []), ...(recordings.length ? ['Poof\u2019s own folder for this game'] : [])],
    }),
  };
}

export const audioFamily: L2Family = {
  kinds: ['audio'],
  index: ({ game }) => [
    ...audioGroups(game).flatMap((g) => g.items.map((_, i) => ({ kind: 'audio' as const, key: rowId.inventory(g.id, i), from: { node: g.id, id: rowId.inventory(g.id, i) } }))),
    ...soundCatalogs(game).flatMap((c) => catalogEntities(c).map((e) => ({ kind: 'audio' as const, key: e.id, from: { node: c, id: e.id } }))),
  ],
  page: (ctx, _kind: L2Kind, key) => {
    for (const g of audioGroups(ctx.game)) {
      const i = g.items.findIndex((_, n) => rowId.inventory(g.id, n) === key);
      if (i >= 0) return inventoryPage(ctx, g, i);
    }
    for (const c of soundCatalogs(ctx.game)) if (catalogEntities(c).some((e) => e.id === key)) return catalogAudioPage(ctx.game, c, key);
    return null;
  },
};
