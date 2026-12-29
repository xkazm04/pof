'use client';

import { useId } from 'react';
import { Noted } from '@/components/ui/Noted';
import { NetDoor } from '@/components/floor/net/GameNet';
import page from '@/components/floor/shared/Page.module.css';
import { bookMarkdown, CHAPTERS, EMPTY_CHAPTER, type Book, type BookEntry } from '@/lib/studies/book/book';
import type { StudyPageProps } from '@/lib/studies/world';
import styles from './Page.module.css';

function saveBook(book: Book) {
  const url = URL.createObjectURL(new Blob([bookMarkdown(book)], { type: 'text/markdown;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = book.title + '.md';
  link.click();
  URL.revokeObjectURL(url);
}

function Entry({ entry, heading: Heading }: { entry: BookEntry; heading: 'h4' | 'h5' }) {
  return <div className={styles.entry}>
    <Heading><NetDoor name={entry.name} href={entry.href} /></Heading>
    {entry.state && <p className={styles.state}>{entry.state}</p>}
    {entry.text && <p className={styles.prose}>{entry.text}</p>}
    {!!entry.facts.length && <dl className={page.facts}>{entry.facts.map(([name, value], i) =>
      <div key={i}><dt>{name}</dt><dd>{value}</dd></div>)}</dl>}
    {!!entry.refs.length && <p>See:{' '}{entry.refs.map((ref, i) =>
      <span key={ref.node}>{i > 0 && ', '}<Noted note={ref.why}><span><NetDoor name={ref.name} href={ref.href} /></span></Noted></span>)}.</p>}
  </div>;
}

export default function Page({ data, busy, query, ask }: StudyPageProps) {
  const id = useId();
  const book = data && typeof data === 'object' && 'book' in data ? data.book as Book : undefined;
  if (!book) return <p role="status" className={page.say}>There is no design book to read yet.</p>;

  return <div className={`${page.study} ${styles.book}`}>
    <header className={styles.front}>
      <dl className={page.sums}><div><dt>Words</dt><dd>{book.words}</dd></div></dl>
      {book.gaps.length > 0 && <ul aria-label="Gaps in the book">{book.gaps.map((gap) =>
        <li key={gap.chapter}>{gap.says}</li>)}</ul>}
      <div className={page.controls}>
        <label>Read <select value={query.get('chapter') ?? ''}
          onChange={(event) => ask({ chapter: event.target.value || null })}>
          <option value="">All chapters</option>
          {CHAPTERS.map(([chapter, title]) => <option key={chapter} value={chapter}>{title}</option>)}
        </select></label>
        <button type="button" className={page.again} disabled={busy} onClick={() => saveBook(book)}>Save as a file</button>
        <button type="button" className={page.again} disabled={busy} onClick={() => window.print()}>Print</button>
      </div>
      {busy && <p role="status" className={page.say}>Reading the book&hellip;</p>}
    </header>
    <nav className={styles.contents} aria-label="Table of contents">
      <ul>{book.chapters.map((chapter) => <li key={chapter.id}>
        <a href={'#' + id + '-' + chapter.id}>{chapter.title}</a>
      </li>)}</ul>
    </nav>
    <article className={styles.reading} aria-busy={busy}>
      <h2 className={styles.title}>{book.title}</h2>
      {book.chapters.map((chapter) => {
        const anchor = id + '-' + chapter.id;
        return <section key={chapter.id} className={page.found} aria-labelledby={anchor}>
          <h3 id={anchor} tabIndex={-1}>{chapter.title}</h3>
          {!chapter.count && <p className={page.say}>{EMPTY_CHAPTER}</p>}
          {chapter.parts.map((part, i) => <div key={i}>
            {part.title && <h4>{part.title}</h4>}
            {part.entries.map((entry) => <Entry key={entry.node} entry={entry} heading={part.title ? 'h5' : 'h4'} />)}
          </div>)}
        </section>;
      })}
    </article>
  </div>;
}
