import { Suspense } from 'react';
import type { Metadata } from 'next';
import { DecideApp } from '@/components/decide/DecideApp';
import { LoadingRow } from '@/components/ui/LoadingRow';

export const metadata: Metadata = { title: 'Decision Studio · Poof' };

/** `/decide?g=<gameId>[&d=<dimension>]` - the Decision Studio: compare variants of a design decision and settle it. */
export default function DecidePage() {
  return (
    <Suspense fallback={<LoadingRow label="Opening the Decision Studio…" />}>
      <DecideApp />
    </Suspense>
  );
}
