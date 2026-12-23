/**
 * Server-only: a catalog game's sounds (Pillars of Fortune: `music`, `ambient`) as audio pages. The takes are the sound
 * files a step's artifact names in Poof's audio store; the design (tempo, stems and the mixes they play in, the moves
 * between mixes, beds, loops and one-shots with their levels) is read from the step artifacts by shape. Steps and their
 * states come from the same L1 collection the room shows, so a row and its page agree.
 */
import path from 'node:path';
import { resolveAudioDir } from '@/lib/audio-dir';
import type { SoundDesign, Take } from '@/lib/floor/model/l2/audio';
import { dependOnFile } from '../deps';
import { compact, trunc } from '../derive';
import type { FloorGame } from '../game';
import { catalogCollection } from '../l1/catalog';
import { catalogLabel } from '@/lib/records/vocabulary';
import { stepReader } from './stepGrade';
import { arr, catalogEntities, catalogsOf, gameCatalogs, obj, stepArtifact, str } from './catalog';
import { asItem, type L2Entry } from './entry';
import { some } from './media';
import { designWords, thingWords } from './noteWords';
import { soundFacts, soundShown } from './audioMeasure';
import { rollSteps } from './rules/record';
import fs from 'node:fs';

/** The catalogs whose entities are sounds. */
export const SOUND_CATALOGS = ['music', 'ambient'] as const;
export const soundCatalogs = (game: FloorGame): string[] => { const own = gameCatalogs(game); return SOUND_CATALOGS.filter((c) => own.has(c)); };

type Rec = Record<string, unknown>;
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const words = (k: string): string => { const w = k.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').toLowerCase().trim(); return w.charAt(0).toUpperCase() + w.slice(1); };
const STORE = '/api/audio-asset?relPath=';

/** Every sound file an artifact names in Poof's audio store that is on disk. */
export function storedTakes(gameId: string, data: unknown, dir: string = resolveAudioDir()): Take[] {
  const out: Take[] = [];
  const walk = (v: unknown, outer: Rec | undefined, depth: number) => {
    if (depth > 6) return;
    if (Array.isArray(v)) { for (const x of v) walk(x, undefined, depth + 1); return; }
    const o = obj(v);
    if (!o) return;
    const rel = str(o.relPath);
    if (rel && !rel.includes('..') && !path.isAbsolute(rel) && !out.some((t) => t.id === rel)) {
      const abs = path.join(dir, rel);
      dependOnFile(abs);
      let bytes: number | undefined;
      try { bytes = fs.statSync(abs).size; } catch { bytes = undefined; }
      if (bytes !== undefined) {
        const now = soundFacts(gameId, abs), f = soundShown(now);
        const stated = num(o.durationMs) !== undefined ? Number(o.durationMs) / 1000 : undefined;
        const from = { ...outer, ...o };
        out.push(compact({
          id: rel, name: trunc(str(from.name), 200) ? words(String(from.name)) : from.loopable === true || from.loop === true ? 'Loop' : 'Take', url: `${STORE}${encodeURIComponent(rel)}`, bytes,
          ...(now.state !== 'known' && stated !== undefined ? { durationS: stated } : {}), ...f,
          origin: str(o.provider) ? 'Generated sound' : undefined, text: undefined,
        }) as Take);
      }
    }
    for (const x of Object.values(o)) if (x && typeof x === 'object') walk(x, o, depth + 1);
  };
  walk(data, undefined, 0);
  return out;
}

const sameWords = (a: string, b: string): boolean => {
  const t = (s: string) => s.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z]+/).filter((x) => x && x !== 'stem').sort().join(' ');
  return t(a) === t(b);
};

/** Stems, the mixes they play in and how loud each is there. */
function musicDesign(at: (step: string) => Rec): Pick<SoundDesign, 'layers' | 'parts' | 'moves'> & { figures: SoundDesign['figures'] } {
  const sl = obj(at('Stems & Layers').stemsLayers) ?? {};
  const layersIn = arr(sl.layers).map(obj).filter((x): x is Rec => !!x && !!str(x.id));
  const stems = arr(sl.stems).map(obj).filter((x): x is Rec => !!x && !!str(x.id));
  const label = (id: string) => trunc(str(layersIn.find((l) => l.id === id)?.label), 200) ?? words(id);
  const level = (layer: Rec, stem: string): number => {
    const v = Object.entries(obj(layer.volumeProfile) ?? {}).find(([k]) => sameWords(k, stem))?.[1];
    return Math.min(1, Math.max(0, num(v) ?? 1));
  };
  const parts = stems.map((s) => {
    const id = String(s.id);
    const inLayers = new Set(arr(s.presenceInLayers).map(String));
    const on = Object.fromEntries(layersIn.filter((l) => inLayers.has(String(l.id)) || arr(l.stemsActive).map(String).includes(id)).map((l) => [String(l.id), level(l, id)]));
    const files = arr(s.files).length;
    return compact({ id, name: trunc(str(s.name), 200) ?? words(id), note: trunc(designWords(str(s.description)), 600), facts: some([files > 1 ? `${files} variants` : '', num(s.channels) === 1 ? 'mono' : num(s.channels) === 2 ? 'stereo' : ''].filter(Boolean)), on });
  });
  const known = (v: unknown): string => {
    const raw = str(v) ?? '';
    const ids = layersIn.map((l) => String(l.id)).filter((id) => raw.includes(id));
    return ids.length === 1 ? label(ids[0]) : ids.length > 1 ? `${ids.length === layersIn.length ? 'Any mix' : ids.map(label).join(' or ')}` : trunc(raw, 80) ?? '';
  };
  const moves = Object.entries(obj(at('Transitions').transitions) ?? {}).flatMap(([k, v]) => {
    const t = obj(v);
    const from = known(t?.fromLayer);
    const to = known(t?.toLayer);
    if (!t || !from || !to) return [];
    const ms = num(t.crossfadeMs);
    return [compact({ name: words(k), from, to, bars: num(t.crossfadeBars), seconds: ms !== undefined ? ms / 1000 : undefined })];
  });
  const grid = obj(obj(at('Loop & Markers').loopMarkers)?.gridSpec) ?? {};
  const loud = obj(at('Mix & Loudness').loudness) ?? {};
  const files = stems.reduce((n, s) => n + arr(s.files).length, 0);
  const figures = [
    num(grid.bpm) !== undefined ? { label: 'Tempo', value: `${grid.bpm} BPM` } : undefined,
    str(grid.timeSignature) ? { label: 'Time', value: String(grid.timeSignature) } : undefined,
    num(grid.stemLoopMs) !== undefined ? { label: 'Loop', value: `${Number(grid.stemLoopMs) / 1000} s${num(grid.stemLoopBars) ? ` \u00b7 ${grid.stemLoopBars} bars` : ''}` } : undefined,
    num(loud.integratedLUFS) !== undefined ? { label: 'Loudness target', value: `${String(loud.integratedLUFS).replace('-', '\u2212')} LUFS` } : undefined,
    files ? { label: 'Stem files planned', value: String(files) } : undefined,
  ].filter((x): x is { label: string; value: string } => x !== undefined);
  return { figures, layers: layersIn.map((l) => compact({ id: String(l.id), name: label(String(l.id)), note: trunc(designWords(str(l.description)), 400) })), parts, moves };
}

/** A soundscape's bed, detail loops and one-shots with their level, reach and timing. */
function ambientDesign(at: (step: string) => Rec): Pick<SoundDesign, 'parts' | 'figures' | 'gaps'> {
  const l = obj(at('Layers').layers);
  if (!l) return { parts: [], figures: [] };
  const part = (group: string) => (v: unknown) => {
    const p = obj(v);
    const name = trunc(str(p?.name), 200);
    if (!p || !name) return [];
    const every = obj(p.intervalSec);
    const reach = num(obj(p.spatialisation)?.outerRadiusCm);
    return [compact({
      id: name, name, group, gainDb: num(p.gainDb), note: trunc(designWords(str(p.content)), 600),
      facts: some([
        every ? `every ${num(every.min)}\u2013${num(every.max)} s` : '',
        reach !== undefined ? `heard to ${reach / 100} m` : group === 'Bed' ? 'everywhere' : '',
        (num(p.emitterCount) ?? 0) > 1 ? `${p.emitterCount} places` : '', (num(p.variants) ?? 0) > 1 ? `${p.variants} variants` : '',
      ].filter(Boolean)),
    })];
  };
  const parts = [...[l.bed].flatMap(part('Bed')), ...arr(l.detailLoops).flatMap(part('Loops')), ...arr(l.oneShots).flatMap(part('One-shots'))];
  const target = num(obj(l.loudness)?.integratedTargetLufs);
  const night = obj(obj(obj(at('Variants & Randomization').variants)?.dayNight)?.nightVariant);
  const gaps = arr(night?.missing).map(str).filter((x): x is string => !!x).map((x) => thingWords(x).slice(0, 400));
  return {
    parts: parts as SoundDesign['parts'],
    figures: [
      ...(target !== undefined ? [{ label: 'Loudness target', value: `${String(target).replace('-', '\u2212')} LUFS` }] : []),
      ...(['Bed', 'Loops', 'One-shots'] as const).map((g) => ({ label: g === 'Bed' ? 'Beds' : g, value: String(parts.filter((p) => p.group === g).length) })),
    ],
    ...(gaps.length ? { gaps } : {}),
  };
}

export function catalogAudioPage(game: FloorGame, catalogId: string, key: string): L2Entry | null {
  const entity = catalogEntities(catalogId).find((e) => e.id === key);
  const summary = catalogsOf(game).find((c) => c.catalogId === catalogId);
  if (!entity || !summary) return null;
  const l1 = catalogCollection(game, summary, undefined);
  const row = l1?.rows.find((r) => r.id === key);
  if (!l1 || !row) return null;
  const steps = stepReader(catalogId)(key).all;
  const data = new Map<string, Rec>(steps.map((s) => [s.name, obj(stepArtifact(catalogId, key, s.name)?.data) ?? {}]));
  const at = (step: string): Rec => data.get(step) ?? {};
  const music = musicDesign(at);
  const amb = ambientDesign(at);
  const brief = trunc(designWords(str(at('Concept Brief').brief)), 4000);
  const design: SoundDesign = {
    figures: [...music.figures, ...amb.figures.filter((f) => amb.parts.length > 0 || f.label === 'Loudness target')], layers: music.layers, parts: [...music.parts, ...amb.parts], moves: music.moves,
    ...(brief ? { brief } : {}), ...(amb.gaps ? { gaps: amb.gaps } : {}),
  };
  const subtitle = trunc(designWords(row.subtitle), 600);
  const note = trunc(designWords(typeof row.description === 'string' ? row.description : undefined), 600);
  const takes: Take[] = [];
  for (const d of data.values()) for (const t of storedTakes(game.id, d)) if (!takes.some((x) => x.id === t.id)) takes.push(t);
  const label = catalogLabel(catalogId);
  const written = design.parts.length || design.brief || design.figures.length;
  return {
    kind: 'audio', key, from: { node: catalogId, id: key },
    item: asItem(`audio/${key}`, {
      kind: 'audio', l1: { node: catalogId, id: key, name: entity.name }, title: entity.name,
      state: rollSteps(steps),
      ...(subtitle ? { subtitle } : {}),
      ...(note ? { note } : {}),
      collection: { id: catalogId, label, count: l1.rows.length },
      takes, ...(written ? { design } : {}), steps,
      sources: [l1.source, ...(takes.length ? ['Poof\u2019s audio store'] : [])],
    }),
  };
}
