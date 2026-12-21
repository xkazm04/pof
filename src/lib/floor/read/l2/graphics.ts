/**
 * The game-level graphics page (key `_game`; prototype `graphics`): the current in-game set, the art style, graphics
 * settings comparisons and graphical alternatives.
 *
 * Sources: the game's own theme (`pof.theme.json` in the game root, `pof.theme/1`: its label, token overrides and
 * symbol art set) and the registered media of the game-level record (`importAssets` media with
 * `for: { node: 'graphics', id: 'game', stage: '<section>[.<id>]' }`, sections `current`, `artStyle`, `settings`,
 * `alternatives`). A game with neither still answers: the
 * page says there is no picture yet and what would appear, and the rooms offer no door to it (`directory.ts`).
 */
import path from 'node:path';
import { PofThemeSchema, type PofTheme } from '@pof-std/contracts';
import type { MediaItem } from '@/lib/floor/types';
import { parseWith, readJsonFile } from '@/lib/floor/door';
import { compact } from '../derive';
import type { FloorGame } from '../game';
import { asItem, type L2Ctx, type L2Entry } from './entry';
import { mediaItems, type RegisteredMedia } from './media';
import { registeredMedia } from './media';

export const GRAPHICS_KEY = '_game';
/** The `for` a game-level graphics file is registered under (`_game` is not a valid registered id). */
export const GRAPHICS_FOR = { node: 'graphics', id: 'game' } as const;

/** The game's `pof.theme.json`, or undefined (absent or not a valid `pof.theme/1`). */
export function readTheme(game: FloorGame): PofTheme | undefined {
  if (!game.root) return undefined;
  const raw = readJsonFile(path.join(game.root, 'pof.theme.json'));
  if (!raw.ok) return undefined;
  const t = parseWith(PofThemeSchema, raw.data);
  return t.ok ? t.data : undefined;
}

type Section = 'current' | 'artStyle' | 'settings' | 'alternatives';
const SECTIONS: readonly Section[] = ['current', 'artStyle', 'settings', 'alternatives'];

function bySection(game: FloorGame, all: readonly RegisteredMedia[]): Record<Section, { group?: string; item: MediaItem }[]> {
  const out: Record<Section, { group?: string; item: MediaItem }[]> = { current: [], artStyle: [], settings: [], alternatives: [] };
  for (const m of all) {
    const f = m.media.for;
    if (!f || f.node !== GRAPHICS_FOR.node || f.id !== GRAPHICS_FOR.id) continue;
    const [head, ...rest] = (f.stage ?? 'current').split('.');
    const section: Section = (SECTIONS as readonly string[]).includes(head) ? (head as Section) : 'current';
    const item = mediaItems(game, [m])[0];
    if (item) out[section].push(compact({ group: rest.join('.') || undefined, item }));
  }
  return out;
}

const groups = (list: { group?: string; item: MediaItem }[]) => {
  const g: Record<string, MediaItem[]> = {};
  for (const x of list) (g[x.group ?? 'all'] ??= []).push(x.item);
  return Object.entries(g).map(([id, media]) => ({ id, media }));
};

export function graphicsPages(ctx: L2Ctx): L2Entry[] {
  const theme = readTheme(ctx.game);
  const sec = bySection(ctx.game, registeredMedia(ctx.game));
  const item = asItem('graphics', {
    kind: 'graphics',
    l1Note: 'Game-level entry ("_game"): no L1 row holds a game\'s whole look.',
    current: compact({
      items: sec.current.map((x) => x.item),
      note: sec.current.length ? undefined : 'No in-game frames are registered for the game-level graphics record.',
      source: 'registered media (for graphics/game, section current)',
    }),
    artStyle: compact({
      label: theme?.label,
      themeTokens: theme ? Object.keys(theme.tokens).length : undefined,
      artSet: theme?.art ? { set: theme.art.set, keys: theme.art.keys.length, dir: theme.art.dir } : undefined,
      media: sec.artStyle.length ? sec.artStyle.map((x) => x.item) : undefined,
      note: theme ? undefined : 'This game brings no look of its own for Poof, so Poof shows it in the standard one.',
      source: theme ? 'pof.theme.json in the game root (pof.theme/1)' : 'none',
    }),
    settings: compact({
      items: groups(sec.settings),
      note: sec.settings.length ? undefined : 'No graphics settings with captured frames are registered: no settings comparison can be shown.',
    }),
    alternatives: compact({
      items: groups(sec.alternatives),
      note: sec.alternatives.length ? 'Alternatives are concept images unless labelled in-engine.' : 'No graphical alternatives are registered.',
    }),
  });
  return [{ kind: 'graphics', key: GRAPHICS_KEY, item }];
}
