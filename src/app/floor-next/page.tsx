import type { Metadata } from 'next';
import { Archivo, Literata } from 'next/font/google';
import { FloorNext, type View } from '@/components/floor-next/FloorNext';
import { isWellFormedGameId } from '@/lib/games/types';

const wide = Archivo({ subsets: ['latin'], axes: ['wdth'], variable: '--font-play' });
const read = Literata({ subsets: ['latin'], axes: ['opsz'], variable: '--font-read' });

export const metadata: Metadata = { title: 'Floor Plan, three prototypes' };

const VIEW: Readonly<Record<string, View>> = { play: 'play', answer: 'answer', dial: 'dial' };
type Query = Promise<Record<string, string | string[] | undefined>>;

/** /floor-next?v=<play|answer|dial>&g=<game>: throwaway L0 prototypes on live data. Declared in `src/lib/shell/surfaces.ts`. */
export default async function Page({ searchParams }: { searchParams: Query }) {
  const { g, v } = await searchParams;
  return (
    <div className={`${wide.variable} ${read.variable}`}>
      <FloorNext gameId={typeof g === 'string' && isWellFormedGameId(g) ? g : 'rtai'} view={(typeof v === 'string' && VIEW[v]) || 'play'} />
    </div>
  );
}
