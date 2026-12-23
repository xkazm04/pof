/**
 * Server-only: the file a proof names. "Proven" needs a file Poof can read: one of the game's two places
 * (`./places`). A reference is text an agent wrote, so a path may carry a line or an anchor, or stand inside a
 * sentence; a URL or a command is not a file. Resolved when read, never stored: a file that comes back counts again.
 */
import path from 'node:path';
import { resolveGameFile, type FileHome, type PlacesDeps } from './places';

export type ProofFile =
  | { ok: true; path: string; home: FileHome; abs: string; size: number }
  | { ok: false; why: string };

export const NAMES_NO_FILE = 'names no file';

const CANDIDATES_MAX = 40;
const URL = /^[a-z][a-z0-9+.-]+:\/\//i;
/** An extension with a letter in it: `a.json`, `clip.mp4`, never `1.5`. */
const EXTENSION = /[^\\/.]\.(?=[A-Za-z0-9]{1,10}$)[0-9]*[A-Za-z][A-Za-z0-9]*$/;
const RUNNERS = /^(?:npm|npx|pnpm|yarn|bun|deno|node|python3?|py|pytest|cargo|dotnet|bash|sh|zsh|pwsh|powershell|cmd|vitest|jest|uv|pip|gradlew?|mvn|ctest|godot|cmake|make|go|git)(?:\.exe)?$/i;
/** What follows a runner in a command line, and not in a sentence that only starts with its name. */
const COMMAND_ARG = /^(?:-.*|(?:run|test|build|exec|ci|install|check|lint|vet|diff|log|show|status|vitest|jest|pytest|tsc|eslint|playwright)$|\S*[\\/]\S*[^:,]$|\S+\.(?:py|mjs|cjs|js|ts|sh|ps1)$)/i;

/** A whole command line. A sentence that names a file is not one. */
function isCommand(ref: string): boolean {
  if (/^[$>]\s/.test(ref)) return true;
  const [first, second] = ref.split(/\s+/);
  if (!second) return false;
  return (RUNNERS.test(first) && COMMAND_ARG.test(second)) || (/\.(?:sh|ps1|bat|exe)$/i.test(first) && second.startsWith('-'));
}

const unwrapped = (t: string): string => t.replace(/^[\s([{<"'`*]+/, '').replace(/[\s)\]}>"'`*.,;:!?]+$/, '');
/** Without a line, a range or an anchor: `a.ts:12`, `a.md#part`, `a.py::test_x`. */
const bare = (t: string): string => unwrapped(t.replace(/::.*$/, '').replace(/#[^\\/]*$/, '').replace(/(?::L?\d+(?:-L?\d+)?){1,2}$/i, ''));

/** What in a reference could be a file's path, likeliest first. */
export function fileCandidates(ref: string): string[] {
  const text = ref.trim();
  if (!text || isCommand(text)) return [];
  const whole = URL.test(text) ? [] : [text, bare(text)];
  const quoted = [...text.matchAll(/`([^`]+)`|"([^"]+)"|'([^']+)'|\]\(([^)]+)\)/g)].map((m) => m[1] ?? m[2] ?? m[3] ?? m[4]);
  const words = text.split(/[\s,;=|"'`()<>[\]{}]+/);
  const inner = [...quoted, ...words].map((t) => unwrapped(t)).filter((t) => !URL.test(t) && !isCommand(t))
    .flatMap((t) => [t, bare(t)]).filter((t) => /[\\/]/.test(t) || EXTENSION.test(t));
  return [...new Set([...whole, ...inner].filter((t) => t && !/^(?:e\.g|i\.e)$/i.test(t)))].slice(0, CANDIDATES_MAX);
}

const isAbsolute = (t: string): boolean => path.isAbsolute(t) || /^[A-Za-z]:[\\/]/.test(t);

/** One candidate in the game's two places. An absolute path counts when it lies inside one of them. */
function resolveOne(gameId: string, candidate: string, places: PlacesDeps): ProofFile | undefined {
  const tries: { rel: string; deps: PlacesDeps }[] = [];
  if (isAbsolute(candidate)) {
    for (const [root, deps] of [[places.gameRoot, places], [places.pofDir, { gameRoot: null, pofDir: places.pofDir }]] as const) {
      const rel = root ? path.relative(root, candidate) : '';
      if (rel && !rel.startsWith('..') && !isAbsolute(rel)) tries.push({ rel, deps });
    }
  } else tries.push({ rel: candidate, deps: places });
  for (const { rel, deps } of tries) {
    const f = resolveGameFile(gameId, rel, deps);
    if (f.ok) return { ok: true, path: rel.replace(/\\/g, '/'), home: f.data.place === 'pof' ? 'poof' : 'game', abs: f.data.abs, size: f.data.size };
  }
  return undefined;
}

/** The first file the reference names that Poof can read, else why there is none. */
export function proofFile(gameId: string, ref: string | null | undefined, places: PlacesDeps): ProofFile {
  const candidates = fileCandidates(ref ?? '');
  for (const c of candidates) {
    const found = resolveOne(gameId, c, places);
    if (found) return found;
  }
  // The shortest path-like reading of what was meant: the whole text is only that when it is one word.
  const meant = candidates.map(bare).find((c) => EXTENSION.test(c) && !/\s/.test(c));
  return { ok: false, why: meant ? `the file is not there: ${meant}` : NAMES_NO_FILE };
}
