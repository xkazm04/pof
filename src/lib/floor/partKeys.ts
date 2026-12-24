/**
 * How a row, a card or a titled block is named in the address: by what it says, never by where it stands. Two that say
 * the same also get their turn, and are then checked by name (`positional`). Client-safe and pure.
 */
export interface Keyed { id: string; positional?: true }

const KEY_MAX = 120;

export function keyed(area: string, keys: readonly string[]): Keyed[] {
  const short = keys.map((k) => k.trim().slice(0, KEY_MAX).trim());
  const count = short.reduce((m, k) => m.set(k, (m.get(k) ?? 0) + 1), new Map<string, number>());
  const seen = new Map<string, number>();
  return short.map((k) => {
    const id = `${area.slice(0, 160)}/${k}`;
    if ((count.get(k) ?? 0) < 2) return { id };
    const n = (seen.get(k) ?? 0) + 1;
    seen.set(k, n);
    return { id: `${id} #${n}`, positional: true };
  });
}

export type MarkType = 'row' | 'block' | 'card';

/** What an element of the page carries as `data-part`, in the order of its names. */
export const marks = (type: MarkType, area: string, keys: readonly string[]): string[] => keyed(area, keys).map((k) => `${type}:${k.id}`);
