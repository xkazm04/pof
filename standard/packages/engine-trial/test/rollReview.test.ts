import { expect,test } from 'vitest';
import { dressedContacts, plants } from '../src/rollFit.ts';
import { LAST } from '../src/rollScore.ts';
import { contactLabels } from '../src/rollReviewNode.ts';

test('shows only declared contacts, including simultaneous and single-frame holds', () => {
  const feet = plants.map(({start,end,side})=>({part:'foot.'+side,from:start,to:end}));
  const labels = contactLabels(dressedContacts,feet,LAST+1);
  expect(labels).toHaveLength(101);
  expect(labels[0]).toBe('Right boot');
  expect(labels[20]).toBe('Left boot');
  expect(labels.slice(38,41)).toEqual(['Right boot','Right palm','Both palms']);
  expect(labels.slice(44,49)).toEqual(['Left palm','Left palm','None','Right guard','Right blade']);
  expect(labels.slice(54,56)).toEqual(['Lower back','Left hip']);
  expect(labels.slice(62,64)).toEqual(['Right boot','Both boots']);
  expect(labels[95]).toBe('Left boot');
  expect(labels[100]).toBe('None');
});
