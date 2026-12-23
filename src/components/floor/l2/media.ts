/**
 * How the Desk names and groups the media a record carries (prototype `detail.js` `basis`, `pictures`, `gif`;
 * `surface.js` `compact`). Every label is read from the media item's own fields (type, kind, basis, from, path, timing),
 * never from the game's id: a provenance label says where a picture came from, so a generated or derived picture is
 * never presented as the game's own art.
 */
import type { MediaItem, Stage } from '@/lib/floor/types';

/** Media facts computed at ingest (never probed in the browser): frame times and the frame strip, audio peaks. */
export interface MediaFacts {
  /** Per-frame durations, ms. */
  frameMs?: number[];
  /** A vertical strip holding every frame, top to bottom (URL). */
  strip?: string;
  durationS?: number;
  /** 0-100, one per bar. */
  peaks?: number[];
}
export type MediaFactsLookup = (path: string) => MediaFacts | undefined;

export const isGif = (m: MediaItem): boolean => m.type === 'gif';
export const isConcept = (m: MediaItem): boolean => !!m.concept || m.kind === 'concept';
/** A clip cut from a recording of the running game, rather than assembled from its sprite cells. */
const fromCapture = (m: MediaItem): boolean => /(^~\/\.pof\/games\/|\/explore\/|capture)/i.test(m.from);

/** A voice read for casting, not a line of the game: kept among the previews, or named a cast voice. */
export const isCasting = (m: MediaItem): boolean => m.type === 'audio' && (/\/previews\//.test(m.from) || /^cast voice|casting/i.test(m.label));

/** The provenance label of a picture, clip or recording. `group`: the stage's evidence covers a group sheet. */
export function basis(m: MediaItem, opts: { short?: boolean; group?: boolean } = {}): string {
  const { short } = opts;
  if (isGif(m)) {
    const base = fromCapture(m) ? (short ? 'Capture cut' : 'Cut from the game\u2019s capture') : (short ? 'Sprite cells' : 'Built from the game\u2019s sprite cells');
    return base + (m.timing && /illustrative/i.test(m.timing) ? ' · illustrative timing' : '');
  }
  if (m.type === 'model') return isConcept(m) ? 'Concept model' : '3D model';
  if (m.type === 'video') return isConcept(m) ? 'Concept video' : fromCapture(m) ? 'Game capture' : 'Video';
  if (m.type === 'audio') return m.temp ? 'TEMP · In-game line' : isCasting(m) ? 'Casting preview' : 'Recorded line';
  if (isConcept(m)) return opts.group || /shared (by|with)/i.test(m.label) ? 'Group concept' : 'Concept art';
  if (m.basis === 'derived') return 'Derived · sheet cell';
  if (m.kind === 'map' || m.from.includes('zone_map')) return 'Zone map';
  if (m.kind === 'pipeline' || /^pof\//.test(m.from)) return /mesh|3D/i.test(m.label) ? 'Pipeline render' : 'Pipeline output';
  if (m.from.includes('engine_')) return 'In-engine shader study';
  if (/\/graphics\/current|\/zone\//.test(m.path)) return 'Game capture';
  return 'Game file';
}

/** A media label shortened for a caption (the prototype's `compact`). */
export function compact(label: string): string {
  return label
    // Notes to the maker in brackets (file names, dates, table names) are evidence, not a caption: Sources has them.
    .replace(/ ?\((?=[^)]*(?:_\w|\bL1\b|snapshot|\d{4}-\d\d-\d\d|\bround|\.png|\bcell \d))[^)]*\)/g, '')
    .replace(/^(.*look target) \w+_\w+$/, '$1').replace(/^In-game (?:card \/ sprite|picture)$/, 'In-game picture').replace(/^In-game line [\w-]+$/, 'In-game line')
    .replace(/^Cast voice "(?:R[\d\u00b7.]+ )?([^"]+)"$/, '$1')
    .replace(/^Impact on /, '').replace(/ \([\w_]+\.png\)/, '').replace(/ \((casting round |p70 play view).*/, '')
    .replace(/^Hit reactions across /, 'Roster · ').replace(/ \(one drawn.*/, '').replace(/^Cast voice /, '')
    .replace(/^In-game line /, '').replace(/^Rivet holding it, /, '').replace(/^Weapon concept sheet .*/, 'Shared weapon sheet')
    // An id used as a name (`patrol_cop strike`) reads as words.
    .replace(/^[a-z]+(?:_[a-z]+)+\b/, (id) => id.replace(/_/g, ' '));
}

/** Bytes as a person reads them ("512 B", "31 KB", "1.4 MB"): the one way the Desk writes a size. */
export function fileSize(bytes: number): string {
  if (bytes < 1000) return `${bytes} B`;
  return bytes < 999_500 ? `${Math.round(bytes / 1000)} KB` : `${(bytes / 1_000_000).toFixed(1)} MB`;
}

export const cap = (t: string): string => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);

/**
 * The pictures of a stage, each shown once: identical staged images (same source, bytes and size) collapse into one
 * thumbnail; the stage-specific copy wins over the L1 picture. Sources keeps every reference.
 */
export function pictures(owner: { media?: MediaItem[] }): MediaItem[] {
  const out: MediaItem[] = [];
  for (const m of owner.media ?? []) {
    const i = out.findIndex((x) => m.type === 'image' && m.from && m.from === x.from && x.bytes === m.bytes && x.w === m.w && x.h === m.h);
    if (i < 0) out.push(m);
    else if (/L1 picture/.test(out[i].label) && !m.concept) out[i] = m;
  }
  return out;
}

/** The short stage names of the Proof Sheet, by stage key; a key it does not know keeps the data's label. */
const STAGE_NAMES: Readonly<Record<string, string>> = {
  lore: 'Lore', concept: 'Concept', ingame: 'In game', animation: 'Motion', voice: 'Voice', stats: 'Stats', equipped: 'Equipped', attack: 'Attack', impact: 'Impact',
};
export function stageName(t: Stage, kind: string): string {
  if (t.key === 'ingame' && t.label === 'Icon') return 'Icon';
  if (kind === 'spell' && t.key === 'attack') return 'Cast';
  return STAGE_NAMES[t.key] ?? t.label;
}

/** Frame facts as the clip player wants them, or nothing when ingest recorded none. */
export function clipFacts(m: MediaItem, facts: MediaFactsLookup | undefined): { frameMs?: number[]; strip?: { src: string; count: number } } {
  const f = facts?.(m.path);
  const frameMs = f?.frameMs ?? (Array.isArray(m.frames) ? m.frames : undefined);
  const count = frameMs?.length ?? (typeof m.frames === 'number' ? m.frames : 0);
  return { frameMs, strip: f?.strip && count ? { src: f.strip, count } : undefined };
}
