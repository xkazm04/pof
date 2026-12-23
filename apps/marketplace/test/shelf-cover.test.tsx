// What the home page and the back cover tell a first-time visitor, rendered: the steps describe the hand-off as it
// works today (one sentence, no files).
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { Cover } from '@m/shelf/cover/Cover';

// The router dependency of every shelf link needs a mounted app router.
vi.mock('@m/shelf/runtime/ShelfLink', () => ({
  ShelfLink: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

const text = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const panel = (name: string) => ({ name, line: '', src: '/art/shelf/story.webp', srcSet: '' });
const cover = () =>
  renderToStaticMarkup(
    <Cover
      frameworks={[
        { id: 'decision-story', name: 'Decision story' },
        { id: 'web-action', name: 'Web action' },
      ]}
      panels={[panel('Decision story'), panel('Web action')]}
    />,
  );

describe('the cover', () => {
  it('describes the hand-off as one sentence, never as files', () => {
    const words = text(cover());
    expect(words).toContain('One sentence for your AI coding agent');
    expect(words).not.toMatch(/one file for|one prompt for|brief\b/i);
  });
});
