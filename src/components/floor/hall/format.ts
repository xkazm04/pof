/** Words and numbers the Hall prints (prototype `docket.js` helpers, one place). */

/** `18 Dec` or, long, `18 Dec 2026, 09:50`. Accepts ISO and `YYYY-MM-DD hh:mm:ss` (UTC) stamps. */
export function hallDate(t: string | undefined, long = false): string {
  if (!t) return '';
  const iso = t.includes('T') ? t : `${t.replace(' ', 'T')}${t.includes(' ') ? 'Z' : ''}`;
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', ...(long ? { year: 'numeric', hour: '2-digit', minute: '2-digit' } : {}) });
}

export const count = (n: number, word: string, plural = `${word}s`): string => `${n} ${n === 1 ? word : plural}`;
/** "1 day old", "from today", or that nobody recorded when. */
export const daysOld = (n: number | undefined): string => (n === undefined ? 'age not recorded' : n < 1 ? 'from today' : `${count(n, 'day')} old`);
export const cap = (s: string | undefined): string => (s ? s[0].toUpperCase() + s.slice(1) : '');
/** Search folding: lower case, punctuation to spaces. */
export const norm = (s: string | undefined): string => String(s ?? '').toLowerCase().replace(/[-.:,_/]/g, ' ');
export const sentence = (t: string | undefined): string => (t ? cap(t) + (/[.!?…]$/.test(t) ? '' : '.') : '');
/** How long something has gone on: "less than a minute", "12 min", "3 h 5 min", "2 days". */
export function lasted(ms: number): string {
  const min = Math.floor(ms / 60_000);
  if (!(min >= 1)) return 'less than a minute';
  if (min < 60) return `${min} min`;
  if (min >= 2 * 1440) return count(Math.floor(min / 1440), 'day');
  return `${Math.floor(min / 60)} h${min % 60 ? ` ${min % 60} min` : ''}`;
}
/** `m:ss`. */
export const clock = (s: number): string => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
