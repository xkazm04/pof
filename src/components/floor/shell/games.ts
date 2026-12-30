'use client';

/**
 * The switcher's games, as the server lists them, each with
 * its genre, engine, area count and maturity read from its own plan. A game whose plan could not be read says so instead
 * of a count: every game has a plan (it is derived), so a missing one is a failed read, asked again by `useFloorSummaries`.
 */
import { useEffect, useMemo } from 'react';
import { engineWord } from '@/lib/games/gameSummary';
import { useGamesList } from '@/stores/gamesListStore';
import { useFloorSummaries } from './sources';
import { rememberLine, rememberedLine } from './paint';
import { useNeedsYou } from './needsYou';
import { useCurrentGame } from './currentGame';
import type { GameTab } from './Header';

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** "Top-down open-city action (crime sandbox)" -> "Top-down open-city action"; "jrpg" -> "JRPG". */
export function genreWord(g: string | undefined): string {
  const t = (g ?? '').replace(/\s*\(.*?\)/g, '').trim();
  return t.length <= 4 ? t.toUpperCase() : cap(t);
}

export function useGameTabs(): GameTab[] {
  const { games } = useGamesList();
  const base = useMemo(() => games.map((g) => ({ id: g.id, title: g.title, engine: engineWord(g.engine), problem: g.problem })), [games]);
  const ids = base.map((g) => g.id);
  const plans = useFloorSummaries(ids);
  const needs = useNeedsYou(ids, plans, useCurrentGame() ?? undefined);
  const tabs = base.map((g): GameTab => {
    const p = plans.get(g.id);
    const { engine } = g;
    if (g.problem) return { id: g.id, title: g.title, line: 'cannot be read', hint: `${g.title}: its folder cannot be read` };
    if (!p) {
      // Until its plan is read a game shows what it said last time, or its engine alone.
      const last = rememberedLine(g.id);
      return { id: g.id, title: g.title, line: last ?? engine, ...(last ? {} : { pending: true }), ...(needs.has(g.id) ? { waiting: needs.get(g.id) } : {}), hint: g.title };
    }
    if (!p.ok) return { id: g.id, title: g.title, line: `${engine} \u00B7 plan not read`, hint: `${g.title}: its plan could not be read (${p.error})` };
    const m = p.l0.meta, areas = p.l0.areas.filter((a) => a.state !== 'proposed').length;
    const genre = genreWord(m.genre);
    const maturity = m.maturity ? cap(m.maturity.split(/[;:]/)[0].replace(/\s*\(.*?\)/g, '').trim()) : undefined;
    return {
      id: g.id, title: m.title || g.title, line: [genre, engine, `${areas} ${areas === 1 ? 'area' : 'areas'}`].filter(Boolean).join(' \u00B7 '),
      ...(maturity ? { maturity } : {}), ...(needs.has(g.id) ? { waiting: needs.get(g.id) } : {}), hint: `${m.title}: ${m.genre ?? ''}${m.maturity ? `, ${m.maturity}` : ''}`,
    };
  });
  const said = tabs.filter((t) => plans.get(t.id)?.ok).map((t) => `${t.id}\u0000${t.line}`).join('\u0001');
  useEffect(() => {
    for (const x of said.split('\u0001').filter(Boolean)) { const [id, line] = x.split('\u0000'); rememberLine(id, line); }
  }, [said]);
  return tabs;
}
