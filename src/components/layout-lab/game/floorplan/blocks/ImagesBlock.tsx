'use client';

/**
 * The game's own pictures as a labelled mood board: each tile tagged "in game" or "art target" (a target is drawn
 * quieter: it is where the art is going, not what ships). A room shows three thumbnails.
 */
import type { ViewBlock } from '@pof-std/contracts';
import { BlockTitle } from './BlockTitle';
import { ViewImage } from './ViewImage';
import { isTargetTag, type Density } from './blockContext';

type B = Extract<ViewBlock, { type: 'images' }>;

export function ImagesBlock({ b, density }: { b: B; density: Density }) {
  const room = density === 'room';
  const items = room ? b.items.slice(0, 3) : b.items;
  const targets = b.items.filter((i) => isTargetTag(i.tag)).length;
  const aside = targets ? `${b.items.length - targets} in game · ${targets} art ${targets === 1 ? 'target' : 'targets'}` : `${b.items.length} pictures`;
  return (
    <div className="fp-images" data-density={density} data-block="images">
      {!room && <BlockTitle title={b.title} aside={aside} />}
      <ul className="fp-image-grid" aria-label={b.title ?? 'Pictures'}>
        {items.map((it, i) => (
          <li key={`${it.label ?? ''}-${i}`}>
            <ViewImage refTo={it.ref} alt={[it.label ?? 'Picture', it.tag].filter(Boolean).join(', ')}
              width={room ? 58 : 132} height={room ? 58 : 112} tag={it.tag} label={room ? undefined : it.label} />
          </li>
        ))}
      </ul>
    </div>
  );
}
