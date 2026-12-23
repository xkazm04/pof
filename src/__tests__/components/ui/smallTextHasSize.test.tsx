// @vitest-environment jsdom
/**
 * `text-2xs` is 10px and meant for counts, badges and labels. Code, failure messages and headings are read, so
 * they are 12px or more.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';
import { CodeViewer } from '@/components/ui/CodeViewer';
import { DimensionScoreBars } from '@/components/ui/DimensionScoreBars';
import { InlineErrorRetry } from '@/components/ui/InlineErrorRetry';

vi.mock('@/lib/shiki-highlighter', () => ({ getCachedHighlight: () => null, highlight: () => new Promise(() => {}) }));
afterEach(cleanup);

describe('small text in shared components', () => {
  it.each([
    ['code viewer', <CodeViewer key="c" code="int32 a;" fileName="Hero.h" />],
    ['score bars', <DimensionScoreBars key="d" dimensions={{ clarity: 80 }} />],
    ['failure message, dense', <InlineErrorRetry key="e" message="No answer" onRetry={() => {}} dense />],
  ])('%s has a size of its own', (_name, el) => {
    const { container } = render(el);
    expect(container.querySelectorAll('[class*="text-2xs"]')).toHaveLength(0);
    expect(container.querySelectorAll('.text-xs').length).toBeGreaterThan(0);
  });
});
