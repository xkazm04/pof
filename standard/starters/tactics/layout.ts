import { COLS, ROWS } from './theme.ts';
import { col, row } from './battle.ts';

export function layout(w: number, h: number) {
  const tall = w / h < 1.15;
  const rotated = w / h < 0.79;
  const scale = tall ? Math.min(w / 780, h / (rotated ? 1340 : 1080)) : Math.min(w / 1216, h / 690);
  const width = w / scale, height = h / scale;
  const panel = Math.min(width, tall ? 860 : 1430);
  const bw = rotated ? Math.min(width - 28, (height - 534) / 1.08) :
    tall ? Math.min(width - 28, 968) : Math.min(width - 190, (height - 218) * 1.98);
  const bh = rotated ? Math.min(height - 534, bw * 1.5) :
    tall ? Math.min(height - 524, bw * 0.69) : Math.min(height - 218, bw * 0.615);
  const left = (width - bw) / 2;
  const top = (height - bh) / 2 - (tall ? 40 : 16);
  const columns = rotated ? ROWS : COLS, rows = rotated ? COLS : ROWS;
  const dx = bw / columns, dy = bh / rows;
  return {
    width, height, scale, bw, bh, top, left, panel, tall, rotated, dx, dy,
    size: Math.min(dx, dy * 1.34),
    x: (at: number) => left + ((rotated ? row(at) : col(at)) + 0.5) * dx,
    y: (at: number) => top + ((rotated ? COLS - 1 - col(at) : row(at)) + 0.5) * dy,
    tile(x: number, y: number) {
      const c = Math.floor((x / scale - left) / dx);
      const r = Math.floor((y / scale - top) / dy);
      if (c < 0 || c >= columns || r < 0 || r >= rows) return -1;
      return rotated ? c * COLS + (COLS - 1 - r) : r * COLS + c;
    },
  };
}

export type Layout = ReturnType<typeof layout>;
