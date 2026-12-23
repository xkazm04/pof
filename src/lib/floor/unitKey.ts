/** A data key that ends in its unit, said as people write it: `sight_m` is "Sight (m)", `chance_pct` is "Chance (%)". */
const UNITS: Readonly<Record<string, string>> = {
  m: 'm', km: 'km', cm: 'cm', mm: 'mm', px: 'px', s: 's', ms: 'ms', min: 'min', kg: 'kg', g: 'g', hz: 'Hz', deg: '\u00B0', pct: '%', mps: 'm/s', dps: 'DPS',
};
const TAIL = new RegExp(`^(.+)_(${Object.keys(UNITS).join('|')})$`);

/** `say` words the key without its unit. */
export function withUnit(key: string, say: (k: string) => string): string {
  const m = TAIL.exec(key);
  return m ? `${say(m[1])} (${UNITS[m[2]]})` : say(key);
}
