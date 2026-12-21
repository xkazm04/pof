/** One rule for "on target", for the read model's cards and the tech room's indicators alike (no schema, so a page can import it). */
export type Better = 'higher' | 'lower';
export const meetsTarget = (value: number, target: number, better: Better): boolean => (better === 'higher' ? value >= target : value <= target);
