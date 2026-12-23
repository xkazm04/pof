import type { Metadata } from 'next';
import { StoryMap } from '@/components/story/StoryMap';
import { HOME_RETURN } from '@/lib/shell/surfaces';
import styles from '@/components/story/StoryPage.module.css';

export const metadata: Metadata = {
  title: 'Story map · Poof',
  description: 'Every act, quest, choice and ending of a story on one wheel, with what each choice changes.',
};

/**
 * /story — the story map: imported `pof.storygraph/1` graphs drawn in the Orrery.
 * Declared in `src/lib/shell/surfaces.ts` so the lab header and search offer it.
 */
export default function StoryPage() {
  return (
    <div className={`flex h-dvh flex-col ${styles.page}`}>
      <div className={`flex justify-end px-6 pt-4 ${styles.back}`}>
        <a
          href={HOME_RETURN.href}
          aria-label={HOME_RETURN.ariaLabel}
          className="focus-ring text-xs text-text-muted underline underline-offset-4 hover:text-text"
        >
          {HOME_RETURN.label}
        </a>
      </div>
      <div className="min-h-0 flex-1">
        <StoryMap />
      </div>
    </div>
  );
}
