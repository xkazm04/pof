import { bookMarkdown, bookOf, bookWordCount } from '@/lib/studies/book/book';
import { StudyAsk, type Study } from '@/lib/studies/world';

export const study: Study = (world, query) => {
  const chapter = query.get('chapter');
  const as = query.get('as');
  if (as !== null && as !== 'markdown') throw new StudyAsk('The book can be read as Markdown with as=markdown.');
  const book = bookOf(world);
  if (chapter !== null) {
    const selected = book.chapters.find((item) => item.id === chapter);
    if (!selected) throw new StudyAsk('The book has no chapter named "' + chapter + '".');
    book.chapters = [selected];
    book.words = bookWordCount(selected.parts);
    book.gaps = book.gaps.filter((gap) => gap.chapter === chapter);
  }
  return as === 'markdown' ? { markdown: bookMarkdown(book) } : { book };
};
