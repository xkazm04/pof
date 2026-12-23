// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { MarkdownProse } from '@/components/ui/MarkdownProse';

afterEach(cleanup);
const show = (content: string) => render(<MarkdownProse content={content} />).container;

describe('MarkdownProse', () => {
  it('counts on when a step has a gap or a detail under it', () => {
    const c = show('1. Open the map\n\n2. Place the door\n   - by the wall\n3. Save');
    expect([...c.querySelectorAll('ol')].map((l) => [l.start, l.children.length])).toEqual([[1, 1], [2, 1], [3, 1]]);
  });

  it('shows inline code as it was written', () => {
    const c = show('Call `__init__` with `*args` and `a_b_c`, **not** `**kwargs`.');
    expect([...c.querySelectorAll('code')].map((e) => e.innerHTML)).toEqual(['__init__', '*args', 'a_b_c', '**kwargs']);
    expect(c.querySelector('strong')?.textContent).toBe('not');
  });

  it('keeps markup in the text as text, in and out of code', () => {
    const c = show('<img src=x onerror=alert(1)> and `<b>`');
    expect(c.querySelector('img')).toBeNull();
    expect(c.querySelector('code')?.textContent).toBe('<b>');
  });
});
