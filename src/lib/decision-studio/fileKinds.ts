/**
 * What a file of a Studio option is to the owner, and what the Studio's file route serves it as. Client-safe and pure:
 * the file route, the Hall's read and the agent's answer all ask here, so they cannot disagree on what opens.
 *
 * `page` runs (only for a `spike` option); `picture`, `video`, `sound`, `model` and `text` open on their own; a
 * `support` file (script, stylesheet, engine data) is read by a playable page and is not opened by itself.
 */
import { extOf, mediaKind } from '@/lib/floor/mediaKind';

export type OptionFileKind = 'picture' | 'video' | 'sound' | 'model' | 'text' | 'page' | 'support';

const PICTURES: Readonly<Record<string, string>> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.ico': 'image/x-icon',
};
const VIDEOS: Readonly<Record<string, string>> = { '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.webm': 'video/webm' };
const SOUNDS: Readonly<Record<string, string>> = { '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.m4a': 'audio/mp4', '.flac': 'audio/flac' };
const MODELS: Readonly<Record<string, string>> = {
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.fbx': 'application/octet-stream', '.obj': 'model/obj',
};
const TEXTS: Readonly<Record<string, string>> = {
  '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8', '.json': 'application/json; charset=utf-8',
};
const PAGES: Readonly<Record<string, string>> = { '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8' };
const SUPPORT: Readonly<Record<string, string>> = {
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.wasm': 'application/wasm', '.pck': 'application/octet-stream', '.data': 'application/octet-stream', '.unityweb': 'application/octet-stream',
  '.bin': 'application/octet-stream', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.otf': 'font/otf',
};

export const STUDIO_FILE_TYPES: Readonly<Record<string, string>> = { ...PICTURES, ...VIDEOS, ...SOUNDS, ...MODELS, ...TEXTS, ...PAGES, ...SUPPORT };

/** Types the route served before option folders could hold more; every other type is served only inside a round folder. */
export const ANYWHERE_TYPES: ReadonlySet<string> = new Set(['.png', '.jpg', '.jpeg', '.webp', '.gif', '.svg', '.html', '.htm', '.js', '.mjs', '.css', '.json', '.mp4', '.webm']);

export const STUDIO_FILE_MAX_BYTES = 128 * 1024 * 1024;

const KINDS: readonly (readonly [OptionFileKind, Readonly<Record<string, string>>])[] = [
  ['picture', PICTURES], ['video', VIDEOS], ['sound', SOUNDS], ['model', MODELS], ['text', TEXTS], ['page', PAGES], ['support', SUPPORT],
];

/** The kind of a file, or undefined when Poof does not serve its type. */
export function optionFileKind(file: string): OptionFileKind | undefined {
  const ext = extOf(file);
  if (ext === '.bin') return 'support';
  return KINDS.find(([, types]) => ext in types)?.[0] ?? (mediaKind(file) === 'file' ? undefined : 'support');
}

/** Folders a page keeps its own parts in: their pictures are listed after the ones made to be looked at. */
export const isAssetPath = (file: string): boolean => /(^|\/)(assets|art|frames?)\//i.test(file);

/**
 * Why a file of an option can not be shown, in the owner's words; null when it can. `bytes` undefined = not on disk.
 * `playable`: the option is a `spike`, so its page runs and reads its support files.
 */
export function unshownReason(file: string, playable: boolean, bytes: number | undefined): string | null {
  if (bytes === undefined) return 'The file is not there any more.';
  if (bytes > STUDIO_FILE_MAX_BYTES) return `It is larger than ${STUDIO_FILE_MAX_BYTES / (1024 * 1024)} MB, the most Poof opens.`;
  const kind = optionFileKind(file);
  if (!kind) return `Poof does not open ${extOf(file) || 'files without an extension'} files.`;
  if (playable) return null;
  if (kind === 'page') return 'A page only runs when the option is a playable one (kind "spike").';
  if (kind === 'support') return 'It is a part of a page and only runs inside a playable option (kind "spike").';
  return null;
}
