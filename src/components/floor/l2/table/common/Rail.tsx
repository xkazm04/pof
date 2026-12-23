'use client';

/**
 * The right column of a rules page: the records that use it, where production stands (`Production`, the list every
 * record shares). No list of neighbours: the pager walks the list the reader came from.
 */
import type { ReactNode } from 'react';
import type { RuleStep } from '@/lib/floor/model/l2/rules';
import type { Link } from '../../connections';
import { LinksRow, Section } from '../../parts';
import Production from '../../Production';
import s from './Rules.module.css';

/** The records linked to this one: one under the other in the side column, in a row where there is room. */
export function Links({ links, title, onOpen }: { links: readonly Link[]; title: string; onOpen: (kind: string, key: string) => void }) {
  return links.length ? <Section title={title} count={links.length}><div className={s.railLinks}><LinksRow links={links} onOpen={onOpen} /></div></Section> : null;
}

export function Rail({ steps, links, linksTitle, onOpen, unread }: {
  steps: readonly RuleStep[]; links: readonly Link[]; linksTitle: string;
  onOpen: (kind: string, key: string) => void;
  /** Said when the list the links are looked up in could not be read. */
  unread?: ReactNode;
}) {
  return (
    <div className={s.railInner}>
      <Links links={links} title={linksTitle} onOpen={onOpen} />
      {unread}
      <Production steps={steps} />
    </div>
  );
}
