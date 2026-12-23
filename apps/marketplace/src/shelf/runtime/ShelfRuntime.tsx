'use client';
// The client half of every shelf page. The page itself is server-rendered markup; this wraps it and adds
// what the prototype's scripts did around that markup (core.js, main.js):
//  - the window stack and the agent dialog, and the delegated actions of server-rendered controls
//    (`data-act`: agent, real, cert:<id>) and page links (`data-turn`: a page turn into the next route);
//  - the keyboard: Escape goes up a page, arrows step genres or move between panels, `/` finds search;
//  - sections that print in as they scroll into view, the cover's lean toward the pointer, ink puffs.
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { AgentDialog } from '../agent/AgentDialog';
import type { HandoffContext } from '../agent/handoff';
import { openAgent } from '../agent/openAgent';
import { isAdult, type Catalog } from '../format';
import { LayerDialog } from '../layers/LayerDialog';
import type { LayerKey } from '../layers/types';
import { useLayerStack } from '../layers/useLayerStack';
import type { RealGame, ShelfGame, Stage, View } from '../types';
import { ShelfContext, type ShelfContextValue, type ShelfEvent } from './context';
import { ringStep } from './keys';
import { prefersReducedMotion, puff } from './motion';
import { watchRestingLoops } from './restingLoops';
import { go, routeCommitted, type Carry } from './navigate';
import { trackPresses, type TurnKind } from './pageTurn';

export interface ShelfRuntimeProps {
  readonly stage: Stage;
  readonly view: View;
  readonly catalog: Catalog;
  /** The games whose windows can open on this page (none on stage A). */
  readonly games?: readonly ShelfGame[];
  readonly real: RealGame;
  /** What the agent hand-off carries when opened from this page (a genre scene, a spread). */
  readonly agentSource?: HandoffContext;
  /** Arrow-key neighbours on a genre scene. */
  readonly prevHref?: string;
  readonly nextHref?: string;
  readonly children: ReactNode;
}

const TURNS: readonly TurnKind[] = ['ink', 'back', 'slide', 'stage'];
const asTurn = (v: string | undefined): TurnKind => (TURNS as readonly string[]).includes(v ?? '') ? (v as TurnKind) : 'ink';

/** The art that travels with a link (`data-carry`), resolved before the turn starts. */
function carryOf(link: HTMLElement): Carry | null {
  const spec = link.dataset.carry;
  if (!spec) return null;
  const [kind, arg = ''] = spec.split(':');
  const q = (s: string) => document.querySelector(s);
  switch (kind) {
    case 'panel':
      return { from: link.querySelector('.key'), to: () => q('.genre img') };
    case 'genre':
      return { from: link.querySelector('img'), to: () => q('.genre-hero>img') };
    case 'up-home':
      return { from: q('.genre img'), to: () => q(`.panel.p${arg} .key`) };
    case 'up-spread':
      return { from: q('.genre-hero>img'), to: () => q(`.genre[data-genre="${arg}"] img`) };
    default:
      return null;
  }
}

const anyDialogOpen = () => !!document.querySelector('dialog[open]');

export function ShelfRuntime({ stage, view, catalog, games = [], real, agentSource, prevHref, nextHref, children }: ShelfRuntimeProps) {
  const router = useRouter();
  const pathname = usePathname();
  const layers = useLayerStack();
  const [adult, setAdult] = useState(false);
  const listeners = useRef(new Set<(e: ShelfEvent) => void>());
  const gameMap = useMemo(() => new Map(games.map((g) => [g.id, g])), [games]);
  /** An island's narrower hand-off context (the store's genre filter); wins over the page's while set. */
  const islandSource = useRef<HandoffContext | undefined>(undefined);
  const setAgentSource = useCallback((source: HandoffContext | undefined) => {
    islandSource.current = source;
  }, []);

  useLayoutEffect(() => {
    routeCommitted(pathname);
  }, [pathname]);

  const emit = useCallback((e: ShelfEvent) => {
    for (const l of listeners.current) l(e);
  }, []);

  const { open: openLayer } = layers;
  const open = useCallback(
    (key: LayerKey, arg: string, origin?: Element | null) => {
      // Game windows exist only where the game is on the shelf (never on stage A, adult games only unlocked).
      if (/^g\d/.test(arg)) {
        const g = gameMap.get(arg);
        if (stage === 'A' || !g || (isAdult(g) && !adult)) return;
      }
      openLayer(key, arg, origin);
    },
    [adult, gameMap, openLayer, stage],
  );

  const value = useMemo<ShelfContextValue>(
    () => ({
      stage,
      catalog,
      games: gameMap,
      adult,
      lockAdult: () => setAdult(false),
      open,
      on: (l) => {
        listeners.current.add(l);
        return () => listeners.current.delete(l);
      },
      setAgentSource,
    }),
    [adult, catalog, gameMap, open, setAgentSource, stage],
  );

    // Delegated actions of the server-rendered markup, and page links that turn the page.
  useEffect(() => {
    trackPresses();
    const onClick = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const target = e.target as Element | null;
      const actor = target?.closest<HTMLElement>('[data-act]');
      if (actor) {
        const [key, arg = ''] = (actor.dataset.act ?? '').split(':');
        if (key === 'agent') {
          const source = islandSource.current ?? agentSource;
          openAgent(source ? { source } : {});
        }
        else if (key === 'real') open('real', arg || '0', actor);
        else if (key === 'cert') open('cert', arg, actor);
        else if (key === 'top') window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'instant' : 'smooth' });
        return;
      }
      const link = target?.closest<HTMLAnchorElement>('a[data-turn]');
      if (!link) return;
      const url = new URL(link.href, location.href);
      if (url.origin !== location.origin) return;
      e.preventDefault();
      if (url.pathname === location.pathname) {
        window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'instant' : 'smooth' });
        return;
      }
      go(router, url.pathname, {
        kind: asTurn(link.dataset.turn),
        replace: link.dataset.replace !== undefined,
        up: link.dataset.up !== undefined,
        origin: link,
        carry: stage === 'A' ? carryOf(link) : null,
      });
    };
    // Capture phase on window: before next/link's own handler, which stands down on defaultPrevented.
    window.addEventListener('click', onClick, true);
    return () => window.removeEventListener('click', onClick, true);
  }, [agentSource, open, router, stage]);

  // Prefetch happens on intent only (./ShelfLink: pointer over, focus, touch start), never on sight. The export's
  // payload files get the dotted names the router asks for from scripts/flatten-segments.mjs (run by `npm run build`).
  // A page turn that has not committed within WAIT_CUE_MS shows a small waiting cue (./waitCue).



  // Keys outside a window (prototype `keys`).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (/INPUT|TEXTAREA|SELECT/.test(t?.tagName ?? '') || e.ctrlKey || e.altKey || e.metaKey || anyDialogOpen()) return;
      const search = document.querySelector<HTMLInputElement>('.search input');
      if (e.key === '/' && search) {
        e.preventDefault();
        search.focus();
        return;
      }
      if (e.key === 'Escape' && view !== 'home') {
        document.querySelector<HTMLElement>('a[data-return]')?.click();
        return;
      }
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      const inc = e.key === 'ArrowRight' ? 1 : -1;
      if (view === 'idea') {
        const href = inc > 0 ? nextHref : prevHref;
        if (href) go(router, href, { kind: 'slide', replace: true });
        return;
      }
      if (view === 'home' && stage === 'B') return; // the poster island steps its own covers
      const items = [...document.querySelectorAll<HTMLElement>('.panel,.genre')];
      if (items.length) items[ringStep(items.indexOf(document.activeElement as HTMLElement), inc, items.length)]?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [nextHref, prevHref, router, stage, view]);

  // Looping demo drawings pause while off-screen (restingLoops marks each .demo data-seen).
  useEffect(() => watchRestingLoops(), [pathname]);

  // Anything marked prints in as it scrolls into view.
  useEffect(() => {
    const waiting = [...document.querySelectorAll('[data-reveal]:not(.printed)')];
    if (prefersReducedMotion() || !('IntersectionObserver' in window)) {
      for (const n of waiting) n.classList.add('printed');
      return;
    }
    const watcher = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          entry.target.classList.add('printed');
          watcher.unobserve(entry.target);
        }
      },
      { threshold: 0.12 },
    );
    for (const n of waiting) watcher.observe(n);
    return () => watcher.disconnect();
  }, []);

  // The cover art leans toward the pointer; a press leaves a puff of ink.
  useEffect(() => {
    let frame = 0;
    const onMove = (e: PointerEvent) => {
      if (stage !== 'A' || view !== 'home' || e.pointerType === 'touch' || frame || prefersReducedMotion()) return;
      frame = requestAnimationFrame(() => {
        frame = 0;
        const duo = document.querySelector<HTMLElement>('.first-screen .duo');
        if (!duo) return;
        const r = duo.getBoundingClientRect();
        duo.style.setProperty('--px', ((e.clientX - r.left) / r.width - 0.5).toFixed(3));
        duo.style.setProperty('--py', ((e.clientY - r.top) / r.height - 0.5).toFixed(3));
      });
    };
    const onPress = (e: MouseEvent) => {
      const b = (e.target as Element | null)?.closest?.('.primary,.nav-cta,.quick button,[data-puff]');
      if (b && e.detail) puff(e.clientX, e.clientY, 64, 'puff');
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('click', onPress, true);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('click', onPress, true);
    };
  }, [stage, view]);

  return (
    <ShelfContext.Provider value={value}>
      <div className="shelf" data-stage={stage} data-view={view}>
        {children}
      </div>
      <LayerDialog
        layers={layers}
        stage={stage}
        catalog={catalog}
        games={gameMap}
        real={real}
        onTag={(tag) => {
          layers.close(false);
          emit({ type: 'tag', tag });
        }}
        onAdult={() => {
          setAdult(true);
          layers.close(false);
          emit({ type: 'adult' });
        }}
      />
      <AgentDialog />
    </ShelfContext.Provider>
  );
}
