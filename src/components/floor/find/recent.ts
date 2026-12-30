'use client';

/**
 * The places Find opened lately, on this browser, newest first; all games share the list and a game shows its own.
 * What is read back is checked, so an old or edited list can only be shorter, never break the page.
 */
import { z } from 'zod';
import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { decodeAt, encodeAt } from '@/lib/floor/url';
import type { FindDoc } from './docs';

const KEEP = 40;
const Saved = z.object({
  kind: z.enum(['area', 'row', 'lore', 'hall', 'canon']), g: z.string(), gameTitle: z.string(), id: z.string(), name: z.string(), sub: z.string(), type: z.string(), where: z.string(), at: z.string(), series: z.string().optional(),
  image: z.string().optional(), symbol: z.object({ key: z.string(), v: z.enum(['', 'plan', 'ghost']) }).optional(),
});
type Saved = z.infer<typeof Saved>;
interface Recent { list: Saved[]; add: (d: FindDoc) => void }

export const useRecent = create<Recent>()(persist(
  (set) => ({
    list: [],
    add: (d) => set((s) => {
      const at = encodeAt(d.at) ?? '';
      const one: Saved = { kind: d.kind, g: d.g, gameTitle: d.gameTitle, id: d.id, name: d.name, sub: d.sub, type: d.type, where: d.where, at, ...(d.series ? { series: d.series } : {}), ...(d.image ? { image: d.image } : {}), ...(d.symbol ? { symbol: d.symbol } : {}) };
      return { list: [one, ...s.list.filter((x) => x.g !== d.g || (d.series || x.series ? x.series !== d.series || x.id !== d.id : x.at !== at))].slice(0, KEEP) };
    }),
  }),
  {
    name: 'poof.floor.find-recent', version: 1, partialize: (s) => ({ list: s.list }),
    merge: (stored, now) => {
      const r = z.object({ list: z.array(z.unknown()) }).safeParse(stored);
      return { ...now, list: r.success ? r.data.list.flatMap((x) => { const v = Saved.safeParse(x); return v.success ? [v.data] : []; }) : [] };
    },
  },
));

/** A game's recent places, without the one on screen. */
export function recentDocs(list: readonly Saved[], gameId: string, here: string, max = 5): FindDoc[] {
  const out: FindDoc[] = [];
  for (const s of list) {
    if (out.length === max) break;
    if (s.g !== gameId || (!s.series && s.at === here)) continue;
    const at = decodeAt(s.at || null);
    if (at.ok) out.push({ ...s, at: at.data });
  }
  return out;
}
