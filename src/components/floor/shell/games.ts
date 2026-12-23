'use client';

/**
 * The switcher's games: the cockpit's games (built-ins in code, then the registered ones the server lists), each with
 * its genre, engine, area count and maturity read from its own plan. A game whose plan could not be read says so instead
 * of a count: every game has a plan (it is derived), so a missing one is a failed read, asked again by `useFloorSummaries`.
 */
import { useEffect, useMemo } from 'react';
import { GAMES } from '@/lib/games/registry';
import { BUILT_IN_GAME_IDS, type GameEngine } from '@/lib/games/types';
import { useGamesList } from '@/stores/gamesListStore';
import { useFloorSummaries } from './sources';
import { rememberLine, rememberedLine } from './paint';
import { useNeedsYou } from './needsYou';
import type { GameTab } from './Header';

const ENGINE: Readonly<Record<GameEngine['kind'], string>> = { ue5: 'UE5', godot: 'Godot', web: 'Web', story: 'Story', undecided: 'No engine yet' };
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** "Top-down open-city action (crime sandbox)" -> "Top-down open-city action"; "jrpg" -> "JRPG". */
export function genreWord(g: string | undefined): string {
  const t = (g ?? '').replace(/\s*\(.*?\)/g, '').trim();
  return t.length <= 4 ? t.toUpperCase() : cap(t);
}

export function useGameTabs(): GameTab[] {
  const { registered } = useGamesList();
  const base = useMemo(() => [
    ...BUILT_IN_GAME_IDS.map((id) => ({ id, title: GAMES[id].title, engine: GAMES[id].engine.kind })),
    ...registered.map((g) => ({ id: g.id, title: g.title, engine: g.engine.kind })),
  ], [registered]);
  const ids = base.map((g) => g.id);
  const plans = useFloorSummaries(ids);
  const needs = useNeedsYou(ids, plans);
  const tabs = base.map((g): GameTab => {
    const p = plans.get(g.id);
    const engine = ENGINE[g.engine];
    if (!p) {
      // Until its plan is read a game shows what it said last time, or its engine alone.
      const last = rememberedLine(g.id);
      return { id: g.id, title: g.title, line: last ?? engine, ...(last ? {} : { pending: true }), hint: g.title };
    }
    if (!p.ok) return { id: g.id, title: g.title, line: `${engine} \u00B7 plan not read`, hint: `${g.title}: its plan could not be read (${p.error})` };
    const m = p.l0.meta, areas = p.l0.areas.filter((a) => a.state !== 'proposed').length;
    const genre = genreWord(m.genre);
    const maturity = m.maturity ? cap(m.maturity.split(/[;:]/)[0].replace(/\s*\(.*?\)/g, '').trim()) : undefined;
    return {
      id: g.id, title: m.title || g.title, line: [genre, engine, `${areas} areas`].filter(Boolean).join(' \u00B7 '),
      ...(maturity ? { maturity } : {}), ...(needs.has(g.id) ? { waiting: needs.get(g.id) } : {}), hint: `${m.title}: ${m.genre ?? ''}${m.maturity ? `, ${m.maturity}` : ''}`,
    };
  });
  const said = tabs.filter((t) => plans.get(t.id)?.ok).map((t) => `${t.id}\u0000${t.line}`).join('\u0001');
  useEffect(() => {
    for (const x of said.split('\u0001').filter(Boolean)) { const [id, line] = x.split('\u0000'); rememberLine(id, line); }
  }, [said]);
  return tabs;
}
