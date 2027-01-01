'use client';

/**
 * The checks the game runs on itself, first in the room Tech: the verdict of the newest run of each, which version of the
 * game it ran on, and when. Only a pass on the version the game is at now has the mark of a pass; a failure keeps its mark
 * until the same check passes. A line opens to the check's own words and the file they were read from.
 */
import type { FloorL1, GameCheckLine } from '@/lib/floor/types';
import { hallDate } from '../../hall/format';
import { fmt, norm } from '../model/text';
import { Icon } from '../parts/Icon';
import s from './tech.module.css';

type Checks = NonNullable<FloorL1['checks']>;

export const checkMatches = (c: GameCheckLine, query: string): boolean => !query || norm(`${c.label} ${c.said ?? ''} ${c.why ?? ''}`).includes(query);

function verdictOf(c: GameCheckLine): { mark: string; word: string; tone?: 'bad' | 'then' } {
  if (!c.result) return { mark: '!', word: 'Unreadable', tone: 'bad' };
  if (c.result === 'failed') return { mark: '\u00D7', word: 'Failed', tone: 'bad' };
  if (c.result === 'unverifiable') return { mark: '?', word: 'Unverifiable', tone: 'then' };
  return c.on === 'now' ? { mark: '\u25CF', word: 'Passed' } : { mark: '\u25CB', word: 'Passed then', tone: 'then' };
}

/** Which version of the game a result is about, in words. */
export function versionOf(c: GameCheckLine): string {
  if (!c.result) return 'No result can be read';
  if (c.on === 'now') return 'The game as it is now';
  if (c.on === 'older' && c.behind) return `${fmt(c.behind)} ${c.behind === 1 ? 'commit' : 'commits'} ago`;
  return c.on === 'elsewhere' ? 'A version that is not in the game\u2019s history' : 'Not known which version';
}

/** How the checks stand, for the heading and the mast; a figure of 0 is left out. */
export function checkCounts({ items }: Checks): { key: string; n: number; label: string }[] {
  const n = (test: (c: GameCheckLine) => boolean) => items.filter(test).length;
  return [
    { key: 'failed', n: n((c) => c.result === 'failed'), label: 'failed' },
    { key: 'unread', n: n((c) => !c.result), label: 'unreadable' },
    { key: 'unverifiable', n: n((c) => c.result === 'unverifiable'), label: 'unverifiable' },
    { key: 'passed', n: n((c) => c.result === 'passed' && c.on === 'now'), label: 'passed' },
    { key: 'then', n: n((c) => c.result === 'passed' && c.on !== 'now'), label: 'passed before, may not now' },
  ].filter((x) => x.n > 0);
}

export function GameChecks({ checks, shown }: { checks: Checks; shown: readonly GameCheckLine[] }) {
  return (
    <section data-role="l1-checks">
      <h2>The game&rsquo;s own checks<span>{checkCounts(checks).map((x) => `${x.n} ${x.label}`).join(' \u00B7 ')}</span></h2>
      {shown.map((c, i) => {
        const v = verdictOf(c);
        return (
          <details key={c.key} className={s.line} data-check="">
            <summary data-pick={i}>
              <span className={s.state} data-miss={v.tone === 'bad' || undefined} data-then={v.tone === 'then' || undefined}><i aria-hidden="true">{v.mark}</i>{v.word}</span>
              <b>{c.label}</b>
              <span className={s.version}>{versionOf(c)}</span>
              <span className={s.date}>{c.at ? hallDate(c.at) : 'No date'}</span>
              <Icon name="more" size={14} />
            </summary>
            <p>{c.said ?? c.why ?? 'The check says nothing more.'}</p>
            <p className={s.from}>{[
              c.said && c.result === 'unverifiable' ? c.why : '',
              c.counts ? `${fmt(c.counts.passed)} passed, ${fmt(c.counts.failed)} failed, ${fmt(c.counts.skipped)} skipped.` : '',
              c.on === 'older' || c.on === 'elsewhere' ? 'It has to run again to say anything about the game as it is now.' : '',
              `Read from ${c.file}${c.commit ? `, written at commit ${c.commit}` : ''}.`,
            ].filter(Boolean).join(' ')}</p>
          </details>
        );
      })}
      {!shown.length && <p className={s.none}>No check has these words.</p>}
      {checks.left ? <p className={s.none}>{`${fmt(checks.left)} more are in the folder.`}</p> : null}
    </section>
  );
}
