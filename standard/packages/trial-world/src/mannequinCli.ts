/**
 * The mannequin's commands of the generator's command line (main.ts): the paintable template, the costume validator,
 * the placeholder costume and the turnaround picture. Each returns an exit code (0 ok, 1 refused, 2 bad arguments).
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { costumeTemplate, decodePng, encodePng, templateImages, validateCostume, writeTemplate } from '@pof-std/engine-cook';
import type { CliOut } from './main.ts';
import { mannequin } from './mannequin.ts';
import { COSTUMES_DIR, drawTurnaround, MANNEQUIN_ASSET, MANNEQUIN_DIR, mannequinPaintAsset, placeholderCostume, sha256Hex, writeCostume } from './mannequinTemplate.ts';

/** The placeholder's metadata date: the day it was first made by code. */
export const PLACEHOLDER_DATE = '2026-12-20';

function args(list: string[], known: string[], out: CliOut, command: string): Record<string, string> | undefined {
  const got: Record<string, string> = {};
  for (let i = 0; i < list.length; i++) {
    const k = list[i].replace(/^--/, '');
    if (!list[i].startsWith('--') || !known.includes(k) || i + 1 >= list.length) {
      out.error(`${command}: unknown or incomplete argument ${list[i]}`);
      return undefined;
    }
    got[k] = list[++i];
  }
  return got;
}

function assetOk(a: Record<string, string>, out: CliOut, command: string): boolean {
  if (a.asset === MANNEQUIN_ASSET) return true;
  out.error(`${command} needs --asset ${MANNEQUIN_ASSET} (the only paintable asset), got ${a.asset ?? 'nothing'}`);
  return false;
}

/** `template --asset mannequin --out <dir>`: the six template images and the parts table. */
export async function templateCommand(list: string[], out: CliOut): Promise<number> {
  const a = args(list, ['asset', 'out'], out, 'template');
  if (!a || !assetOk(a, out, 'template')) return 2;
  if (!a.out) {
    out.error('template needs --out <dir>');
    return 2;
  }
  const t = templateImages(mannequinPaintAsset());
  for (const p of await writeTemplate(a.out, t)) out.log(`wrote ${p}`);
  const fig = mannequin();
  const tris = fig.segments.reduce((n, s) => n + s.indices.length / 3, 0);
  out.log(`${fig.segments.length} segments, ${tris} triangles; ${fig.islands.length} islands at ${fig.scale.toFixed(1)} px per metre (the face ${(fig.scale * 1.5).toFixed(1)})`);
  for (const [k, i] of fig.islands.entries()) {
    const [x0, y0, x1, y1] = i.rect;
    out.log(`island ${i.name} (${i.part}): ${x1 - x0} x ${y1 - y0} px at ${x0},${y0}; ${t.parts.islands[k].pixels} pixels; ${i.density.toFixed(1)} px per metre`);
  }
  return 0;
}

/** `validate-costume --asset mannequin --art <png>`: pass, or the named problems. */
export async function validateCostumeCommand(list: string[], out: CliOut): Promise<number> {
  const a = args(list, ['asset', 'art'], out, 'validate-costume');
  if (!a || !assetOk(a, out, 'validate-costume')) return 2;
  if (!a.art) {
    out.error('validate-costume needs --art <png>');
    return 2;
  }
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await readFile(a.art));
  } catch {
    out.error(`cannot read ${a.art}`);
    return 2;
  }
  const verdict = validateCostume(await decodePng(bytes), costumeTemplate(mannequinPaintAsset()));
  out.log(`${a.art}: sha256 ${sha256Hex(bytes)}`);
  if (verdict.ok) {
    out.log('pass');
    return 0;
  }
  for (const p of verdict.problems) out.error(p);
  return 1;
}

/** `costume-placeholder --asset mannequin [--out <dir>]`: the code-made costume, into the committed costumes folder by default. */
export async function placeholderCommand(list: string[], out: CliOut): Promise<number> {
  const a = args(list, ['asset', 'out'], out, 'costume-placeholder');
  if (!a || !assetOk(a, out, 'costume-placeholder')) return 2;
  const templateSha256 = sha256Hex(new Uint8Array(await readFile(join(MANNEQUIN_DIR, 'template-parts.png'))));
  const meta = await writeCostume(a.out ?? COSTUMES_DIR, 'placeholder', placeholderCostume(), {
    generatedBy: 'placeholder',
    prompt: 'none: each island filled by code with a flat colour for its part and a 2 px darker edge (mannequinTemplate.ts PLACEHOLDER_COLOURS)',
    templateSha256,
    date: PLACEHOLDER_DATE,
  });
  out.log(`wrote placeholder (sha256 ${meta.sha256}) against template-parts.png ${templateSha256}`);
  return 0;
}

/** `turnaround --asset mannequin --art <png> --out <png>`: both poses from three sides with the costume applied. */
export async function turnaroundCommand(list: string[], out: CliOut): Promise<number> {
  const a = args(list, ['asset', 'art', 'out'], out, 'turnaround');
  if (!a || !assetOk(a, out, 'turnaround')) return 2;
  if (!a.art || !a.out) {
    out.error('turnaround needs --art <png> and --out <png>');
    return 2;
  }
  const img = drawTurnaround(await decodePng(new Uint8Array(await readFile(a.art))));
  await mkdir(dirname(a.out), { recursive: true });
  await writeFile(a.out, await encodePng(img));
  out.log(`wrote ${a.out}`);
  return 0;
}
