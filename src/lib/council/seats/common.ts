/** Helpers shared by the claude and codex seat adapters. */
import fs from 'node:fs';
import path from 'node:path';

/** The file a spike seat must produce, and the file an image seat copies its picture to. */
export const SPIKE_ENTRY = 'index.html';
export const IMAGE_FILE = 'image.png';

/** The folder a spike seat keeps its test artifacts in (browser profiles, screenshots, scratch); never an output. */
export const QA_DIR = '_qa';
/** Reference copies a spike seat may read (claude spike seats cannot Read outside their folder). Never an output. */
export const REFS_DIR = '_refs';
const SKIP_NAMES = new Set(['.git', 'node_modules', QA_DIR, REFS_DIR]);
const MAX_FILES = 200;

/**
 * Every file under `seatDir`, relative to `runOutDir` with forward slashes; `first` (if present) leads.
 * Skips `_qa/`, `node_modules/` and `.git/` at any depth.
 */
export function listOutputFiles(seatDir: string, runOutDir: string, first?: string): string[] {
  const out: string[] = [];
  const walk = (dir: string): void => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (out.length >= MAX_FILES) return;
      if (SKIP_NAMES.has(e.name)) continue;
      const p = path.join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) out.push(path.relative(runOutDir, p).split(path.sep).join('/'));
    }
  };
  if (fs.existsSync(seatDir)) walk(seatDir);
  if (first) {
    const lead = path.relative(runOutDir, path.join(seatDir, first)).split(path.sep).join('/');
    const i = out.indexOf(lead);
    if (i > 0) {
      out.splice(i, 1);
      out.unshift(lead);
    }
  }
  return out;
}

/** The last `max` characters of a CLI's output, whitespace folded. */
export function tailOf(text: string, max = 400): string {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length > max ? `...${t.slice(-max)}` : t;
}

export function uniqueDirs(files: readonly string[]): string[] {
  return [...new Set(files.map((f) => path.dirname(f)))];
}
