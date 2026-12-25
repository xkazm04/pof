'use client';

/** What `/` shows when Poof ran here before and the file with the games is gone. */
import '../tokens/tokens.generated.css';
import type { Copies } from '../shell/copies/client';
import { MissingNotice } from '../shell/copies/MissingNotice';
import { usePageTitle, poofTitle } from '../shell/pageTitle';
import s from './HomeNotice.module.css';

const TITLE = 'The file with your games is missing';

export function HomeMissing({ copies }: { copies: Copies }) {
  usePageTitle(poofTitle(TITLE));
  return (
    <main className={s.root} data-floor-theme="universal" data-testid="home-missing">
      <div className={s.page}>
        <h1>{TITLE}</h1>
        <MissingNotice copies={copies} />
      </div>
    </main>
  );
}
