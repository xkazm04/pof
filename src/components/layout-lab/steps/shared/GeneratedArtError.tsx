'use client';

import { InlineErrorRetry } from '@/components/ui/InlineErrorRetry';
import type { GeneratedAssetsRead } from './useGeneratedImageAssets';

/** Above a candidate gallery: a produce waits for the list, or the list could not be READ, which is not the same as having no art. */
export function GeneratedArtError({ read, waiting = false }: { read: GeneratedAssetsRead; waiting?: boolean }) {
  if (waiting) return <p role="status" style={{ margin: '0 0 10px', fontSize: 14, color: 'var(--lab-muted)' }}>Waiting for the list of generated art</p>;
  if (!read.error) return null;
  return (
    <div style={{ marginBottom: 10 }}>
      <InlineErrorRetry dense onRetry={read.retry}
        message={`The generated art for this step could not be read (${read.error}). A produce now would record placeholders.`} />
    </div>
  );
}
