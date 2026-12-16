/**
 * Ported cases for `editorial-tells`. The three tell texts are the original regression inputs,
 * verbatim. The clean set is rewritten in neutral words but keeps the original's near misses (a
 * question answered by something other than a tell word, "it's" with no reversal, short clipped
 * sentences), so the copy is held to the same behaviour without carrying another game's script.
 */
import { describe, expect, it } from 'vitest';
import { EDITORIAL_PREFIX, EDITORIAL_TELLS, editorialTellsCheck, findEditorialTells, getCheck } from '@pof-std/knowhow';

const CLEAN = [
  { id: 'intro-1', text: 'Per my last note: the landlord owes me a month. Collect it. Hold on. The printer jammed again.' },
  { id: 'intro-2', text: 'I fixed boats. Fixed. Past tense. Everyone I fixed them with lives in my head now.' },
  { id: 'brief-1', text: 'Bring the crate back intact. The last courier brought it back intact-ish. He sells umbrellas now.' },
  { id: 'aside-1', text: 'Lights! Check your lights! You have no lights, you have a lantern and hope.' },
  { id: 'walk-1', text: 'We are walking. I am walking. One of us is walking.' },
  { id: 'aside-2', text: 'Left. Your other left. Do lanterns have a left? I had a left.' },
  { id: 'pay-1', text: 'Crate received. Payment sent. Check your mail. You own no mailbox? Tragic. Sending my condolences.' },
  { id: 'bark-1', text: 'Guards at my door. Send them a strongly worded letter. Twice.' },
];

const withLine = (text: string) => CLEAN.map((l, i) => (i === 1 ? { ...l, text } : l));

describe('editorial-tells: ported cases', () => {
  it('the clean set passes with no findings', () => {
    expect(findEditorialTells(CLEAN)).toEqual([]);
    expect(editorialTellsCheck.run({ text: CLEAN })).toEqual({ status: 'pass', findings: [] });
  });

  it('a tell on one line fails the subject and points at that line', () => {
    const r = editorialTellsCheck.run({ text: withLine("It's not a factory, it's a graveyard with a parking lot.") });
    expect(r.status).toBe('fail');
    expect(r.findings).toHaveLength(1);
    expect(r.findings[0].where).toBe('intro-2');
  });

  it('each editorial tell pattern is caught and labelled unmeasured', () => {
    const cases: [string, string][] = [
      ["It's not a factory, it's a graveyard with a parking lot.", 'not-x-its-y'],
      ['Why do I keep killing cops? Because they keep showing up.', 'self-answered-question'],
      ['I welded the door shut. Sometimes the door welds you back.', 'closing-aphorism'],
    ];
    for (const [text, tellId] of cases) {
      const hits = findEditorialTells(withLine(text));
      expect(hits.map((h) => h.tellId)).toEqual([tellId]);
      expect(hits[0].message.startsWith(EDITORIAL_PREFIX)).toBe(true);
      expect(hits[0].message).toBe(`editorial (unmeasured): intro-2: ${EDITORIAL_TELLS.find((t) => t.id === tellId)?.what} [${tellId}]`);
    }
  });
});

describe('editorial-tells: the check wrapper', () => {
  it('is registered under its id', () => {
    expect(getCheck('editorial-tells')).toBe(editorialTellsCheck);
  });

  it('fails a subject with no text: nothing read is nothing shown clean', () => {
    expect(editorialTellsCheck.run({}).status).toBe('fail');
    expect(editorialTellsCheck.run({ text: [] }).status).toBe('fail');
  });

  it('reports every tell, in entry order', () => {
    const r = editorialTellsCheck.run({
      text: [
        { id: 'a', text: 'In the end, we all go home.' },
        { id: 'b', text: 'A plain line.' },
        { id: 'c', text: "What did he want? Simple: the keys. It's not a theft, it's a loan." },
      ],
    });
    expect(r.status).toBe('fail');
    expect(r.findings.map((f) => f.where)).toEqual(['a', 'c', 'c']);
  });
});
