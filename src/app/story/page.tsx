import type { Metadata } from 'next';
import { StoryMap } from '@/components/story/StoryMap';
import { oneOf, pageBack, placeOf, type Query } from '@/lib/floor/pageBack';
import { floorGame } from '@/lib/floor/read/game';
import { HOME_RETURN } from '@/lib/shell/surfaces';
import styles from '@/components/story/StoryPage.module.css';

export const metadata: Metadata = {
  title: 'Story map · Poof',
  description: 'Every act, quest, choice and ending of a story on one wheel, with what each choice changes.',
};

/**
 * /story?g=<game>&from=<floor place>: the game's campaign when Poof can compose one from its quest packages, else the
 * imported `pof.storygraph/1` stories. Without a game: every imported story. Declared in `src/lib/shell/surfaces.ts`.
 */
export default async function StoryPage({ searchParams }: { searchParams: Promise<Query> }) {
  const q = await searchParams;
  const asked = oneOf(q.g);
  const game = asked ? floorGame(asked, { snapshot: null }) : null;
  const gameId = game?.ok ? game.data.id : null;
  const back = gameId ? pageBack(gameId, placeOf(oneOf(q.from))) : null;
  return (
    <div className={`flex h-dvh flex-col ${styles.page}`}>
      <div className={`flex justify-end px-6 pt-4 ${styles.back}`}>
        <a
          href={back?.href ?? HOME_RETURN.href}
          aria-label={back ? undefined : HOME_RETURN.ariaLabel}
          className="focus-ring text-xs text-text-muted underline underline-offset-4 hover:text-text"
        >
          {back?.label ?? HOME_RETURN.label}
        </a>
      </div>
      <div className="min-h-0 flex-1">
        <StoryMap campaign={game?.ok && game.data.dataIds.includes('gtai') ? gameId : null} />
      </div>
    </div>
  );
}
