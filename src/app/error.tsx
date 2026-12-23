'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { AlertTriangle, RefreshCw, RotateCcw } from 'lucide-react';
import { logger } from '@/lib/logger';
import { HOME_RETURN, resolveSurface } from '@/lib/shell/surfaces';

/**
 * The app's only error boundary: there is no `global-error.tsx` and no per-page `error.tsx`, so this catches a throw on
 * every page. What it says is derived from the address (`@/lib/shell/surfaces`): it names the page the person was on,
 * and promises something about their work only where that is true. An address no page claims gets words that guess nothing.
 *
 * It never tries again by itself: a silent loop would hide a fault that repeats. Rendering again and reloading are both
 * the person's act, and the tests pin that.
 */
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const pathname = usePathname();
  const surface = resolveSurface(pathname);
  const { headline, body, stateClaim } = surface.crash;

  useEffect(() => {
    logger.error(`[app/error] ${surface.name} (${pathname ?? 'unknown path'}) crashed:`, error);
  }, [error, pathname, surface.name]);

  return (
    <div className="min-h-screen flex items-center justify-center p-8" role="alert" style={{ ['--focus-accent' as string]: 'var(--setup)' }}>
      <div className="max-w-xl w-full">
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-12 h-12 rounded-xl bg-red-500/10 border border-red-500/20 flex items-center justify-center mb-4">
            <AlertTriangle className="w-6 h-6 text-red-400" aria-hidden="true" />
          </div>
          <h1 className="text-lg font-semibold text-text mb-1">{headline}</h1>
          <p className="text-sm text-text-muted">{body}</p>
          {stateClaim && <p className="text-xs text-text-muted mt-2">{stateClaim}</p>}
        </div>

        <div className="rounded-lg border border-border bg-surface/50 p-3 mb-4">
          <p className="text-xs text-red-400 font-mono break-all">{error.name}: {error.message}</p>
          {error.digest && (
            <p className="text-xs text-text-muted font-mono mt-2">digest: {error.digest}</p>
          )}
          {error.stack && (
            <pre className="text-xs text-text-muted font-mono whitespace-pre-wrap max-h-40 overflow-y-auto leading-relaxed mt-2">
              {error.stack.split('\n').slice(1, 8).map((l) => l.trim()).join('\n')}
            </pre>
          )}
        </div>

        <div className="flex items-center justify-center gap-2">
          <button
            type="button"
            onClick={reset}
            className="flex items-center gap-2 px-4 py-2 rounded-lg bg-surface-hover text-text text-sm font-medium border border-border-bright hover:bg-border-bright transition-colors focus-ring"
          >
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            Try rendering again
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="flex items-center gap-2 px-3 py-2 rounded-lg bg-transparent text-text-muted text-sm border border-border hover:bg-surface-hover transition-colors focus-ring"
          >
            <RotateCcw className="w-4 h-4" aria-hidden="true" />
            Reload the page
          </button>
          {/* Never on the start page: it would point at itself. */}
          {!surface.isHome && (
            <a
              href={HOME_RETURN.href}
              aria-label={HOME_RETURN.ariaLabel}
              className="flex items-center gap-2 px-3 py-2 rounded-lg bg-transparent text-text-muted text-sm border border-border hover:bg-surface-hover transition-colors focus-ring"
            >
              {HOME_RETURN.label}
            </a>
          )}
        </div>
      </div>
    </div>
  );
}
