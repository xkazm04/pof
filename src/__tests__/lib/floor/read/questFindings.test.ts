/** What the checks found, one row per cause, and nothing named by an id. */
import { describe, expect, it } from 'vitest';
import { findingNames, findingRows } from '@/lib/floor/read/l2/questFindings';
import type { GuardFinding } from '@/lib/games/gtai-quest/types';
import { questPackage } from '@/__tests__/lib/games/quests/questFixture';

const said = 'I have been waiting all night for that van to leave';
const lines = Array.from({ length: 20 }, (_, i) => ({ id: `rivet-${i}`, speaker: 'rivet', purpose: ['funny' as const], text: i ? `Line number ${i} goes here` : said, audio: null }));
const quest = questPackage('rivet-my-hands', { title: 'My Hands', lines });
const other = questPackage('collect-call', { title: 'Collect Call' });
const names = findingNames(quest, [quest, other]);
const error = (code: string, message: string, ref?: string): GuardFinding => ({ code, severity: 'error', message, ...(ref ? { ref } : {}) });

describe('the rows of a check', () => {
  it('say one cause once, naming lines by their first words and quests by name', () => {
    const rows = findingRows(lines.map((l) => error('LINE_REUSED_FROM_LEDGER', `${l.id} repeats a line quest collect-call already ships`, l.id)), names);
    expect(rows).toEqual(['20 lines repeat lines of Collect Call: \u201cI have been waiting all night\u2026\u201d, \u201cLine number 1 goes here\u201d, \u201cLine number 2 goes here\u201d and 17 more.']);
  });
  it('keep different causes apart and keep the judge\u2019s note', () => {
    const rows = findingRows([
      error('LINE_NOT_EARNED', 'rivet-1 earned 1/5 (< 3): flat', 'rivet-1'),
      error('LINE_NOT_EARNED', 'rivet-2 earned 2/5 (< 3): flat', 'rivet-2'),
      error('LINE_NOT_EARNED', 'rivet-3 earned 2/5 (< 3): off the beat', 'rivet-3'),
    ], names);
    expect(rows).toEqual([
      '2 lines do not earn their place: \u201cLine number 1 goes here\u201d, \u201cLine number 2 goes here\u201d. Judge: flat.',
      'The line \u201cLine number 3 goes here\u201d does not earn its place. Judge: off the beat.',
    ]);
  });
  it('say any other finding with names in place of ids', () => {
    expect(findingRows([error('DUPLICATE_TITLE', 'title "My Hands" is already collect-call\u2019s', 'collect-call')], names).join()).toContain('Collect Call');
  });
});
