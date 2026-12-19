/**
 * Markdown in Decision Studio variant text: the inline parser (`src/components/decide/inlineMarkdown.tsx`) and the body
 * line kinds (`bodyLines` / `limitLines` in `optionLines.ts`): bold / italic / code / safe links, no HTML injection, a
 * bold-only or `#` line as a subheading, typed list items, blank-line groups, and the tone markers still set.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { Inline, parseInline, plainInline } from '@/components/decide/inlineMarkdown';
import { bodyLines, classifyLine, limitLines } from '@/components/decide/optionLines';
import { BodyBlocks, OptionBullets, OptionHeadline } from '@/components/decide/OptionText';

afterEach(cleanup);

describe('parseInline', () => {
  it('reads bold, italic, code and a link', () => {
    expect(parseInline('a **b** c')).toEqual([{ t: 'text', v: 'a ' }, { t: 'strong', c: [{ t: 'text', v: 'b' }] }, { t: 'text', v: ' c' }]);
    expect(parseInline('*Skinned mesh* and _rig_')).toEqual([
      { t: 'em', c: [{ t: 'text', v: 'Skinned mesh' }] }, { t: 'text', v: ' and ' }, { t: 'em', c: [{ t: 'text', v: 'rig' }] },
    ]);
    expect(parseInline('use `?beat=` here')).toEqual([{ t: 'text', v: 'use ' }, { t: 'code', v: '?beat=' }, { t: 'text', v: ' here' }]);
    expect(parseInline('see [docs](https://example.com/x)')).toEqual([
      { t: 'text', v: 'see ' }, { t: 'link', href: 'https://example.com/x', c: [{ t: 'text', v: 'docs' }] },
    ]);
  });

  it('nests emphasis inside bold and keeps code literal', () => {
    expect(parseInline('**a *b* c**')).toEqual([{ t: 'strong', c: [{ t: 'text', v: 'a ' }, { t: 'em', c: [{ t: 'text', v: 'b' }] }, { t: 'text', v: ' c' }] }]);
    expect(parseInline('`**not bold**`')).toEqual([{ t: 'code', v: '**not bold**' }]);
  });

  it('leaves stray marks, snake_case, spaced asterisks and escapes as text', () => {
    expect(plainInline('2 * 3 * 4')).toBe('2 * 3 * 4');
    expect(parseInline('snake_case_name')).toEqual([{ t: 'text', v: 'snake_case_name' }]);
    expect(parseInline('**open only')).toEqual([{ t: 'text', v: '**open only' }]);
    expect(parseInline('\\*literal\\*')).toEqual([{ t: 'text', v: '*literal*' }]);
  });

  it('drops a non-http link target and keeps its label', () => {
    expect(parseInline('[x](javascript:alert(1))')).not.toContainEqual(expect.objectContaining({ t: 'link' }));
    expect(parseInline('[click](javascript:alert)')).toEqual([{ t: 'text', v: 'click' }]);
    expect(parseInline('[rel](/api/games)')).toEqual([{ t: 'text', v: 'rel' }]);
  });

  it('plainInline strips the marks', () => {
    expect(plainInline('**Works**: *fast* `x` [y](https://a.b)')).toBe('Works: fast x y');
  });
});

describe('Inline rendering', () => {
  it('escapes HTML instead of injecting it', () => {
    const { container } = render(<p><Inline text={'<script>alert(1)</script> **<b>x</b>**'} /></p>);
    expect(container.querySelector('script')).toBeNull();
    expect(container.querySelector('b')).toBeNull();
    expect(container.textContent).toBe('<script>alert(1)</script> <b>x</b>');
    expect(container.querySelector('strong')?.textContent).toBe('<b>x</b>');
  });

  it('opens a link in a new tab with rel noopener', () => {
    const { container } = render(<p><Inline text="[docs](https://example.com)" /></p>);
    const a = container.querySelector('a');
    expect(a?.getAttribute('href')).toBe('https://example.com');
    expect(a?.getAttribute('target')).toBe('_blank');
    expect(a?.getAttribute('rel')).toContain('noopener');
  });
});

describe('bodyLines', () => {
  const body = '**Works**\n- The ring prompt reads.\n- Pips sit on the foe.\n\n## Busier than Storm\n1. Titles top-left.\nRisk: clutter on a phone.';

  it('reads headings, list items, ordinals, plain lines and groups', () => {
    const lines = bodyLines(body);
    expect(lines.map((l) => l.kind)).toEqual(['heading', 'item', 'item', 'heading', 'item', 'text']);
    expect(lines[0]).toMatchObject({ text: 'Works', src: 'Works' });
    expect(lines[3]).toMatchObject({ text: 'Busier than Storm', gap: true });
    expect(lines[4]).toMatchObject({ ordinal: '1.', src: 'Titles top-left.' });
    expect(lines[5]).toMatchObject({ tone: 'con', cue: 'Risk', label: true });
    expect(lines[1].gap).toBeUndefined();
  });

  it('takes headings as only-bold or # lines, not a bold run inside a sentence', () => {
    expect(bodyLines('**A** and **B**')[0].kind).toBe('text');
    expect(bodyLines('### Three')[0]).toMatchObject({ kind: 'heading', text: 'Three' });
    expect(bodyLines('**Trade-offs:**')[0]).toMatchObject({ kind: 'heading', text: 'Trade-offs:' });
  });

  it('keeps tone cues through a bold label', () => {
    expect(classifyLine('- **Risk:** players miss presses.')).toMatchObject({ tone: 'con', cue: 'Risk', label: true, text: 'players miss presses.' });
    expect(classifyLine('**Trade-off**: less room.')).toMatchObject({ tone: 'con', cue: 'Trade-off', label: true });
    expect(classifyLine('- **Always on:** the hero plate.')).toEqual({ tone: 'neutral', text: '**Always on:** the hero plate.' });
  });

  it('limitLines counts only non-heading lines and drops a trailing heading', () => {
    expect(limitLines(bodyLines(body), 2).map((l) => l.kind)).toEqual(['heading', 'item', 'item']);
    expect(limitLines(bodyLines('**H**\n- a\n**H2**\n- b'), 1).map((l) => l.src)).toEqual(['H', 'a']);
  });
});

describe('rendered bodies', () => {
  it('OptionBullets draws a subheading without a marker and no literal asterisks', () => {
    const { container } = render(<OptionBullets body={'**Works**\n- *Skinned* mesh with `?beat=`\nRisk: costly.'} className="x" label="d" />);
    const items = [...container.querySelectorAll('li')];
    expect(items[0].getAttribute('data-kind')).toBe('heading');
    expect(items[0].getAttribute('data-tone')).toBeNull();
    expect(items[1].querySelector('em')?.textContent).toBe('Skinned');
    expect(items[1].querySelector('code')?.textContent).toBe('?beat=');
    expect(items[2].getAttribute('data-tone')).toBe('con');
    expect(container.textContent).not.toContain('*');
  });

  it('BodyBlocks groups list items into one list and headings into paragraphs', () => {
    const { container } = render(<BodyBlocks body={'**Works**\n- a\n- b\n\nPlain **line**.\n1. one\n2. two'} className="x" />);
    expect(container.querySelectorAll('ul > li').length).toBe(2);
    expect(container.querySelectorAll('ol > li').length).toBe(2);
    expect(container.querySelector('.dc-md-head')?.textContent).toBe('Works');
    expect(container.querySelector('p[data-gap] strong')?.textContent).toBe('line');
    expect(container.textContent).not.toContain('**');
  });

  it('OptionHeadline renders Markdown in the kicker and the rest', () => {
    const { container } = render(<OptionHeadline summary={'**Quiet** HUD: show *only* what matters'} className="h" />);
    expect(container.querySelector('.dc-kicker strong')?.textContent).toBe('Quiet');
    expect(container.querySelector('.dc-headline-rest em')?.textContent).toBe('only');
  });
});
