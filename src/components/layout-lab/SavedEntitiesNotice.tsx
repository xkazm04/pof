'use client';

import { InlineErrorRetry } from '@/components/ui/InlineErrorRetry';
import { readPersistedEntities, usePersistedEntityRead } from './hooks/usePersistedEntityHydration';

/**
 * The saved entities could not be read, so a list beside this may lack them. A game without code seeds has only
 * saved entities: without this line its catalogs read as empty. Nothing is rendered while the last read was good.
 */
export function SavedEntitiesNotice() {
  const error = usePersistedEntityRead((s) => s.error);
  if (!error) return null;
  return (
    <InlineErrorRetry className="shrink-0 m-2"
      message={`Couldn't read the saved entities, so this list may be incomplete: ${error}`}
      onRetry={() => void readPersistedEntities()} />
  );
}
