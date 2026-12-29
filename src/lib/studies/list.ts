/** The studies, client-safe. A study reads the whole design and says one thing about it; it changes nothing. */
export const STUDIES = [
  { id: 'book', title: 'The design book', lead: 'The whole design as one document, in the order somebody reads it.' },
  { id: 'loose-ends', title: 'Loose ends', lead: 'What nothing leads to, what is named and not there, and what is there twice.' },
  { id: 'balance', title: 'Balance', lead: 'The numbers of a collection beside each other, and the ones that stand out.' },
  { id: 'since', title: 'What changed since', lead: 'What was added, changed and decided since a day, and what it touches.' },
] as const;
export type StudyId = typeof STUDIES[number]['id'];
export const isStudy = (id: string): id is StudyId => STUDIES.some((s) => s.id === id);

/** The room that lists them; each has a room of its own beside it. */
export const STUDIES_ROOM = 'studies';
export const STUDIES_TITLE = 'Studies of the design';
export const studyRoom = (id: StudyId): string => `study-${id}`;
export const studyOf = (room: string): StudyId | undefined => STUDIES.find((s) => studyRoom(s.id) === room)?.id;
export const inStudies = (room: string): boolean => room === STUDIES_ROOM || studyOf(room) !== undefined;
