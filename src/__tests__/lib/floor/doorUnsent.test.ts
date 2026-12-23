import { expect, it } from 'vitest';
import { unsentAnswers } from '@/lib/floor/doorUnsent';

const EMPTY = { pick: '', note: '', hold: '', mode: 'pick', marks: {}, notes: {}, again: false };

it('gives back whole answers, puts broken fields right and leaves out what is no answer', () => {
  const whole = { round: 2, pick: 'B', note: 'warmer', hold: '', mode: 'ask', marks: { a: 'up' }, notes: { a: 'x' }, again: true };
  const stored = { whole, broken: { round: 1, pick: 4, mode: 'shout', marks: { a: 1, b: 'up' }, notes: 'x', again: 'yes' }, none: { pick: 'A' }, text: 'x' };
  expect(unsentAnswers(JSON.stringify(stored))).toEqual({ whole, broken: { ...EMPTY, round: 1, marks: { b: 'up' } } });
});

it('no text, text that is no JSON and a list are no answers', () => {
  expect([null, '{half', '[1]', '"x"'].map(unsentAnswers)).toEqual([{}, {}, {}, {}]);
});
