'use client';

/**
 * The first paint in the game's own look. A game's theme is a server read, so a page used to open in the universal
 * blue and turn into the game's colours a second later. The last theme each game showed is remembered in this browser
 * as plain CSS declarations; the next visit paints with it at once (an inline script does it before React starts), and
 * the real theme replaces it when it arrives. A theme the owner switched off stays off.
 */
import type { PofTheme } from '@pof-std/contracts';
import { FLOOR_THEME_TOKEN_NAMES, themeValueProblem } from '@pof-std/contracts/plain';

const KEY = 'poof.floor.paint.';
const LINE = 'poof.floor.line.';
const OFF = 'poof.floor.theme-off';
const GAME = 'poof.floor.game';
const KNOWN: ReadonlySet<string> = new Set(FLOOR_THEME_TOKEN_NAMES);

const read = (key: string): string | null => { try { return window.localStorage.getItem(key); } catch { return null; } };
const write = (key: string, value: string | null): void => {
  try { if (value === null) window.localStorage.removeItem(key); else window.localStorage.setItem(key, value); } catch { /* blocked storage: the next visit opens in the universal look */ }
};

export function rememberPaint(gameId: string, theme: PofTheme | null): void {
  const css = theme ? Object.entries(theme.tokens).filter(([n, v]) => KNOWN.has(n) && themeValueProblem(v) === null).map(([n, v]) => `--${n}:${v}`).join(';') : null;
  if (read(KEY + gameId) !== css) write(KEY + gameId, css);
}

/** The switcher's line of a game as it last read ("Web · 22 areas"), so the header keeps its shape while plans load. */
export const rememberedLine = (gameId: string): string | null => (typeof window === 'undefined' ? null : read(LINE + gameId));
export const rememberLine = (gameId: string, line: string): void => { if (read(LINE + gameId) !== line) write(LINE + gameId, line); };

/** The game that was open last in this browser. */
export const rememberedGame = (): string | null => (typeof window === 'undefined' ? null : read(GAME));
export const rememberGame = (gameId: string | null): void => { if (read(GAME) !== gameId) write(GAME, gameId); };

/** Whether the owner left the game theme switched off. */
export const themeSwitchedOff = (): boolean => typeof window !== 'undefined' && read(OFF) === '1';
export const rememberThemeSwitch = (on: boolean): void => write(OFF, on ? null : '1');

/** Paints `el` with the game's remembered look; returns the undo. */
export function applyPaint(gameId: string, el: HTMLElement): () => void {
  const css = themeSwitchedOff() ? null : read(KEY + gameId);
  if (!css) return () => {};
  el.style.cssText = css;
  return () => { el.style.cssText = ''; };
}

/**
 * Runs while the server's HTML is parsed, before the first paint: the element before the script takes the game's
 * remembered look, and the skeleton of the layer the address names.
 */
export const PAINT_SCRIPT = `(function(){try{var e=document.currentScript.parentElement,q=new URLSearchParams(location.search),a=q.get('at')||'';e.dataset.layer=!a?'plan':a.split('/')[0]==='hall'?'hall':a.indexOf('/')>0?'item':'room';var g=q.get('g')||localStorage.getItem('${GAME}');var c=!g||localStorage.getItem('${OFF}')==='1'?null:localStorage.getItem('${KEY}'+g);if(c)e.style.cssText=c}catch(x){}})()`;
