/**
 * Which file a converted FBX is written to. It is `<stem>.glb`, as the asset list shows it. Two FBX
 * files with one name in two folders would share that file, so each GLB has its source written down
 * beside it, and a second source gets `<stem>-<6 hex digits of its path>.glb`. The digits come from
 * the path, so the same FBX always writes its own file again.
 *
 * A GLB with no record (converted before this existed) is replaced as it always was: nothing says
 * it came from somewhere else.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { win32 } from 'node:path';
import { logger } from '@/lib/logger';
import { safeAssetName } from './generated-assets';

/** The three file operations a name needs; a test hands in a folder in memory. */
export interface FbxNameFs {
  exists: (p: string) => boolean;
  read: (p: string) => string;
  write: (p: string, text: string) => void;
}

const DISK: FbxNameFs = {
  exists: existsSync,
  read: (p) => readFileSync(p, 'utf8'),
  write: (p, text) => writeFileSync(p, text),
};

const recordOf = (dir: string, name: string): string => `${dir}/${name}.source.json`;

/** One spelling per file: slashes, `..`, and letter case where the disk ignores it. */
function sourceKey(inputPath: string): string {
  if (/^[A-Za-z]:/.test(inputPath)) return win32.normalize(inputPath).toLowerCase();
  return win32.normalize(inputPath).replace(/\\/g, '/');
}

function sourceOf(dir: string, name: string, fs: FbxNameFs): string | null {
  try {
    const { source } = JSON.parse(fs.read(recordOf(dir, name))) as { source?: unknown };
    return typeof source === 'string' ? source : null;
  } catch {
    return null;
  }
}

/** Conversions still running, so two that start together do not both find the plain name free. */
const running = new Set<{ path: string; source: string }>();

function ownerOf(dir: string, name: string, fs: FbxNameFs): string | null {
  const path = `${dir}/${name}`;
  const now = [...running].find((r) => r.path === path.toLowerCase());
  if (now) return now.source;
  return fs.exists(path) ? sourceOf(dir, name, fs) : null;
}

function outputName(dir: string, inputPath: string, fs: FbxNameFs): string {
  const base = inputPath.split(/[\\/]/).pop() ?? '';
  const stem = base.replace(/\.fbx$/i, '').replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^[^A-Za-z0-9]+/, '');
  const plain = safeAssetName(`${stem}.glb`) ?? 'converted.glb';
  const owner = ownerOf(dir, plain, fs);
  const key = sourceKey(inputPath);
  if (owner === null || sourceKey(owner) === key) return plain;
  return `${plain.slice(0, -'.glb'.length)}-${createHash('sha1').update(key).digest('hex').slice(0, 6)}.glb`;
}

export interface FbxOutput {
  /** Always a safe generated-asset name. */
  name: string;
  /** Call once the conversion is over; `written` puts its source beside the GLB. */
  finish: (written: boolean) => void;
}

/** Take the file name this FBX converts to inside `dir`, for as long as the conversion runs. */
export function takeFbxOutput(dir: string, inputPath: string, fs: FbxNameFs = DISK): FbxOutput {
  const name = outputName(dir, inputPath, fs);
  const claim = { path: `${dir}/${name}`.toLowerCase(), source: inputPath };
  running.add(claim);
  return {
    name,
    finish: (written) => {
      running.delete(claim);
      if (!written) return;
      try {
        fs.write(recordOf(dir, name), JSON.stringify({ source: inputPath }));
      } catch (e) {
        // The GLB is there and stays; only the next file with this name cannot be told apart.
        logger.warn(`[fbx-convert] the source of ${name} was not written down: ${e instanceof Error ? e.message : String(e)}`);
      }
    },
  };
}
