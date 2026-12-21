/**
 * Find's text rules: one normaliser (case, accents, apostrophes and punctuation fold away) and one spelling distance.
 * Both run for every word of every record while the index builds, so they stay allocation-light.
 */
const NOT_ASCII = /[^\x00-\x7f]/;

/** "Rivet's K\u00E9rf-saw" -> "rivets kerf saw". */
export function norm(x: unknown): string {
  const s = String(x ?? '').toLowerCase().replace(/['\u2019]/g, '');
  if (NOT_ASCII.test(s)) return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return s.replace(/[^a-z0-9]+/g, ' ').trim();
}

/** The letters a word holds, as bits: two words within `k` edits differ by at most `2k` letters. */
export function letters(w: string): number {
  let m = 0;
  for (let i = 0; i < w.length; i++) m |= 1 << (w.charCodeAt(i) & 31);
  return m;
}
export function bitCount(n: number): number {
  let v = n - ((n >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (((v + (v >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}

/** How many edits a word of this length may be off by. */
export const slack = (n: number): number => (n < 4 ? 0 : n < 8 ? 1 : 2);

/**
 * Edits (insert, delete, replace, swap two neighbours) from `a` to `b`, or `k + 1` once it is more than `k`. With
 * `prefix`, `a` may stop anywhere in `b`: a misspelling is caught while the word is still being typed.
 */
export function distance(a: string, b: string, k: number, prefix = false): number {
  const n = a.length, m = b.length;
  if (n - m > k || (!prefix && m - n > k)) return k + 1;
  let two: number[] = [], one: number[] = [];
  for (let j = 0; j <= m; j++) one.push(j);
  for (let i = 1; i <= n; i++) {
    const row = [i];
    let low = i;
    for (let j = 1; j <= m; j++) {
      const same = a.charCodeAt(i - 1) === b.charCodeAt(j - 1);
      let v = Math.min(one[j] + 1, row[j - 1] + 1, one[j - 1] + (same ? 0 : 1));
      if (i > 1 && j > 1 && a.charCodeAt(i - 1) === b.charCodeAt(j - 2) && a.charCodeAt(i - 2) === b.charCodeAt(j - 1)) v = Math.min(v, two[j - 2] + 1);
      row.push(v);
      if (v < low) low = v;
    }
    if (low > k) return k + 1;
    two = one; one = row;
  }
  return Math.min(k + 1, prefix ? Math.min(...one) : one[m]);
}
