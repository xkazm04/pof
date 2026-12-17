import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Page not found' };

export default function NotFound() {
  return (
    <main className="house">
      {/* eslint-disable-next-line @next/next/no-img-element -- static export, images are pre-sized */}
      <img src="/art/poof.svg" alt="Poof!" width={248} height={104} />
      <h1>Page not found</h1>
      <p>There is no page at this address.</p>
      <Link href="/">Back to Poof</Link>
    </main>
  );
}
