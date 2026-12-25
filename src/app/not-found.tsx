'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BrokenCard, actionClass } from '@/components/floor/shared/BrokenCard';
import s from './brokenPage.module.css';

/** An address no page has: it names the path that missed and leads to the Floor Plan. */
export default function NotFound() {
  const pathname = usePathname();
  return (
    <main className={s.page} data-floor-theme="universal">
      <BrokenCard title="No page at this address" actions={<Link className={actionClass} href="/">Open the Floor Plan</Link>}>
        <p>Poof has no page at <code>{pathname ?? 'this address'}</code>. Nothing failed and nothing was changed.</p>
      </BrokenCard>
    </main>
  );
}
