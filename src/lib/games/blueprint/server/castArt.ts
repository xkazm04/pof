import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { z } from 'zod';
import { artRootFor } from '@/lib/games/art/artConfig';
import { listRoundImages, readArtRound } from '@/lib/games/art/readArtRounds';
import { resolveGamesRoot } from '@/lib/games/intake/files';
import { getGame } from '@/lib/games/registry';
import { listQuestIds } from '@/lib/catalog/pipelines/contracts/contractsRead';
import { questDirRel } from '@/lib/catalog/pipelines/contracts/contractsSnapshot';
import { buildIconList, iconsForStep, safeIconName } from '@/lib/visual-gen/generated-icons';
import { etagMatches, fileEtag, GENERATED_FILE_CACHE_CONTROL } from '@/lib/visual-gen/generated-assets';
import { characterIdSchema, type CastImage } from '../cast';

export const bossRound = 'targets-2026-11-05-bosses';
const gtai = getGame('gtai');
const artRoot = (root: string) => artRootFor(gtai, { repoRoot: root });
export const bossTargetFile = (root: string) => {
  const dir = artRoot(root);
  return dir && path.join(dir, bossRound, 'BOSSES.md');
};

// Art direction coordinates from the selected sheet. Only the matching original
// plate gets a focal point. Replacement studies and unknown images stay uncropped.
const focal: Record<string, CastImage['crop']> = {
  'rivet-hero-a': [44, 19, 40], 'king-hero-a': [51, 31, 40],
  'dock-guard-concept': [27.2, 19.2, 15.6], 'don-fax-concept': [31.8, 24.8, 25.5],
  'gunsmith-concept': [29.8, 12.7, 14.1], 'nurse-concept': [22.4, 17.4, 12.1],
  'quartermaster-mertz-concept': [30.6, 12.4, 10.1], 'scientist-concept': [25.7, 16.5, 14.4],
  'lieutenant-dale-winnick': [29.2, 20.5, 25.6], 'metro-cop': [16.1, 22.8, 30],
  'sergeant-tug-mulroney': [33.3, 19.3, 25.6], 'warden-peg-dolan': [29.5, 15.9, 21.2],
  boss_finale_krump: [28.5, 19.2, 24], boss_kronk: [30, 45.5, 46],
  boss_servo: [31.5, 21.4, 28], boss_torque: [23.8, 36.2, 35.5],
  dent: [21.4, 14.3, 18.5], kerf: [25.6, 27.2, 31], ohm: [30.2, 54.1, 33],
  tonnage: [25.9, 39.7, 49.5], portrait: [49.6, 37.5, 74],
  mini_quest_turnstile: [31, 27, 34], mini_quest_scab: [34, 19, 24],
  mini_quest_hammerfall: [35, 24, 31], quest_boss_scuttler: [28, 60, 37],
  mini_act3_bucker: [37, 16, 21], mini_act3_fever: [32, 30, 39],
  mini_finale_big_brass: [36, 17, 22], mini_finale_top_brass: [31, 24, 31],
  finale_challenge_high_command: [32, 48, 64], finale_kept_root: [32, 47, 62],
};

const plates = new Map([
  ['hero', 'Hero concept'], ['assembled', 'Assembled'], ['parts', 'Parts sheet'],
  ['topdown-poses', 'Top-down poses'], ['turnaround', 'Turnaround'],
]);

export function bossCharacter(base: string) {
  return base === 'boss_finale_krump' ? 'general-krump' : base.replace(/^boss_/, '');
}

interface Folder {
  key: string;
  group: string;
  dir: string;
  round?: string;
  subject: (base: string) => { id: string | null; title: string } | null;
}

/** Enumerate the same nested project folders for discovery and media delivery.
 * The request only chooses an existing inventory key, never a path. */
function folders(root: string): Folder[] {
  const dirs: Folder[] = [{
    key: 'souls', group: 'souls', dir: path.join(root, 'games/gtai/trailer/img'),
    subject: (base) => base === 'rtai_logo'
      ? { id: null, title: 'RTAI · Logo' }
      : { id: base, title: 'Soul concept' },
  }];
  for (const id of listQuestIds(root)) {
    dirs.push({
      key: 'quest-' + id, group: id, dir: path.join(root, questDirRel(id), 'art'),
      subject: (base) => base.endsWith('-concept')
        ? { id: base.slice(0, -8), title: 'Concept turnaround' } : null,
    });
  }
  const art = artRoot(root);
  if (!art) return dirs;
  dirs.push({
    key: 'bosses', group: 'bosses', dir: path.join(art, bossRound), round: bossRound,
    subject: (base) => ({ id: bossCharacter(base), title: base.startsWith('boss_') ? 'Boss target' : 'Set piece' }),
  }, {
    key: 'prologue', group: 'prologue-cast', dir: path.join(art, 'prologue-cast'), round: 'prologue-cast',
    subject: (id) => ({ id, title: 'Prologue concept' }),
  });
  for (const sub of ['rivet', 'king', 'parts']) {
    dirs.push({
      key: 'trivet-' + sub, group: 'trivet', dir: path.join(art, 'trivet/characters', sub),
      subject(base) {
        const parts = /^(king|rivet)-(.+)-([ab])$/.exec(base);
        const title = plates.get(parts?.[2] ?? '');
        return parts?.[1] && title ? { id: parts[1], title: title + ' ' + parts[3]?.toUpperCase() } : null;
      },
    });
  }
  return dirs;
}

function inventory(folder: Folder) {
  return listRoundImages(folder.dir).images.flatMap(({ base, file, mtimeMs }) => {
    const subject = folder.subject(base);
    if (!subject || !safeIconName(path.basename(file)) || fs.realpathSync(file) !== path.resolve(file)) return [];
    return [{ ...subject, base, file, mtimeMs, key: folder.key + '~' + base }];
  });
}

const dimensions = new Map<string, { stamp: number; size: CastImage['px'] }>();
async function sizeOf(file: string, stamp: number): Promise<CastImage['px']> {
  const cached = dimensions.get(file);
  if (cached?.stamp === stamp) return cached.size;
  const info = await sharp(file).metadata();
  const size: CastImage['px'] = [info.width, info.height];
  dimensions.set(file, { stamp, size });
  return size;
}

async function characterStudies(root: string) {
  const dir = path.join(root, 'generated/icons');
  const icons = buildIconList(listRoundImages(dir).images.map(({ file, mtimeMs }) => ({
    name: path.basename(file), mtimeMs,
  })));
  const pictures: CastImage[] = [];
  for (const [step, title] of [
    ['Icon 2D Art (portrait)', 'Portrait'], ['Concept 2D Art', 'Full figure'], ['Material / Outfit', 'Outfit study'],
  ] as const) {
    for (const icon of iconsForStep(icons, 'characters', step)) {
      pictures.push({
        game: 'pof', personId: characterIdSchema.parse('char-captain-vael'), group: 'pof-characters',
        title, caption: 'Captain Vael · ' + title, file: icon.url, thumbnail: icon.url,
        source: 'generated/icons/' + icon.name, px: await sizeOf(path.join(dir, icon.name), icon.mtimeMs),
        crop: title === 'Portrait' ? focal.portrait ?? null : null,
      });
    }
  }
  return pictures;
}

export async function readCastArt(root: string, names: ReadonlyMap<string, string>) {
  const gallery = await characterStudies(root);
  for (const folder of folders(root)) {
    const round = folder.round && readArtRound(gtai, folder.round, { repoRoot: root });
    for (const item of inventory(folder)) {
      const { id, title, file, base } = item;
      if (id && !names.has(id)) continue;
      const local = '/api/games/blueprint/art?image=' + encodeURIComponent(item.key);
      const original = round && round.images.find((image) => image.image === base)?.url;
      gallery.push({
        game: 'gtai', group: folder.group, personId: id ? characterIdSchema.parse(id) : null,
        title, caption: id ? names.get(id) + ' · ' + title : title, file: original || local,
        thumbnail: local + '&thumb=1', source: path.relative(root, file).split(path.sep).join('/'),
        crop: focal[base] ?? null, px: await sizeOf(file, item.mtimeMs),
      });
    }
  }
  return gallery;
}

export function imagesFor(gallery: CastImage[], game: CastImage['game'], id: string) {
  const rank = ({ title }: CastImage) => title === 'Portrait' || title.startsWith('Hero concept') ? 0
    : title.startsWith('Turnaround') || title === 'Boss target' ? 1 : 2;
  return gallery.filter((image) => image.game === game && image.personId === id)
    .sort((a, b) => rank(a) - rank(b));
}

const query = z.object({
  image: z.string().max(512).regex(/^[\w-]+~[\w.-]+$/), thumb: z.literal('1').optional(),
});
const mime = new Map([['.png', 'image/png'], ['.jpg', 'image/jpeg'], ['.jpeg', 'image/jpeg'], ['.webp', 'image/webp']]);

export async function castMedia(req: Request) {
  const parsed = query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!parsed.success) return { status: 400, error: 'Invalid image key.' } as const;
  const { image, thumb } = parsed.data;
  const dir = folders(resolveGamesRoot()).find((f) => image.startsWith(f.key + '~'));
  const item = dir && inventory(dir).find((entry) => entry.key === image);
  if (!item) return { status: 404, error: 'No matching cast image.' } as const;
  const etag = fileEtag(fs.statSync(item.file).size, item.mtimeMs);
  const headers = { ETag: etag, 'Cache-Control': GENERATED_FILE_CACHE_CONTROL };
  if (etagMatches(req.headers.get('if-none-match'), etag)) return new Response(null, { status: 304, headers });
  const bytes = thumb
    ? await sharp(item.file).resize({ width: 640, withoutEnlargement: true }).webp().toBuffer()
    : await fs.promises.readFile(item.file);
  const type = mime.get(path.extname(item.file).toLowerCase()) ?? 'application/octet-stream';
  return new Response(new Uint8Array(bytes), {
    headers: { ...headers, 'Content-Type': thumb ? 'image/webp' : type, 'X-Content-Type-Options': 'nosniff' },
  });
}
