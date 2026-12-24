/**
 * Server-only: what an option of a round holds, as the owner can open it. The Hall's read, the single-option route and
 * the answer to the agent's `addRound` all come through here, so a file is shown or named with its reason, never
 * dropped in silence.
 */
import fs from 'node:fs';
import path from 'node:path';
import { dependOnFile } from '@/lib/floor/read/deps';
import { isAssetPath, optionFileKind, unshownReason, type OptionFileKind } from './fileKinds';
import { studioFileUrl } from './urls';

export type ShownKind = Exclude<OptionFileKind, 'page' | 'support'>;
export interface OptionFile { name: string; path: string; url: string; kind: ShownKind; bytes: number }
export interface Unshown { name: string; why: string }
export interface OptionFiles { shown: OptionFile[]; unshown: Unshown[]; entry?: string }

export interface OptionWhere { gameId: string; explorationId: string; roundId: string; kind: string; root: string }

/** The page a playable option starts at: its `index.html`, else its first page. */
export const entryFileOf = (files: readonly string[]): string | undefined =>
  files.find((f) => /(^|\/)index\.html?$/i.test(f)) ?? files.find((f) => /\.html?$/i.test(f));

const sizeOf = (at: string): number | undefined => {
  dependOnFile(at);
  try {
    const s = fs.statSync(at);
    return s.isFile() ? s.size : undefined;
  } catch {
    return undefined;
  }
};

/** Files made to be looked at first (in their stored order), the parts a page keeps in asset folders after them. */
export function optionFiles(where: OptionWhere, files: readonly string[]): OptionFiles {
  const playable = where.kind === 'spike';
  const out: OptionFiles = { shown: [], unshown: [] };
  const own: OptionFile[] = [], assets: OptionFile[] = [];
  const entry = playable ? entryFileOf(files) : undefined;
  for (const f of files) {
    const kind = optionFileKind(f);
    // A page reads its own parts: they are not files to open, but a missing one is still said.
    const part = playable && (kind === 'page' || kind === 'support');
    const bytes = sizeOf(path.join(where.root, where.explorationId, where.roundId, f));
    const why = unshownReason(f, playable, bytes);
    if (why) { out.unshown.push({ name: f, why }); continue; }
    const url = studioFileUrl(where.gameId, where.explorationId, where.roundId, f);
    if (f === entry) out.entry = `${url}?play=1`;
    if (part || !kind || kind === 'page' || kind === 'support') continue;
    (isAssetPath(f) ? assets : own).push({ name: f, path: `${where.explorationId}/${where.roundId}/${f}`, url, kind, bytes: bytes as number });
  }
  out.shown = [...own, ...assets];
  return out;
}

export interface NotShown { option: string; file: string; why: string }

/** What the owner will not be able to open in a round, for the agent that just added it. */
export function notShownIn(
  root: string, gameId: string, explorationId: string,
  round: { id: string; variants: readonly { label: string; kind: string; files?: readonly string[] }[] },
): NotShown[] {
  return round.variants.flatMap((v) => optionFiles({ gameId, explorationId, roundId: round.id, kind: v.kind, root }, v.files ?? [])
    .unshown.map((u) => ({ option: v.label, file: u.name, why: u.why })));
}
