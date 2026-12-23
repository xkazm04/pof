/**
 * What a file of a game is to a person who looks at it, by its extension: a picture, a sound, a video, a 3D model, or
 * a file Poof can only name. The one table behind the media route, the readers and the pages; client-safe.
 */
export type MediaKind = 'picture' | 'sound' | 'video' | 'model' | 'file';

const MB = 1024 * 1024;

/** Extension -> what it is and the type it is served with. `.bin` is only the second half of a `.gltf` model. */
const TYPES: Readonly<Record<string, readonly [MediaKind, string]>> = {
  '.png': ['picture', 'image/png'], '.jpg': ['picture', 'image/jpeg'], '.jpeg': ['picture', 'image/jpeg'], '.webp': ['picture', 'image/webp'], '.gif': ['picture', 'image/gif'],
  '.mp3': ['sound', 'audio/mpeg'], '.ogg': ['sound', 'audio/ogg'], '.wav': ['sound', 'audio/wav'],
  '.mp4': ['video', 'video/mp4'], '.m4v': ['video', 'video/mp4'], '.webm': ['video', 'video/webm'],
  '.glb': ['model', 'model/gltf-binary'], '.gltf': ['model', 'model/gltf+json'], '.fbx': ['model', 'application/octet-stream'], '.obj': ['model', 'model/obj'],
  '.bin': ['file', 'application/octet-stream'],
};

/** The largest file of each kind the route serves. A video is read piece by piece; a model is held in memory whole. */
/** The largest model a list draws a small picture of by itself. */
export const DRAWN_MODEL_LIMIT = 12 * MB;

export const MEDIA_LIMIT: Readonly<Record<MediaKind, number>> = { picture: 64 * MB, sound: 64 * MB, video: 4096 * MB, model: 128 * MB, file: 64 * MB };

/** `.glb` of `Props/Lantern.GLB`; an empty string without one. */
export const extOf = (path: string): string => /\.[a-z0-9]+$/i.exec(path)?.[0].toLowerCase() ?? '';
export const MEDIA_EXTENSIONS: readonly string[] = Object.keys(TYPES);

export const mediaKind = (path: string): MediaKind => TYPES[extOf(path)]?.[0] ?? 'file';
/** The type the file is served with, or undefined when it is not served at all. */
export const mediaType = (path: string): string | undefined => TYPES[extOf(path)]?.[1];

/** The kinds a person looks at on a stage of its own. */
export type SeenKind = Extract<MediaKind, 'picture' | 'video' | 'model'>;
export const isSeen = (kind: MediaKind): kind is SeenKind => kind === 'picture' || kind === 'video' || kind === 'model';

const WORD: Readonly<Record<MediaKind, string>> = { picture: 'Picture', sound: 'Sound', video: 'Video', model: '3D model', file: 'File' };
/** "3D model", "Video"; a file Poof cannot open goes by its extension ("BLEND file"). */
export const mediaWord = (path: string): string => {
  const kind = mediaKind(path), ext = extOf(path);
  return kind === 'file' && ext ? `${ext.slice(1).toUpperCase()} file` : WORD[kind];
};
