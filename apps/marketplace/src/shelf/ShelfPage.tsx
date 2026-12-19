// The frame every shelf route shares: the shelf's stylesheets (in the prototype's order), the client
// runtime around the server-rendered page, the masthead and <main>. Server component.
import type { ReactNode } from 'react';
import type { HandoffContext } from './agent/handoff';
import { realGame, shelfArtSet, shelfFrameworks, shelfGenres } from './data';
import type { Catalog } from './format';
import { Masthead, type MastCurrent } from './Masthead';
import type { DuoPanel } from './parts';
import { ShelfRuntime } from './runtime/ShelfRuntime';
import type { ShelfFramework, ShelfGame, Stage, View } from './types';
import './styles/common.css';
import './styles/design.css';
import './styles/genres.css';
import './styles/market.css';
import './styles/store.css';
import './styles/pages.css';
import './styles/motion.css';

export function catalog(): Catalog {
  return { frameworks: shelfFrameworks(), genres: shelfGenres() };
}

export function frameworkPair(): readonly [ShelfFramework, ShelfFramework] {
  const [a, b] = shelfFrameworks();
  if (!a || !b) throw new Error('the shelf needs two frameworks');
  return [a, b];
}

/** The two cover panels: Decision story (story art) and Web action (action art), with `lines` on their riplines. */
export function duoPanels(lines: readonly [string, string]): readonly [DuoPanel, DuoPanel] {
  const [a, b] = frameworkPair();
  return [
    { name: a.name, line: lines[0], src: '/art/shelf/story.webp', srcSet: shelfArtSet('story') },
    { name: b.name, line: lines[1], src: '/art/shelf/action.webp', srcSet: shelfArtSet('action') },
  ];
}

export interface ShelfPageProps {
  readonly stage: Stage;
  readonly view: View;
  readonly games?: readonly ShelfGame[];
  readonly agentSource?: HandoffContext;
  readonly prevHref?: string;
  readonly nextHref?: string;
  /** The masthead link marked current: the stage's first link (default) or 'showcase' on /showcase/. */
  readonly mastCurrent?: MastCurrent;
  /** Rendered before the masthead (the cover's arrival veil). */
  readonly before?: ReactNode;
  readonly children: ReactNode;
}

export function ShelfPage({ stage, view, games, agentSource, prevHref, nextHref, mastCurrent = 'first', before, children }: ShelfPageProps) {
  return (
    <ShelfRuntime
      stage={stage}
      view={view}
      catalog={catalog()}
      real={realGame()}
      {...(games ? { games } : {})}
      {...(agentSource ? { agentSource } : {})}
      {...(prevHref ? { prevHref } : {})}
      {...(nextHref ? { nextHref } : {})}
    >
      {before}
      <Masthead stage={stage} home={view === 'home'} current={mastCurrent} />
      <main id="main" tabIndex={-1}>
        {children}
      </main>
    </ShelfRuntime>
  );
}
