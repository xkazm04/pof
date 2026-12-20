/**
 * The cook's costume stage (Task 11 rulings 9 and 10): a costume named by the recipe is read from its versioned source
 * files (`<costumes>/<id>.png` and `<id>.json`, mannequinTemplate.ts `CostumeMeta`) and refused, as a `costume` gate
 * with the costume's id as subject, when a file cannot be read, the costume is not a PNG or cannot be decoded, the
 * file's sha256 is not the one its JSON records, the JSON's `templateSha256` is not the sha256 of the committed
 * `template-parts.png`'s pixels (it was painted against another template), or `validateCostume` names a problem. A costume that passes is padded (`padIslands`): the texture the
 * cook encodes.
 */
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { costumeTemplate, decodePng, isPng, padIslands, validateCostume, type CostumeTemplate, type GateLog, type RawImage } from '@pof-std/engine-cook';
import { mannequinPaintAsset, sha256Hex, templatePixelsSha256, type CostumeMeta } from './mannequinTemplate.ts';

export interface LoadedCostume {
  meta: CostumeMeta;
  /** The padded texture. */
  image: RawImage;
}

let template: CostumeTemplate | undefined;

export async function loadCostume(id: string, roots: { costumes: string; template: string }, log: GateLog): Promise<LoadedCostume | undefined> {
  const refuse = (detail: string): undefined => {
    log.add({ gate: 'costume', state: 'refuse', subject: id, detail });
    return undefined;
  };
  let png: Uint8Array, meta: CostumeMeta, templateSha: string;
  try {
    png = new Uint8Array(await readFile(join(roots.costumes, `${id}.png`)));
    meta = JSON.parse(await readFile(join(roots.costumes, `${id}.json`), 'utf8')) as CostumeMeta;
    templateSha = await templatePixelsSha256(roots.template);
  } catch (e) {
    return refuse(`cannot read the costume or the template: ${(e as Error).message}`);
  }
  if (!isPng(png)) return refuse(`${id}.png is not a PNG (no PNG signature)`);
  if (meta.id !== id) return refuse(`${id}.json names the costume ${meta.id}`);
  const sha = sha256Hex(png);
  if (meta.sha256 !== sha) return refuse(`${id}.png has sha256 ${sha}, its JSON records ${meta.sha256}`);
  if (meta.templateSha256 !== templateSha) return refuse(`painted against the template ${meta.templateSha256}, the committed template-parts.png's pixels are ${templateSha}`);
  template ??= costumeTemplate(mannequinPaintAsset());
  let art: RawImage;
  try {
    art = await decodePng(png);
  } catch (e) {
    return refuse((e as Error).message);
  }
  const verdict = validateCostume(art, template);
  if (!verdict.ok) return refuse(verdict.problems.join('; '));
  return { meta, image: padIslands(art, template) };
}
