'use client';

/**
 * The Studio view — a placeholder until Phase B of spark game-cockpit. It says what is coming and offers no
 * controls: nothing here pretends to work.
 */
export function StudioView({ gameTitle }: { gameTitle: string }) {
  return (
    <section data-testid="studio-view" aria-labelledby="studio-title"
      style={{ flex: 1, minHeight: 0, display: 'grid', placeItems: 'center', padding: 'var(--lab-s6)' }}>
      <div style={{ maxWidth: 520, display: 'grid', gap: 'var(--lab-s2)', textAlign: 'center' }}>
        <h2 id="studio-title" style={{ margin: 0, fontSize: 'var(--lab-fs-lg)', color: 'var(--lab-ink-deep)' }}>
          Studio — design sessions with the assistant arrive in Phase B
        </h2>
        <p style={{ margin: 0, fontSize: 'var(--lab-fs-sm)', color: 'var(--lab-muted)' }}>
          You will talk {gameTitle}&apos;s design through with the assistant here, and what you settle becomes canon and briefs for the lanes.
        </p>
      </div>
    </section>
  );
}
