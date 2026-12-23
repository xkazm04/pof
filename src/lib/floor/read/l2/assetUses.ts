/**
 * Server-only: which files of the project name a picture. The search is for the file's name, and for a Unity project
 * also for the guid in the file's `.meta`, which is how a scene or prefab names it. A project is not asked which engine
 * it is: the `.meta` beside the file says so. A search that could not be done answers why; a search that found nothing
 * says which formats of the project it could not read.
 */
import fs from 'node:fs';
import type { AssetItem, AssetUse } from '@/lib/floor/model/l2/asset';
import { dependOnFile } from '../deps';
import type { FloorGame } from '../game';
import { resolveGameFile } from '../places';
import { fileWords } from './assetPictures';
import { filesNaming, notSearchable, unreadByTheSearch, type Unread } from './projectFiles';

export type Uses = Pick<AssetItem, 'uses' | 'usesState' | 'usesWhy' | 'usesById' | 'usesUnread'>;

/** What kind of project file a path is, in the words the page uses. */
export function useKind(p: string): AssetUse['kind'] {
  if (/(^|\/)(tests?|__tests__)\/|(^|\/)test_|\.test\./i.test(p)) return 'test';
  // A `scripts/` folder is where Unity and Godot keep the game's own code, so their formats are not tools for lying in one.
  if (/(^|\/)(tools?|scripts?|art_src|dev)\/|\.(py|sh|ps1|bat|mjs)$/i.test(p) && !/\.(cs|gd|unity|prefab|asset|tscn)$/i.test(p)) return 'tool';
  if (/\.(tscn|tres|html|unity|prefab|scene|collection|tmx|uxml)$/i.test(p)) return 'scene';
  if (/\.(css|scss|less|uss)$/i.test(p)) return 'style';
  return /\.(json|cfg|toml|yaml|yml|ini|xml|asset|mat|controller|overrideController|anim|inputactions|spriteatlas|preset|yy)$/i.test(p) ? 'data' : 'code';
}
const USE_ORDER: readonly AssetUse['kind'][] = ['scene', 'code', 'data', 'style', 'tool', 'test'];

const file = (p: string): string => p.split('/').pop() ?? p;

/** The guid Unity names this file by, from the `.meta` beside it. */
function unityId(game: FloorGame, rel: string): string | undefined {
  const at = resolveGameFile(game.id, rel, { gameRoot: game.root });
  if (!at.ok) return undefined;
  const meta = `${at.data.abs}.meta`;
  dependOnFile(meta);
  try { return /^guid:\s*([0-9a-f]{32})\s*$/m.exec(fs.readFileSync(meta, 'utf8'))?.[1]; } catch { return undefined; }
}

function unreadWords(unread: Unread): string | undefined {
  if (!unread.length) return undefined;
  const list = unread.slice(0, 4).map((u) => `${u.n} .${u.ext}`).join(', ');
  return `The search could not read ${list}${unread.length > 4 ? ' and other' : ''} ${unread.length === 1 && unread[0].n === 1 ? 'file' : 'files'}, which may name it.`;
}

/** `all`: every picture of the collection, searched in one go so the next page has its answer. */
export function filesUsing(game: FloorGame, own: string, all: readonly string[]): Uses {
  const why = notSearchable(game.root);
  if (why || !game.root) return { usesState: 'cannot', usesWhy: why };
  const ids = new Map([...new Set([own, ...all])].map((p) => [p, unityId(game, p)] as const));
  const search = filesNaming(game.id, game.root, [...all.map(file), file(own), ...[...ids.values()].filter((x): x is string => !!x)]);
  if (!search) return {};
  if (search.state === 'measuring') return { usesState: 'measuring' };
  if (search.state === 'cannot') return { usesState: 'cannot', usesWhy: 'Git could not finish searching the files.' };
  const id = ids.get(own);
  const files = [...new Set([...(search.value.get(file(own)) ?? []), ...(id ? search.value.get(id) ?? [] : [])])].filter((p) => p !== own);
  const byId = id ? { usesById: true } : {};
  if (!files.length) {
    const unread = unreadByTheSearch(game.id, game.root);
    if (unread?.state === 'measuring') return { usesState: 'measuring' };
    const said = unread?.state === 'known' ? unreadWords(unread.value) : 'Poof could not tell which files the search left out.';
    return { uses: [], ...byId, ...(said ? { usesUnread: said } : {}) };
  }
  const words = (p: string) => { const w = fileWords(p).replace(/\./g, ' '); return w.charAt(0).toUpperCase() + w.slice(1); };
  // Two files of one name are told apart by their folder.
  const twice = (p: string) => files.filter((x) => words(x) === words(p)).length > 1;
  const folder = (p: string) => p.split('/').slice(0, -1).pop();
  return { ...byId, uses: files.map((p): AssetUse => ({ name: twice(p) && folder(p) ? `${words(p)} (${folder(p)})` : words(p), kind: useKind(p), path: p }))
    .sort((a, b) => USE_ORDER.indexOf(a.kind) - USE_ORDER.indexOf(b.kind) || a.name.localeCompare(b.name)).slice(0, 40) };
}
