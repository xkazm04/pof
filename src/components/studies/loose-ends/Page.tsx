import { useState } from 'react';
import { NetDoor } from '@/components/floor/net/GameNet';
import page from '@/components/floor/shared/Page.module.css';
import { END_KINDS, type EndKind } from '@/lib/studies/loose-ends/ends';
import type { LooseEndsAnswer } from '@/lib/studies/loose-ends/study';
import type { StudyPageProps } from '@/lib/studies/world';
import styles from './Page.module.css';

const kinds: Record<EndKind, { label: string; advice: string }> = {
  missing: { label: 'Missing references', advice: 'An entry names a missing target. Add the target or correct the reference.' },
  waiting: { label: 'Waiting decisions', advice: 'Other entries depend on an unresolved decision. Review the decision and what depends on it.' },
  twice: { label: 'Possible duplicates', advice: 'These entries have similar names. Check whether they need distinct names or should be merged.' },
  empty: { label: 'Empty records', advice: 'Other entries rely on a blank record. Fill it in or update the references.' },
  alone: { label: 'Unlinked records', advice: 'These records have no links in a collection where links are common. Check what each should connect to.' },
};

type Related = LooseEndsAnswer['ends'][number]['others'];

function RelatedList({ others }: { others: Related }) {
  return <ul className={styles.related}>{others.map(({ node, name, href }) =>
    <li key={node}><NetDoor name={name} href={href} /></li>)}</ul>;
}

function FoldedRelated({ others }: { others: Related }) {
  const [open, setOpen] = useState(false);
  return <details onToggle={(event) => setOpen(event.currentTarget.open)}>
    <summary>Related entries ({others.length})</summary>
    {open && <RelatedList others={others} />}
  </details>;
}

export default function Page({ data, busy, query, ask }: StudyPageProps) {
  const { counts, ends, more } = data as LooseEndsAnswer;
  const kind = query.get('kind');
  const offset = Number(query.get('offset') ?? '0');
  const limit = Number(query.get('limit') ?? '100');
  const any = END_KINDS.some((key) => counts[key] > 0);

  return <section className={page.study} aria-label="Loose ends results" aria-busy={busy}>
    <div className={`${page.sums} ${styles.filters}`} role="group" aria-label="Filter loose ends">
      {END_KINDS.map((key) => <button key={key} type="button" aria-pressed={kind === key} aria-disabled={busy}
        onClick={() => { if (!busy) ask({ kind: kind === key ? null : key, offset: null }); }}>
        <strong>{counts[key]}</strong> {kinds[key].label}
      </button>)}
    </div>
    {busy && <p role="status" className={page.say}>Reading loose ends…</p>}
    {!any && <p role="status" className={page.say}>Nothing is loose. The study checked the game net, record contents, and names across records, lore, characters, quests and acts.</p>}
    {any && ends.length === 0 && <p role="status" className={page.say}>No loose ends on this page.</p>}
    {END_KINDS.map((key) => {
      const rows = ends.filter((end) => end.kind === key);
      if (!rows.length) return null;
      return <section key={key} className={page.found}>
        <h2>{kinds[key].label}</h2>
        <p>{kinds[key].advice}</p>
        <ul className={styles.rows}>{rows.map(({ node, name, href, says, others }) =>
          <li key={node}>
            <strong><NetDoor name={name} href={href} /></strong>
            <p>{says}</p>
            {others.length > 3 ? <FoldedRelated others={others} /> : others.length > 0 && <RelatedList others={others} />}
          </li>)}</ul>
      </section>;
    })}
    {(offset > 0 || more > 0) && <nav className={page.facts} aria-label="Loose ends pages">
      <button className={page.again} type="button" aria-disabled={busy || offset === 0}
        onClick={() => { if (!busy && offset > 0) ask({ offset: offset > limit ? String(offset - limit) : null }); }}>
        Previous page
      </button>
      {ends.length > 0 && <span aria-live="polite">Showing {offset + 1}–{offset + ends.length}</span>}
      <button className={page.again} type="button" aria-disabled={busy || more === 0}
        onClick={() => { if (!busy && more > 0) ask({ offset: String(offset + limit) }); }}>
        Show more
      </button>
    </nav>}
  </section>;
}
