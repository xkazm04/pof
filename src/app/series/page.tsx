import type { Metadata } from 'next';
import { SeriesIndex } from '@/components/series/SeriesPage';
import '@/components/floor/tokens/tokens.generated.css';
import '@/components/floor/tokens/fonts.css';

export const metadata: Metadata = { title: 'Series · Poof' };

export default function Page() {
  return <SeriesIndex />;
}
