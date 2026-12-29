/** Every study by its id. Each stands in a folder of its own and knows of no other. */
import { study as balance } from './balance/study';
import { study as book } from './book/study';
import type { StudyId } from './list';
import { study as looseEnds } from './loose-ends/study';
import { study as since } from './since/study';
import type { Study } from './world';

export const STUDY: Readonly<Record<StudyId, Study>> = { book, 'loose-ends': looseEnds, balance, since };
