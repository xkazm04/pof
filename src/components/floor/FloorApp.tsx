'use client';

/**
 * The Floor Plan v2 root (port WP0): an empty shell, mounted by the cockpit behind `fp=2`, reading the fixtures until
 * the server's read models exist. It owns the token scope (`data-floor-theme`) and applies the game's own theme;
 * later work packages fill it with the plan (WP2), rooms (WP3), the Desk (WP4), lore (WP5) and the Hall (WP6).
 */
import { useEffect, useMemo, useRef } from 'react';
import './tokens/tokens.generated.css';
import styles from './FloorApp.module.css';
import { applyTheme } from './tokens/applyTheme';
import { AREA_STATE, AREA_STATES } from '@/lib/floor/states';
import { fixtureTheme, floorFixture, isFixtureGameId } from '@/lib/floor/fixtures';

export interface FloorAppProps {
  gameId: string;
  title: string;
}

export default function FloorApp({ gameId, title }: FloorAppProps) {
  const root = useRef<HTMLDivElement>(null);
  const fixture = useMemo(() => (isFixtureGameId(gameId) ? floorFixture(gameId) : null), [gameId]);
  const theme = useMemo(() => (isFixtureGameId(gameId) ? fixtureTheme(gameId) : null), [gameId]);

  useEffect(() => {
    const el = root.current;
    return el ? applyTheme(theme, el) : undefined;
  }, [theme]);

  const counts = AREA_STATES.map((s) => ({ s, n: fixture?.l0.areas.filter((a) => a.state === s).length ?? 0 })).filter((x) => x.n > 0);

  return (
    <div ref={root} data-floor-theme="universal" data-testid="floor-app" className={styles.root}>
      <header className={styles.head}>
        <p className={styles.eyebrow}>Floor Plan v2 · fixture data, not live</p>
        <h2 className={styles.title}>{fixture?.l0.meta.title ?? title}</h2>
      </header>
      {fixture ? (
        <ul className={styles.states} aria-label="Areas by honesty state">
          {counts.map(({ s, n }) => (
            <li key={s} className={styles.state} data-state={s}>
              <span aria-hidden="true">{AREA_STATE[s].glyph}</span>
              {AREA_STATE[s].word}: {n}
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.note}>No fixture for this game: the new Floor Plan reads the server&apos;s read models once they exist.</p>
      )}
    </div>
  );
}
