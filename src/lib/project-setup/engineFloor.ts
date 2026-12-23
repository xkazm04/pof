/**
 * Comparing engine releases (`.uproject` EngineAssociation, an installed engine's version).
 *
 * Comparison is over PARSED components, never strings: "5.10" sorts below "5.9" as text,
 * and "5.10".startsWith("5.1") is true. Client-safe (no Node imports).
 */

/** The release part of a version string (`5.8`, `5.8.3`, `5.8.3-custom+cl123`), else null. */
export function parseRelease(v: string | null | undefined): number[] | null {
  const m = typeof v === 'string' ? v.trim().match(/^(\d+)\.(\d+)(?:\.(\d+))?/) : null;
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)];
}

/** Numeric component compare over parsed releases; unparsable versions sort last. */
export function compareReleases(a: string | null | undefined, b: string | null | undefined): number {
  const [x, y] = [parseRelease(a), parseRelease(b)];
  if (!x || !y) return x ? -1 : y ? 1 : 0;
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i];
  return 0;
}
