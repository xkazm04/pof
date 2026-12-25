import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * `poof_status_guide { topic: "assets" }`: the scripts an agent makes and checks assets with. The list is not repeated
 * here: it is `docs/agents/asset-tools.md`, read on each call, so the guide and the document can not drift apart.
 */

/** Poof's folder, found from this file's own place: `tools/pof-mcp/dist/tools/` is four folders down. */
export const POOF_ROOT = fileURLToPath(new URL('../../../../', import.meta.url));

export const ASSET_DOC = 'docs/agents/asset-tools.md';

export function assetGuide(root: string = POOF_ROOT): string {
  let doc: string;
  try {
    doc = readFileSync(join(root, ASSET_DOC), 'utf8').split('\r\n').join('\n');
  } catch {
    return `The asset scripts are listed in \`${ASSET_DOC}\` in Poof's folder. This server runs from \`${root}\`, which does not hold that file: ask the owner where Poof is.`;
  }
  return `Poof's folder on this computer: \`${root}\`. The script paths below are inside it: run a script by its full path, from any folder.\n\n${doc}`;
}
