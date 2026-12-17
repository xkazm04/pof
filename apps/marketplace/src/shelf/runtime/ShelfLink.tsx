'use client';
// The shelf's one link: next/link with viewport prefetch off, plus a prefetch on intent (pointer over, focus or
// touch start), deduped per address. A page load therefore fetches no other route's payload or art; a turn the reader
// has shown intent for is served from the router cache. Needs scripts/flatten-segments.mjs (see ShelfRuntime).
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { ComponentProps } from 'react';

const asked = new Set<string>();

export function ShelfLink({ href, onPointerEnter, onFocus, onTouchStart, ...rest }: ComponentProps<typeof Link>) {
  const router = useRouter();
  const intent = () => {
    if (typeof href !== 'string' || asked.has(href)) return;
    asked.add(href);
    router.prefetch(href);
  };
  return (
    <Link
      {...rest}
      href={href}
      prefetch={false}
      onPointerEnter={(e) => {
        intent();
        onPointerEnter?.(e);
      }}
      onFocus={(e) => {
        intent();
        onFocus?.(e);
      }}
      onTouchStart={(e) => {
        intent();
        onTouchStart?.(e);
      }}
    />
  );
}
