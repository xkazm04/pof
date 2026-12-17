// STUB (WP-S0). WP-SHELF replaces this file with the genre spread of one framework.
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getFrameworkIds, getPlatform } from '@m/data/load';

export const dynamicParams = false;

export function generateStaticParams() {
  return getFrameworkIds().map((framework) => ({ framework }));
}

export default async function MakeFramework({ params }: PageProps<'/make/[framework]'>) {
  const { framework } = await params;
  const f = getPlatform().frameworks.find((x) => x.id === framework);
  if (!f) notFound();
  return (
    <main className="house">
      <h1>{f.name}</h1>
      <p>Genre spread: placeholder until the shelf port lands.</p>
      <Link href="/">Home</Link>
    </main>
  );
}
