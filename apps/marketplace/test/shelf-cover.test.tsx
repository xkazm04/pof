// What the home page and the back cover tell a first-time visitor, rendered: the steps describe the hand-off as it
// works today (one sentence, no files), and the ten finished games of /showcase/ are never called samples.
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { getShowcase } from '@m/data/showcase';
import { BackCover } from '@m/shelf/BackCover';
import { Cover } from '@m/shelf/cover/Cover';
import { RealGames } from '@m/shelf/cover/RealGames';
import { DevScene, PlayButton } from '@m/shelf/layers/scenes';
import { LAYER_TITLES } from '@m/shelf/layers/types';
import { realGame, shelfFrameworks, shelfGenres, storeGames } from '@m/shelf/data';
import { Scene } from '@m/shelf/make/Scene';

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

describe('real games and samples', () => {
  it('the home page shows the ten real games and leads to them', () => {
    const html = renderToStaticMarkup(<RealGames />);
    expect(html).toContain('href="/showcase/"');
    expect(html).toContain(`/art/showcase/frames/${getShowcase().featured}.webp`);
    expect(text(html)).toContain('Ten real games');
    expect(getShowcase().games).toHaveLength(10);
  });

  it('no page calls every game a sample, and the back cover leads to the real ones', () => {
    const back = renderToStaticMarkup(<BackCover stage="A" />);
    expect(back).toContain('href="/showcase/"');
    for (const words of [text(back), text(cover())]) expect(words).not.toMatch(/every game shown is a sample|its games are samples/i);
    expect(text(back)).toMatch(/the ten in the Showcase are real/);
  });

  it('a genre page leads to the real games of its genre, and says nothing where there is none', () => {
    const framework = shelfFrameworks()[1]!;
    const genres = shelfGenres('web-action');
    const page = (id: string) => renderToStaticMarkup(<Scene index={1} framework={framework} genre={genres.find((g) => g.id === id)!} position={0} next={genres[0]!} />);
    const racing = page('racing');
    expect(racing).toContain('href="/showcase/?game=wasteland-racing"');
    expect(text(racing)).toContain('See a real one: Split the Floe');
    expect(page('crpg').match(/href="\/showcase\/\?game=/g)).toHaveLength(2);
    expect(page('platformer')).not.toContain('/showcase/');
  });

  it('a sample’s play button is named after the window it opens', () => {
    expect(text(renderToStaticMarkup(<PlayButton game={storeGames()[0]!} open={() => {}} />)).trim()).toBe(LAYER_TITLES.play);
  });

  it('the game in development is not called the first real one', () => {
    const act = { open() {}, back() {}, frame() {}, tag() {} };
    expect(text(renderToStaticMarkup(<DevScene real={realGame()} index={0} act={act} />))).not.toMatch(/first real game/i);
  });
});
