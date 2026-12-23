'use client';

import { InlineErrorRetry } from '@/components/ui/InlineErrorRetry';
import type { GeneratedAssetsRead } from './useGeneratedImageAssets';

/** Above a candidate gallery: the generated art could not be READ, which is not the same as having none. */
export function GeneratedArtError({ read }: { read: GeneratedAssetsRead }) {
  if (!read.error) return null;
  return (
    <div style={{ marginBottom: 10 }}>
      <InlineErrorRetry dense onRetry={read.retry}
        message={`The generated art for this step could not be read (${read.error}). A produce now would record placeholders.`} />
    </div>
  );
}
