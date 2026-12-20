/**
 * The mannequin's commands of the generator's command line (main.ts): the paintable template, the costume validator,
 * installing a painted costume, the placeholder costume and the turnaround picture. Each returns an exit code (0 ok,
 * 1 refused, 2 bad arguments).
 */
import { copyFile, readFile, writeFile, mkdir } from 'node:fs/promises';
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

/**
 * `costume-install --asset mannequin --art <png> --id <slug> --generated-by <who> --prompt <text> [--date YYYY-MM-DD] [--out <dir>]`:
 * validates the artwork and, when it passes, copies its bytes to `<dir>/<id>.png` (default the committed costumes folder)
 * with `<id>.json` beside it (its sha256, the committed template-parts.png's sha256, who made it, the prompt, the date).
 */
export async function installCommand(list: string[], out: CliOut): Promise<number> {
  const a = args(list, ['asset', 'art', 'id', 'generated-by', 'prompt', 'date', 'out'], out, 'costume-install');
  if (!a || !assetOk(a, out, 'costume-install')) return 2;
  if (!a.art || !a.id || !a['generated-by'] || a.prompt === undefined) {
    out.error('costume-install needs --art <png>, --id <slug>, --generated-by <who> and --prompt <text>');
    return 2;
  }
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(a.id)) {
    out.error(`costume-install: --id ${a.id} is not a slug (lower case letters, digits and single hyphens)`);
    return 2;
  }
  const date = a.date ?? new Date().toISOString().slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    out.error(`costume-install: --date ${date} is not YYYY-MM-DD`);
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
  if (!verdict.ok) {
    for (const p of verdict.problems) out.error(p);
    return 1;
  }
  const dir = a.out ?? COSTUMES_DIR;
  await mkdir(dir, { recursive: true });
  const meta = {
    id: a.id, sha256: sha256Hex(bytes), generatedBy: a['generated-by'], prompt: a.prompt,
    templateSha256: sha256Hex(new Uint8Array(await readFile(join(MANNEQUIN_DIR, 'template-parts.png')))), date,
  };
  await copyFile(a.art, join(dir, `${a.id}.png`));
  await writeFile(join(dir, `${a.id}.json`), `${JSON.stringify(meta, null, 2)}\n`);
  out.log(`installed ${a.id} (sha256 ${meta.sha256}) into ${dir}; name it in a recipe's figure.costume and cook`);
  return 0;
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
