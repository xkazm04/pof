// The "Made with Poof" showcase (/showcase/): the data file carries exactly the measured facts of the ten games, every
// committed media file it implies exists, the playable builds stay out of git, and the page works without them
// (no Play, the clip and a note instead).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { getShowcase } from '@m/data/showcase';
import { showcaseMedia } from '@m/shelf/showcase/media';
import { Masthead } from '@m/shelf/Masthead';
import { playEnabled, playableIds } from '@m/shelf/showcase/playable';
import { Showcase } from '@m/shelf/showcase/Showcase';
import { showcaseWords } from '@m/shelf/showcase/words';

// The island's one router dependency (ShelfLink: next/link + prefetch on intent) needs a mounted app router.
vi.mock('@m/shelf/runtime/ShelfLink', () => ({
  ShelfLink: ({ href, children, className }: { href: string; children: React.ReactNode; className?: string }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));

const APP = fileURLToPath(new URL('..', import.meta.url));
const PUBLIC = path.join(APP, 'public');
const served = (url: string) => path.join(PUBLIC, ...url.split('/').filter(Boolean));
const raw: unknown = JSON.parse(fs.readFileSync(path.join(APP, 'data', 'showcase.json'), 'utf8'));

function nulls(v: unknown, at = '$'): string[] {
  if (v === null) return [at];
  if (Array.isArray(v)) return v.flatMap((x, i) => nulls(x, `${at}[${i}]`));
  if (v && typeof v === 'object') return Object.entries(v).flatMap(([k, x]) => nulls(x, `${at}.${k}`));
  return [];
}

// The brief's table (agent hours, commits, fps measured at 1080p): the only numbers the page may show.
const FACTS: readonly (readonly [string, string, string, number, number, number])[] = [
  ['browser-strategy', 'Driftmarket', 'Browser strategy', 12.0, 161, 378],
  ['mm-dnd-rpg', 'The Last Seat Home', 'Party RPG', 11.8, 172, 580],
  ['jrpg', 'Knucklefall League', 'jRPG', 12.0, 165, 430],
  ['mech-shooter', 'Switchback Aces', 'Mech shooter', 11.9, 137, 357],
  ['browser-arpg', 'Bells of Cinder Abbey', 'Action RPG', 12.1, 179, 298],
  ['decision-hero-story', 'Be Me Till Midnight', 'Decision story', 12.0, 169, 1408],
  ['hex-tbs', 'Towers of the Tusklands', 'Turn-based strategy', 12.3, 140, 273],
  ['wasteland-racing', 'Split the Floe', 'Racing', 12.1, 193, 369],
  ['crpg-fallout', 'The Town We Tow', 'cRPG', 12.0, 144, 303],
  ['battle-chess', 'A Murder in Four Takes', 'Battle chess', 11.8, 160, 353],
];

describe('showcase data', () => {
  const s = getShowcase();

  it('holds the ten games with exactly the measured facts', () => {
    expect(s.games.map((g) => [g.id, g.title, g.genre, g.hours, g.commits, g.fps])).toEqual(FACTS);
  });

  it('opens on Driftmarket, names the one agent, and gives every game a logline and its controls', () => {
    expect(s.featured).toBe('browser-strategy');
    expect(s.agent).toBe('GPT 6.3 Astra');
    expect(s.split.eveningHours + s.split.overnightHours).toBe(12);
    for (const g of s.games) {
      expect(g.logline.length, g.id).toBeGreaterThan(20);
      expect(g.controls.length, g.id).toBeGreaterThan(2);
    }
  });

  it('omits absent values instead of writing null', () => {
    expect(nulls(raw)).toEqual([]);
  });

  it('has every committed media file the page asks for', () => {
    const urls = s.games.flatMap((g) => [
      showcaseMedia.cover(g.id),
      ...showcaseMedia.coverSet(g.id).split(', ').map((x) => x.split(' ')[0]!),
      showcaseMedia.frame(g.id),
      showcaseMedia.concept(g.id),
      showcaseMedia.clip(g.id),
    ]);
    expect(urls.filter((u) => !fs.existsSync(served(u)))).toEqual([]);
  });

  it('keeps the committed media under about 25 MB', () => {
    const dir = path.join(PUBLIC, 'art', 'showcase');
    const bytes = fs
      .readdirSync(dir, { withFileTypes: true, recursive: true })
      .filter((e) => e.isFile())
      .reduce((n, e) => n + fs.statSync(path.join(e.parentPath, e.name)).size, 0);
    expect(bytes).toBeLessThan(25 * 1024 * 1024);
  });

  it('keeps the playable builds out of git', () => {
    expect(fs.readFileSync(path.join(APP, '.gitignore'), 'utf8')).toMatch(/^public\/play\/$/m);
  });
});

describe('playable builds', () => {
  it('lists only the games whose build has an index.html', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'poof-showcase-'));
    try {
      expect(playableIds(['jrpg', 'hex-tbs'], dir)).toEqual([]);
      fs.mkdirSync(path.join(dir, 'play', 'hex-tbs'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'play', 'hex-tbs', 'index.html'), '<!doctype html>');
      fs.mkdirSync(path.join(dir, 'play', 'jrpg'), { recursive: true }); // a folder without a build
      expect(playableIds(['jrpg', 'hex-tbs'], dir)).toEqual(['hex-tbs']);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('offers no Play in a production build unless SHOWCASE_PLAY=1 (the builds are not hosted yet)', () => {
    expect(playEnabled({ NODE_ENV: 'development' })).toBe(true);
    expect(playEnabled({ NODE_ENV: 'test' })).toBe(true);
    expect(playEnabled({ NODE_ENV: 'production' })).toBe(false);
    expect(playEnabled({ NODE_ENV: 'production', SHOWCASE_PLAY: '1' })).toBe(true);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'poof-showcase-'));
    try {
      fs.mkdirSync(path.join(dir, 'play', 'jrpg'), { recursive: true });
      fs.writeFileSync(path.join(dir, 'play', 'jrpg', 'index.html'), '<!doctype html>');
      expect(playableIds(['jrpg'], dir, false)).toEqual([]);
      expect(playableIds(['jrpg'], dir, true)).toEqual(['jrpg']);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('the build drops out/play/ after the export', () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(APP, 'package.json'), 'utf8')) as { scripts: Record<string, string> };
    expect(pkg.scripts.build).toMatch(/node scripts\/strip-play\.mjs$/);
  });
});

describe('the masthead', () => {
  // ShelfLink is mocked above (href + class only), so "current" is read from the selected class.
  const links = (html: string) => [...html.matchAll(/<a href="([^"]+)" class="([^"]*)">([^<]+)<\/a>/g)].map((m) => ({ href: m[1], cls: m[2], text: m[3] }));
  it('links to the showcase from every stage and marks it current only on /showcase/', () => {
    for (const stage of ['A', 'B', 'C'] as const) {
      const nav = links(renderToStaticMarkup(<Masthead stage={stage} home={false} />));
      expect(nav.find((l) => l.text === 'Showcase')).toEqual({ href: '/showcase/', cls: 'as-btn', text: 'Showcase' });
    }
    const nav = links(renderToStaticMarkup(<Masthead stage="A" home current="showcase" />));
    expect(nav.filter((l) => l.cls.includes('selected')).map((l) => l.text)).toEqual(['Showcase']);
  });
});

describe('the showcase header', () => {
  const s = getShowcase();
  const render = (playable: readonly string[]) =>
    renderToStaticMarkup(<Showcase games={s.games} featured={s.featured} agent={s.agent} engine={s.engine} split={s.split} playable={playable} />);

  it('without the builds: no Play, the clip and a note that the build is absent', () => {
    const html = render([]);
    expect(html).not.toContain('sc-play');
    expect(html).not.toContain('<iframe');
    expect(html).toContain(`src="${showcaseMedia.clip('browser-strategy')}"`);
    expect(html).toContain('You cannot play this game here yet.');
    // Nothing else on the page may invite the visitor to play here: a public build offers no Play.
    expect(html).not.toMatch(/play it (?:there|here|right here)|playable build/i);
  });

  it('with the build: Play for the featured game, the phone note, and still no game loaded', () => {
    const html = render(['browser-strategy']);
    expect(html).toMatch(/class="primary sc-play"[^>]*>.*Play Driftmarket/);
    expect(html).toContain('On a phone, watch the clip');
    expect(html).not.toContain('<iframe');
    expect(html).not.toContain('You cannot play this game here yet.');
    expect(html).toContain('and play it there');
  });

  it('the page intro and its search description promise play only where play is offered', () => {
    expect(showcaseWords(true).invite).toMatch(/play it right here/);
    expect(showcaseWords(false).invite).not.toMatch(/play it/);
    const page = fs.readFileSync(path.join(APP, 'app/showcase/page.tsx'), 'utf8');
    expect(page).toContain('showcaseWords(playable.length > 0).invite');
    expect(page).not.toMatch(/play it right here|Play one here|playable games/i);
  });

  it('says who made the game, how long it took and where it started, and leads to making your own', () => {
    const html = render([]);
    expect(html).toContain('Made by <b>one AI agent</b>, <span class="sc-nb">GPT 6.3 Astra</span>, in about <b>12 hours</b>, from <b>one approved picture</b>.');
    expect(html).toContain(`src="${showcaseMedia.concept('browser-strategy')}"`);
    expect(html).toContain('Make your own game');
    // Both "make your own" buttons hand the agent the game on show (not the page-wide data-act="agent").
    expect(html.match(/data-agent="showcase"/g)).toHaveLength(2);
    // The ten cases, the featured one pressed.
    expect(html.match(/class="sc-case"/g)).toHaveLength(10);
    expect(html.match(/class="sc-case" aria-pressed="true"/g)?.length).toBe(1);
  });

  it('never autoplays from markup (reduced motion is honoured on the client)', () => {
    expect(render([])).not.toMatch(/<video[^>]*autoplay/i);
  });
});
