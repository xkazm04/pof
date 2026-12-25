'use client';

/**
 * The way back to the owner's decisions when no plan opens, so the header's "This Poof" is not there: a damaged
 * database, or one that knows no game although copies of an earlier one are kept.
 */
import { useCopies } from '../shell/copies/client';
import { CopiesSection } from '../shell/copies/CopiesSection';
import { DamagedNotice } from '../shell/copies/DamagedNotice';
import { StartPoof } from '../shared/StartPoof';

export function HomeCopies({ unread }: { unread: boolean }) {
  const copies = useCopies();
  if (copies.status?.database.state === 'damaged') return <DamagedNotice copies={copies} />;
  if (unread) return <StartPoof />;
  return copies.status?.lastGood ? <CopiesSection /> : null;
}
