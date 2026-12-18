'use client';

/** One view block, drawn by its type in the density asked for (a room at rest, or the hall). */
import type { ViewBlock } from '@pof-std/contracts';
import { AsksBlock } from './AsksBlock';
import { BarsBlock } from './BarsBlock';
import { CardsBlock } from './CardsBlock';
import { ChecklistBlock } from './ChecklistBlock';
import { ChipsBlock } from './ChipsBlock';
import { FactsBlock } from './FactsBlock';
import { FigureBlock } from './FigureBlock';
import { ImagesBlock } from './ImagesBlock';
import { ProgressBlock } from './ProgressBlock';
import { StepsBlock } from './StepsBlock';
import { SwatchesBlock } from './SwatchesBlock';
import { TallyBlock } from './TallyBlock';
import { TextBlock } from './TextBlock';
import { TrendBlock } from './TrendBlock';
import type { Density } from './blockContext';

export function Block({ b, density }: { b: ViewBlock; density: Density }) {
  switch (b.type) {
    case 'figure': return <FigureBlock b={b} density={density} />;
    case 'text': return <TextBlock b={b} density={density} />;
    case 'facts': return <FactsBlock b={b} density={density} />;
    case 'chips': return <ChipsBlock b={b} density={density} />;
    case 'steps': return <StepsBlock b={b} density={density} />;
    case 'checklist': return <ChecklistBlock b={b} density={density} />;
    case 'images': return <ImagesBlock b={b} density={density} />;
    case 'cards': return <CardsBlock b={b} density={density} />;
    case 'bars': return <BarsBlock b={b} density={density} />;
    case 'swatches': return <SwatchesBlock b={b} density={density} />;
    case 'progress': return <ProgressBlock b={b} density={density} />;
    case 'tally': return <TallyBlock b={b} density={density} />;
    case 'trend': return <TrendBlock b={b} density={density} />;
    case 'asks': return density === 'hall' ? <AsksBlock b={b} /> : null;
  }
}

/** Blocks that need the hall's full width. */
export function isWide(b: ViewBlock): boolean {
  return (b.type === 'steps' && b.shape === 'spine') || (b.type === 'cards' && b.items.length > 4)
    || (b.type === 'images' && b.items.length > 6) || (b.type === 'bars' && b.items.length > 10)
    || b.type === 'tally' || (b.type === 'progress' && (b.parts?.length ?? 0) > 1);
}

/** The hall's blocks in a two-column flow (wide ones span both). */
export function HallBlocks({ blocks }: { blocks: ViewBlock[] }) {
  return (
    <div className="fp-hall-blocks" data-testid="fp-hall-blocks">
      {blocks.map((b, i) => (
        <div key={i} className="fp-hall-block" data-wide={isWide(b) || undefined}><Block b={b} density="hall" /></div>
      ))}
    </div>
  );
}
