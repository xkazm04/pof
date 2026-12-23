import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { Markdown, MarkdownInline } from '@/components/floor/md/Markdown';
import { parseInline, parseMarkdown, safeUrl } from '@/components/floor/md/parse';

afterEach(cleanup);

describe('the Floor Plan Markdown reader', () => {
  it('parses blocks: headings shift down, lists, quotes, tables, paragraphs with breaks', () => {
    const b = parseMarkdown('# Title\n\n- one\n- two\n\n> quoted\n\n| a | b |\n|---|---|\n| 1 | 2 |\n\nline one\nline two');
    expect(b.map((x) => x.t)).toEqual(['h', 'ul', 'quote', 'table', 'p']);
    expect(b[0].t === 'h' && b[0].level).toBe(4);
    expect(b[4].t === 'p' && b[4].lines.length).toBe(2);
  });

  it('keeps a numbered list one list over blank lines, and its first number', () => {
    const { container } = render(<Markdown text={'1. first\n\n2. second\n\n3. third\n\nA line between.\n\n4. fourth'} />);
    const lists = [...container.querySelectorAll('ol')];
    expect(lists.map((x) => x.children.length)).toEqual([3, 1]);
    expect(lists.map((x) => x.start)).toEqual([1, 4]);
  });

  it('keeps data text as text: markup never becomes elements', () => {
    const { container } = render(<Markdown text={'<img src=x onerror=alert(1)> **bold** `<b>`'} />);
    expect(container.querySelector('img')).toBeNull();
    expect(container.querySelector('strong')?.textContent).toBe('bold');
    expect(container.querySelector('code')?.textContent).toBe('<b>');
    expect(container.textContent).toContain('<img src=x onerror=alert(1)>');
  });

  it('links only safe targets', () => {
    expect(safeUrl('https://example.org/a')).toBe(true);
    expect(safeUrl('javascript:alert(1)')).toBe(false);
    const { container } = render(<MarkdownInline text="[ok](https://example.org) [bad](javascript:alert(1))" />);
    expect(container.querySelectorAll('a').length).toBe(1);
    expect(container.querySelector('a')?.getAttribute('rel')).toContain('noopener');
    expect(container.textContent).toContain('[bad](javascript:alert(1))');
  });

  it('parses inline marks in order, code first', () => {
    expect(parseInline('a *b* `*c*` ~~d~~').map((n) => n.t)).toEqual(['text', 'em', 'text', 'code', 'text', 'del']);
  });
});
