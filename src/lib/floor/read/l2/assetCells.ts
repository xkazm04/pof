/**
 * Server-only: the frames inside one picture file, measured from its transparency. A pose sheet holds several drawings
 * on an even grid; when every cell holds exactly one of them (or the lines between the cells are empty and the cells
 * are filled alike) the file is that grid. A picture that does not pass is one picture: no grid is guessed.
 */
import fs from 'node:fs';
import { childRun } from '../childRun';
import { measured, type Measured } from '../measuring';

/** Left, top, right and bottom, as shares of the file's width and height. */
export type Box = [number, number, number, number];
/** `ink`: where each cell's own drawing lies, when the drawings could be told apart (it may reach past its cell). */
export interface Grid { cols: number; rows: number; ink?: Box[] }

const MAX_SIDE = 12;
const MAX_CELLS = 64;
/** Alpha at or under this is empty: exporters leave a faint haze. */
const EMPTY = 12;
/** A piece this much smaller than the largest is a spark or a fragment, not a drawing. */
const FRAGMENT = 0.22;

interface Piece { area: number; x: number; y: number; l: number; t: number; r: number; b: number }

/** The separate drawn areas of an alpha plane: size, middle and edges of each. */
function pieces(alpha: Uint8Array, w: number, h: number): Piece[] {
  const seen = new Uint8Array(w * h);
  const stack: number[] = [];
  const out: Piece[] = [];
  for (let start = 0; start < w * h; start++) {
    if (seen[start] || alpha[start] <= EMPTY) continue;
    seen[start] = 1;
    stack.push(start);
    let [n, sx, sy, l, t, r, b] = [0, 0, 0, w, h, 0, 0];
    for (let at = stack.pop(); at !== undefined; at = stack.pop()) {
      const x = at % w;
      const y = (at - x) / w;
      n++; sx += x; sy += y;
      if (x < l) l = x;
      if (x > r) r = x;
      if (y < t) t = y;
      if (y > b) b = y;
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        const k = ny * w + nx;
        if (nx >= 0 && ny >= 0 && nx < w && ny < h && !seen[k] && alpha[k] > EMPTY) { seen[k] = 1; stack.push(k); }
      }
    }
    out.push({ area: n, x: sx / n, y: sy / n, l, t, r: r + 1, b: b + 1 });
  }
  return out;
}

/** Each cell's drawing: the edges of the pieces whose middle lies in it. */
function inkOf(all: readonly Piece[], w: number, h: number, cols: number, rows: number): Box[] {
  return Array.from({ length: cols * rows }, (_, i): Box => {
    const own = all.filter((p) => Math.floor((p.y / h) * rows) * cols + Math.floor((p.x / w) * cols) === i);
    return [Math.min(...own.map((p) => p.l)) / w, Math.min(...own.map((p) => p.t)) / h, Math.max(...own.map((p) => p.r)) / w, Math.max(...own.map((p) => p.b)) / h];
  });
}

/** The grid whose every cell holds the middle of exactly one drawing, near the cell's own middle. */
function gridOfPieces(all: readonly Piece[], main: readonly Piece[], w: number, h: number): Grid | undefined {
  for (let rows = 1; rows <= MAX_SIDE; rows++) {
    const cols = main.length / rows;
    if (!Number.isInteger(cols) || cols > MAX_SIDE) continue;
    const cells = new Set<number>();
    const fits = main.every((p) => {
      const [cx, cy] = [(p.x / w) * cols, (p.y / h) * rows];
      cells.add(Math.floor(cy) * cols + Math.floor(cx));
      return Math.abs((cx % 1) - 0.5) <= 0.3 && Math.abs((cy % 1) - 0.5) <= 0.3;
    });
    if (fits && cells.size === main.length) return { cols, rows, ink: inkOf(all, w, h, cols, rows) };
  }
  return undefined;
}

/** The even grid of drawings an alpha plane holds, or undefined when it is one picture or an irregular atlas. */
export function gridOf(alpha: Uint8Array, w: number, h: number): Grid | undefined {
  if (w < 16 || h < 16 || alpha.length < w * h) return undefined;
  const all = pieces(alpha, w, h);
  const largest = all.reduce((m, p) => Math.max(m, p.area), 0);
  const main = all.filter((p) => p.area >= largest * FRAGMENT);
  if (main.length < 2) return undefined;
  const direct = main.length <= MAX_CELLS ? gridOfPieces(all, main, w, h) : undefined;
  if (direct) return direct;
  // Drawings made of several parts (digits, bursts): the grid shows in the empty lines between them.
  const col = new Uint32Array(w);
  const row = new Uint32Array(h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (alpha[y * w + x] > EMPTY) { col[x]++; row[y]++; }
  const most = (line: Uint32Array): number => {
    const slack = Math.max(1, Math.round(line.length * 0.012));
    const clear = (at: number) => { for (let d = -slack; d <= slack; d++) if (line[at + d] === 0) return true; return false; };
    for (let n = MAX_SIDE; n > 1; n--) if (Array.from({ length: n - 1 }, (_, k) => Math.round(((k + 1) * line.length) / n)).every(clear)) return n;
    return 1;
  };
  // Only the finest grid counts. When that one has empty, odd or long cells the file is an irregular atlas, and a
  // coarser grid would cut it into groups nobody drew.
  const grid = { cols: most(col), rows: most(row) };
  const cells = grid.cols * grid.rows;
  const shape = (w / grid.cols) / (h / grid.rows);
  // Many more parts than cells (road stripes, a pattern): one drawing with a rhythm, not a sheet.
  return cells >= 2 && cells <= MAX_CELLS && main.length <= cells * 1.5 && shape >= 0.4 && shape <= 2.5 && evenCells(alpha, w, h, grid.cols, grid.rows) ? grid : undefined;
}

/** Every cell holds a drawing, and none is much smaller than the largest. */
function evenCells(alpha: Uint8Array, w: number, h: number, cols: number, rows: number): boolean {
  let min = Infinity;
  let max = 0;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const [x0, x1] = [Math.floor((c * w) / cols), Math.floor(((c + 1) * w) / cols)];
    const [y0, y1] = [Math.floor((r * h) / rows), Math.floor(((r + 1) * h) / rows)];
    let [l, t, rt, b, n] = [x1, y1, x0, y0, 0];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) if (alpha[y * w + x] > EMPTY) { n++; if (x < l) l = x; if (x > rt) rt = x; if (y < t) t = y; if (y > b) b = y; }
    if (n < (x1 - x0) * (y1 - y0) * 0.02) return false;
    const size = Math.max((rt - l) / (x1 - x0), (b - t) / (y1 - y0));
    if (size < 0.35) return false;
    min = Math.min(min, size);
    max = Math.max(max, size);
  }
  return min / max >= 0.55;
}

/**
 * What each frame of a grid shows: the cell, widened on every side by the most any drawing reaches past its own, so
 * nothing is cut and all frames keep one size and one origin (a figure does not jump when they play).
 */
export function framesOfGrid(g: Grid): Box[] {
  const [cw, ch] = [1 / g.cols, 1 / g.rows];
  const cell = (i: number): Box => { const [c, r] = [i % g.cols, Math.floor(i / g.cols)]; return [c * cw, r * ch, (c + 1) * cw, (r + 1) * ch]; };
  const past = [0, 0, 0, 0];
  (g.ink ?? []).forEach((b, i) => { const c = cell(i); [c[0] - b[0], c[1] - b[1], b[2] - c[2], b[3] - c[3]].forEach((v, k) => { past[k] = Math.max(past[k], v); }); });
  return Array.from({ length: g.cols * g.rows }, (_, i) => { const c = cell(i); return [c[0] - past[0], c[1] - past[1], c[2] + past[2], c[3] + past[3]]; });
}

const SIDE = 480;

/**
 * The grid of a transparent picture file (`null`: one picture), looked for outside the page read (`../measuring`).
 * `cannot`: `ffmpeg` could not read the file.
 */
export function sheetGrid(gameId: string, abs: string, w: number, h: number): Measured<Grid | null> {
  try {
    const st = fs.statSync(abs);
    return measured(`grid|${abs}|${st.size}|${st.mtimeMs}`, gameId, async (signal) => {
      const s = Math.min(1, SIDE / Math.max(w, h));
      const [sw, sh] = [Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s))];
      const out = await childRun('ffmpeg', ['-v', 'error', '-nostdin', '-i', abs, '-frames:v', '1', '-vf', `format=rgba,alphaextract,scale=${sw}:${sh}:flags=area`, '-pix_fmt', 'gray', '-f', 'rawvideo', 'pipe:1'], { signal, timeout: 6000, maxBuffer: 8 * 1024 * 1024 });
      return out.length === sw * sh ? gridOf(out, sw, sh) ?? null : undefined;
    });
  } catch {
    return { state: 'cannot' };
  }
}
