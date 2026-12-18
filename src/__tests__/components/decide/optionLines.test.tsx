/**
 * The option card's text rules (`src/components/decide/optionLines.ts`): a body line's cue word sets its marker (in
 * favour / cost or risk / neutral) and a label's colon is absorbed into the marker; the summary's lead-in becomes the
 * bold kicker; "decide later" options are spotted; and the card renders bullets, the kicker and the Recommended flag
 * without pre-picking.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import type { Exploration, Round, Variant } from '@/lib/decision-studio/types';
import { bodyBullets, classifyLine, isDeferOption, markerTones, splitKicker } from '@/components/decide/optionLines';
import { Gallery } from '@/components/decide/Gallery';
import { RoundBar } from '@/components/decide/RoundBar';
import { emptyDraft } from '@/components/decide/draft';

afterEach(cleanup);

describe('classifyLine', () => {
  it('turns a label cue into the marker word and drops its colon', () => {
    expect(classifyLine('Risk: players who miss presses feel punished.')).toEqual({ tone: 'con', cue: 'Risk', label: true, text: 'players who miss presses feel punished.' });
    expect(classifyLine('Trade-off: a narrow palette leaves less room.')).toEqual({ tone: 'con', cue: 'Trade-off', label: true, text: 'a narrow palette leaves less room.' });
    expect(classifyLine('Known: the 3D stack needs hand repair.')).toMatchObject({ tone: 'con', cue: 'Known', label: true });
    expect(classifyLine('Main risk: drift between images.')).toMatchObject({ tone: 'con', cue: 'Main risk', text: 'drift between images.' });
  });

  it('keeps a first-word cue in the line', () => {
    expect(classifyLine('Cheapest on a mid phone: layered painted planes.')).toEqual({ tone: 'pro', cue: 'Cheapest', label: false, text: ' on a mid phone: layered painted planes.' });
    expect(classifyLine('Matches your Mage Arena taste: raw and brutal.')).toMatchObject({ tone: 'pro', cue: 'Matches', label: false });
    expect(classifyLine('Needs strong writing early.')).toMatchObject({ tone: 'con', cue: 'Needs' });
    expect(classifyLine('Harder to deliver in a one-battle first playable.')).toMatchObject({ tone: 'con', cue: 'Harder' });
    expect(classifyLine('Keeps the arena full-screen.')).toMatchObject({ tone: 'pro', cue: 'Keeps' });
  });

  it('reads "Most costly" as a cost although "Most" alone is a fit', () => {
    expect(classifyLine('Most costly: rigged models per mage.')).toMatchObject({ tone: 'con', cue: 'Most costly', label: true, text: 'rigged models per mage.' });
    expect(classifyLine('Most unique to the setting.')).toMatchObject({ tone: 'pro', cue: 'Most' });
  });

  it('leaves a plain line neutral and whole, and strips a typed bullet', () => {
    expect(classifyLine('The camp is relief after effort.')).toEqual({ tone: 'neutral', text: 'The camp is relief after effort.' });
    expect(classifyLine('- Closer to Darkest Dungeon than to a JRPG.')).toEqual({ tone: 'neutral', text: 'Closer to Darkest Dungeon than to a JRPG.' });
    // a long lead before a colon is not a cue label
    expect(classifyLine('The grimmest read of all four: shape and value.')).toMatchObject({ tone: 'neutral' });
  });

  it('splits a body into bullets, skipping blank lines, and reports the tones in use', () => {
    const body = 'Puts the timed hit first.\n\nRisk: players feel punished.\r\nCheapest on a phone.';
    expect(bodyBullets(body).map((b) => b.tone)).toEqual(['neutral', 'con', 'pro']);
    expect(bodyBullets(undefined)).toEqual([]);
    expect(markerTones([body])).toEqual(['pro', 'con']);
    expect(markerTones(['Just a line.', undefined])).toEqual([]);
  });
});

describe('splitKicker', () => {
  it('takes the lead-in up to the first colon or spaced dash, capitalising the rest', () => {
    expect(splitKicker('Hard-won pride: "I survived that bout," with the bruises to show.')).toEqual({ kicker: 'Hard-won pride', rest: '"I survived that bout," with the bruises to show.' });
    expect(splitKicker('Ink and woodcut: heavy black lines, very high contrast.')).toEqual({ kicker: 'Ink and woodcut', rest: 'Heavy black lines, very high contrast.' });
    expect(splitKicker('Living fresco - weathered pigments on everything')).toEqual({ kicker: 'Living fresco', rest: 'Weathered pigments on everything' });
    expect(splitKicker('Same core, plus weakness shields: each foe shows pips.')).toEqual({ kicker: 'Same core, plus weakness shields', rest: 'Each foe shows pips.' });
  });

  it('falls back to a semicolon, then (on a long summary) a late comma', () => {
    expect(splitKicker('Decide after the first playable; the length sets the price.')).toEqual({ kicker: 'Decide after the first playable', rest: 'The length sets the price.' });
    expect(splitKicker('Cold anger at Rome and a want for revenge, carried by a world that is cruel to the hero.'))
      .toEqual({ kicker: 'Cold anger at Rome and a want for revenge', rest: 'Carried by a world that is cruel to the hero.' });
    expect(splitKicker('A free demo (the first arena tier), then a one-time price for the full game.'))
      .toEqual({ kicker: 'A free demo (the first arena tier)', rest: 'Then a one-time price for the full game.' });
  });

  it('keeps the summary whole when there is no clean, short lead-in', () => {
    expect(splitKicker('Free, as a showcase for Poof.')).toEqual({ rest: 'Free, as a showcase for Poof.' });
    expect(splitKicker('Answer A')).toEqual({ rest: 'Answer A' });
    expect(splitKicker('"He said: run" and so they ran away from the arena')).toEqual({ rest: '"He said: run" and so they ran away from the arena' });
    const long = `${'A very long opening clause that keeps going well past the limit of a kicker'}: then the rest.`;
    expect(splitKicker(long)).toEqual({ rest: long });
    expect(splitKicker('Trailing colon:')).toEqual({ rest: 'Trailing colon:' });
  });
});

describe('isDeferOption', () => {
  it('spots options that defer the choice', () => {
    expect(isDeferOption('Decide later, once the demo exists.')).toBe(true);
    expect(isDeferOption('Later: when the second act is drafted.')).toBe(true);
    expect(isDeferOption('Decide after the first playable; length sets the price.')).toBe(true);
    expect(isDeferOption('A free demo, then a one-time price.')).toBe(false);
    expect(isDeferOption('Laterally scrolling arena')).toBe(false);
  });
});

const variant = (id: string, label: string, over: Partial<Variant> = {}): Variant => ({
  id, roundId: 'r1', label, kind: 'text', summary: `Answer ${label}`, verdict: 'none', ...over,
});
const roundOf = (variants: Variant[]): Round => ({
  id: 'r1', explorationId: 'x1', n: 1, direction: 'Try two', by: 'agent', blind: false, createdAt: '2026-12-18T00:00:00Z', variants,
});
const exploration = (r: Round): Exploration => ({
  id: 'x1', gameId: 'castra-clausa', dimension: 'ship.price', question: 'Price?', state: 'exploring',
  createdAt: '2026-12-18T00:00:00Z', updatedAt: '2026-12-18T00:00:00Z', rounds: [r],
});

describe('the option card', () => {
  it('sets the kicker, marks the bullets, flags Recommended without picking it, and draws a decide-later option lighter', () => {
    const r = roundOf([
      variant('vA', 'A', { summary: 'Decide after the first playable; length sets the price.', recommended: true, body: 'Too early to price.' }),
      variant('vB', 'B', { summary: 'Demo first: then a one-time price.', body: 'Players try before paying.\nRisk: some never pay.\nCheapest to run.' }),
    ]);
    const { container } = render(<Gallery gameId="castra-clausa" exploration={exploration(r)} round={r} draft={emptyDraft()} onDraft={() => {}} />);
    const [a, b] = [...container.querySelectorAll('article.dc-option')];
    expect(b.querySelector('.dc-kicker')?.textContent).toBe('Demo first');
    expect(b.querySelector('.dc-headline-rest')?.textContent).toBe('Then a one-time price.');
    expect(b.querySelector('.dc-option-title')?.getAttribute('data-kicker')).toBe('true');
    const items = [...b.querySelectorAll('.dc-option-body > li')];
    expect(items.map((li) => li.getAttribute('data-tone'))).toEqual(['neutral', 'con', 'pro']);
    expect(items[1].querySelector('.dc-cue')?.textContent).toBe('Risk');
    expect(items[1].textContent).toBe('Risk: some never pay.');
    expect(items[2].textContent).toBe('Cheapest to run.');
    // Recommended is a flag, never a pick; the decide-later card is marked for the lighter style.
    expect(a.querySelector('[data-testid="recommended-badge"]')?.textContent).toContain('Recommended');
    expect(a.getAttribute('data-recommended')).toBe('true');
    expect(a.getAttribute('data-picked')).toBeNull();
    expect([...container.querySelectorAll('[data-action="pick"]')].map((x) => x.getAttribute('aria-pressed'))).toEqual(['false', 'false']);
    expect(container.querySelector('.dc-tiles')?.getAttribute('data-has-pick')).toBeNull();
    expect(a.getAttribute('data-defer')).toBe('true');
    expect(b.getAttribute('data-defer')).toBeNull();
    // the number key that picks each option is on its Pick button
    expect([...container.querySelectorAll('[data-action="pick"]')].map((x) => x.getAttribute('aria-keyshortcuts'))).toEqual(['1', '2']);
  });

  it('marks the row once a pick is made, and the picked card says so', () => {
    const r = roundOf([variant('vA', 'A'), variant('vB', 'B')]);
    const { container } = render(<Gallery gameId="castra-clausa" exploration={exploration(r)} round={r} draft={{ ...emptyDraft(), pick: 'vB' }} onDraft={() => {}} />);
    expect(container.querySelector('.dc-tiles')?.getAttribute('data-has-pick')).toBe('true');
    expect(container.querySelector('[data-variant="vB"] [data-testid="pick-tag"]')?.textContent).toContain('Your pick');
    expect(container.querySelector('[data-variant="vB"] [data-action="pick"]')?.textContent).toBe('Picked');
  });

  it('shows the marker key in the round bar only when markers are present', () => {
    const plain = roundOf([variant('vA', 'A', { body: 'A plain line.' })]);
    const marked = roundOf([variant('vA', 'A', { body: 'Risk: a line.' })]);
    const one = render(<RoundBar rounds={[plain]} shown={plain} blind={false} onShow={() => {}} />);
    expect(one.container.querySelector('[data-testid="marker-legend"]')).toBeNull();
    cleanup();
    const two = render(<RoundBar rounds={[marked]} shown={marked} blind={false} onShow={() => {}} />);
    expect([...two.container.querySelectorAll('[data-testid="marker-legend"] li')].map((li) => li.getAttribute('data-tone'))).toEqual(['con']);
  });
});
