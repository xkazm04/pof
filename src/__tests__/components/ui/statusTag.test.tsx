// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { StatusTag } from '@/components/ui/StatusTag';
import { STATUS_TOKENS } from '@/lib/status-token';
import type { ReactElement } from 'react';

afterEach(cleanup);
const tag = (el: ReactElement) => render(el).container.firstElementChild as HTMLElement;

describe('StatusTag, as it is read out', () => {
  it('says the word on screen, and what the glyph means', () => {
    const el = tag(<StatusTag level="bad" word="unreadable" />);
    expect(el.hasAttribute('aria-label'), 'a label would replace the word').toBe(false);
    expect(el.textContent).toBe('unreadable');
    expect(el.querySelector('[role="img"]')?.getAttribute('aria-label')).toBe('problem');
  });

  it('with no word of its own, or no word at all, it says the level once', () => {
    const plain = tag(<StatusTag level="ok" />);
    expect(plain.textContent).toBe(STATUS_TOKENS.ok.word);
    expect(plain.querySelector('[role="img"]')).toBeNull();
    cleanup();
    expect(tag(<StatusTag level="warn" showWord={false} />).querySelector('[role="img"]')?.getAttribute('aria-label')).toBe(STATUS_TOKENS.warn.label);
  });
});
