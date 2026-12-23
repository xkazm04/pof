/**
 * `editorial-tells`: stock rhetorical shapes in text a player reads.
 *
 * The three patterns are EDITORIAL: a small structural list that nobody has measured against a
 * human reference, so every finding says "editorial (unmeasured)". They are copied unchanged from
 * the line guard they were first written for (see the package README); only the wrapper around
 * them is new. That guard reported a tell as a warning; a check here has two states, so a subject
 * with any tell FAILS. A rule that names this check is therefore a hard bar on its text.
 *
 * A subject with no text, or only blank entries, fails too: nothing was read, so nothing was shown to be clean.
 */
import type { CheckResult, CheckSubject, KnowhowCheck } from './types.ts';

/** The tell patterns: an id, the expression a line is tested against, and what it means. */
export const EDITORIAL_TELLS: readonly { id: string; re: RegExp; what: string }[] = [
  {
    id: 'not-x-its-y',
    re: /\b(it'?s|this is|that'?s|this isn'?t|it isn'?t)\s+(not\s+)?(just\s+|about\s+)?[^.;!?]{1,40}?[,;:—-]\s*(it'?s|this is|that'?s)\s+/i,
    what: '"it\'s not X, it\'s Y" reversal',
  },
  {
    id: 'self-answered-question',
    re: /\b(why|what|who|how|where)\b[^?]{0,40}\?\s*(because|simple|easy|the answer|answer:|i'?ll tell you)\b/i,
    what: 'rhetorical question answered by the same speaker',
  },
  {
    id: 'closing-aphorism',
    re: /(?:^|[.!?]\s+)(sometimes|in the end|at the end of the day|that'?s (just )?(life|the (game|job|business|way it goes))|some things never change|we all)\b[^.!?]*[.!]?\s*$/i,
    what: 'line ends in a generic summarising aphorism',
  },
];

export const EDITORIAL_PREFIX = 'editorial (unmeasured):';

export type TellHit = { textId: string; tellId: string; message: string };

/** Every tell in every text entry, in entry order then pattern order. Pure. */
export function findEditorialTells(text: readonly { id: string; text: string }[]): TellHit[] {
  const hits: TellHit[] = [];
  for (const t of text) {
    // The patterns spell an apostrophe as '; most finished copy carries the curly one.
    const plain = t.text.replace(/[\u2018\u2019]/g, "'");
    for (const tell of EDITORIAL_TELLS) {
      if (tell.re.test(plain)) {
        hits.push({ textId: t.id, tellId: tell.id, message: `${EDITORIAL_PREFIX} ${t.id}: ${tell.what} [${tell.id}]` });
      }
    }
  }
  return hits;
}

export const editorialTellsCheck: KnowhowCheck = {
  id: 'editorial-tells',
  title: 'No stock rhetorical shapes in player-facing text',
  appliesTo: ['story', 'web', 'godot', 'ue5'],
  run(subject: CheckSubject): CheckResult {
    const text = subject.text ?? [];
    if (text.every((t) => t.text.trim() === '')) {
      return { status: 'fail', findings: [{ message: 'no text to check: the subject carries no text' }] };
    }
    const hits = findEditorialTells(text);
    return {
      status: hits.length > 0 ? 'fail' : 'pass',
      findings: hits.map((h) => ({ message: h.message, where: h.textId })),
    };
  },
};
