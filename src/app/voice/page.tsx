import type { Metadata } from 'next';
import { VoicePage } from '@/components/voice/VoicePage';
import { oneOf, type Query } from '@/lib/floor/pageBack';
import { openWorkroom } from '@/lib/workroom/openWorkroom';

export const metadata: Metadata = {
  title: 'Voice · Poof',
  description: 'A game\'s voice takes to approve and its parts to cast.',
};

/** /voice?g=<game>&from=<floor place>[&cast=<character>]. Declared in `src/lib/shell/surfaces.ts`. */
export default async function Voice({ searchParams }: { searchParams: Promise<Query> }) {
  const q = await searchParams;
  return <VoicePage {...openWorkroom('voice', q)} cast={oneOf(q.cast)} />;
}
