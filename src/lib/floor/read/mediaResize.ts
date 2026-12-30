/**
 * Server-only: small WebP copies of the game's stills for thumbnails (`media.ts`, `?w=`), and the still of a video
 * (`./videoStill`). A 4 MB sheet drawn at 48 px is sent as a few KB. Copies live in memory only, keyed by the file's time and size, so a repainted picture is never
 * served from an old copy and nothing is written into the game. One conversion per copy however many requests wait.
 */
import sharp from 'sharp';

/** The copies held, in bytes; the least recently used go first. */
const MAX_BYTES = 48 * 1024 * 1024;
const QUALITY = 80;

const held = new Map<string, Buffer | null>();
const making = new Map<string, Promise<Buffer | null>>();
let bytes = 0;

function keep(key: string, b: Buffer | null): void {
  held.set(key, b);
  bytes += b?.length ?? 0;
  for (const [k, x] of held) {
    if (bytes <= MAX_BYTES || k === key) break;
    held.delete(k);
    bytes -= x?.length ?? 0;
  }
}

async function make(abs: string, width: number): Promise<Buffer | null> {
  try {
    const img = sharp(abs);
    const m = await img.metadata();
    const orientedWidth = m.autoOrient.width;
    // An animated WebP would lose its frames; a picture already this narrow gains nothing.
    if ((m.pages ?? 1) > 1 || orientedWidth <= width) return null;
    return await img.rotate().resize({ width }).webp({ quality: QUALITY, effort: 2 }).toBuffer();
  } catch {
    return null; // not decodable here: the file itself is served
  }
}

/** The picture at `width` (`by`: how it is made), or undefined when there is none: a small picture is then served as it is. */
export async function resized(abs: string, stamp: string, width: number, by: (abs: string, width: number) => Promise<Buffer | null> = make): Promise<Buffer | undefined> {
  const key = `${abs}\u0000${stamp}\u0000${width}`;
  const hit = held.get(key);
  if (hit !== undefined) { held.delete(key); held.set(key, hit); return hit ?? undefined; }
  const run = making.get(key) ?? by(abs, width).then((b) => { keep(key, b); return b; }).finally(() => making.delete(key));
  making.set(key, run);
  return (await run) ?? undefined;
}
