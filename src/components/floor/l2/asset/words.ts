/** Words and numbers of the asset page. */
import type { AssetItem, AssetUse, Picture } from '@/lib/floor/model/l2/asset';
import { normalizeState } from '@/lib/floor/states';

export const pixels = (p: Picture): string | undefined => (p.w && p.h ? `${p.w} \u00d7 ${p.h}` : undefined);

export const USE_WORD: Readonly<Record<AssetUse['kind'], string>> = { scene: 'Scene', code: 'Game code', data: 'Data table', style: 'Style sheet', tool: 'Tool', test: 'Test' };

/** A search that found nothing: what was looked for, and what was not read. Never "unused". */
export function noUse(item: Pick<AssetItem, 'usesById' | 'usesUnread'>): string {
  const what = item.usesById ? 'this file name or its Unity id' : 'this file name';
  const first = item.usesUnread ? `No text file of the project writes ${what} out. ${item.usesUnread}` : `No project file writes ${what} out.`;
  return `${first} The game may build the name while it runs, so this does not prove the picture is unused.`;
}

/** `2026-12-20` as "20 Dec 2026"; anything else as written. */
export function dayWords(iso: string | undefined): string | undefined {
  const m = iso ? /^(\d{4})-(\d{2})-(\d{2})/.exec(iso) : null;
  if (!m) return iso;
  return `${Number(m[3])} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][Number(m[2]) - 1]} ${m[1]}`;
}

/** Why a check reads as it does; the measured one is explained in the heading. A check nothing measures says so, and what the project files show instead. */
export function checkReason(item: AssetItem, c: AssetItem['checks'][number]): string | undefined {
  if (c.measured) return undefined;
  if (/engine/i.test(c.label) && item.uses?.length) return `Nobody has confirmed it on screen. ${item.uses.length} project ${item.uses.length === 1 ? 'file names' : 'files name'} this picture.`;
  return 'Nothing measures this yet.';
}

/** The scale that fits a picture in a box: whole steps when it enlarges, so pixels stay square; never above 8. */
export function fitScale(w: number, h: number, boxW: number, boxH: number): number {
  if (w <= 0 || h <= 0 || boxW <= 0 || boxH <= 0) return 1;
  const s = Math.min(boxW / w, boxH / h);
  return s >= 1 ? Math.min(8, Math.floor(s)) : s;
}

export const ZOOMS = [0.1, 0.25, 0.5, 1, 2, 3, 4, 6, 8, 12, 16] as const;

/** The next zoom step above or below a scale. */
export function stepZoom(scale: number, dir: 1 | -1): number {
  const list = dir > 0 ? ZOOMS.find((z) => z > scale * 1.02) : [...ZOOMS].reverse().find((z) => z < scale * 0.98);
  return list ?? (dir > 0 ? ZOOMS[ZOOMS.length - 1] : ZOOMS[0]);
}

export const percent = (scale: number): string => `${scale < 0.1 ? (scale * 100).toFixed(1) : Math.round(scale * 100)}%`;

/** What stands where the picture would, when there is none: a title and why, never more than the record's state says. */
export function absence(item: Pick<AssetItem, 'state' | 'named'>): { title: string; text: string } {
  const state = normalizeState(item.state), filed = 'No picture is filed';
  if (item.named) return { title: state === 'done' ? filed : 'No picture yet', text: 'The production names a picture that is no longer in the game folder, and Poof kept no copy of it.' };
  if (state === 'done') return { title: filed, text: 'The production calls it done, but names no picture to show here.' };
  if (state === 'reported') return { title: filed, text: 'The production reports it done, but names no picture to show here.' };
  if (state === 'partial') return { title: filed, text: 'The production calls it partly done, but names no picture to show here.' };
  if (state === 'unknown') return { title: filed, text: 'Nothing says whether it was made.' };
  if (state === 'n/a') return { title: 'No picture', text: 'It is not needed in this game.' };
  return { title: 'No picture yet', text: 'The production lists it as work still to do.' };
}
