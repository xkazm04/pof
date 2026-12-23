/**
 * The starters in `standard/starters`, checked as what they are: folders a user gets a copy of. Each keeps the
 * contract in `starters/README.md` as far as a machine can read it, imports only what resolves from a copied folder,
 * names only files that exist, and passes the rule and balance checks it ships itself.
 */
import { execFile } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { parseEngineGame } from '@pof-std/contracts';
import { describe, expect, it, vi } from 'vitest';
import { parseStartersIndex } from '../packages/start/src/starters.ts';

const ROOT = fileURLToPath(new URL('../starters/', import.meta.url));
const SLOW = 120_000;
const run = promisify(execFile);
const read = (file: string): string => readFileSync(file, 'utf8');
const walkFiles = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const at = join(dir, name);
    return statSync(at).isDirectory() ? walkFiles(at) : [at];
  });
const importsOf = (source: string): string[] =>
  [...source.matchAll(/\b(?:from|import)\s*\(?\s*['"]([^'"]+)['"]/g)].map((m) => m[1]!);
const folders = readdirSync(ROOT).filter((name) => statSync(join(ROOT, name)).isDirectory());

it('lists every starter folder once, and every listed folder exists', () => {
  const index = parseStartersIndex(JSON.parse(read(join(ROOT, 'index.json'))));
  if (!index.ok) throw new Error(index.reason);
  expect(folders.length).toBeGreaterThan(0);
  expect(index.starters.map((s) => s.dir).sort()).toEqual([...folders].sort());
});

describe.each(folders)('starter %s', (id) => {
  const dir = join(ROOT, id);
  const files = walkFiles(dir);
  const name = (file: string): string => relative(dir, file).replaceAll('\\', '/');

  it('has the files of the contract, and its manifest and theme parse', () => {
    const needed = ['game.poof.json', 'index.html', 'main.ts', 'theme.json', 'SHAPE.md', 'README.md', 'art'];
    expect(needed.filter((f) => !existsSync(join(dir, f)))).toEqual([]);
    const manifest = parseEngineGame(JSON.parse(read(join(dir, 'game.poof.json'))));
    expect(manifest.ok && manifest.value.id).toBe(id);
    const theme = JSON.parse(read(join(dir, 'theme.json'))) as Record<string, unknown>;
    expect(theme.format).toBe('pof.starter-theme/1');
    expect(['palette', 'names', 'tuning', 'variants'].filter((k) => typeof theme[k] !== 'object')).toEqual([]);
  });

  it('goes by one name in its manifest, its page and its theme', () => {
    const { game } = (JSON.parse(read(join(dir, 'theme.json'))) as { names: { game: string } }).names;
    const { title } = JSON.parse(read(join(dir, 'game.poof.json'))) as { title: string };
    expect({ manifest: title, page: /<title>([^<]*)<\/title>/.exec(read(join(dir, 'index.html')))?.[1] }).toEqual({ manifest: game, page: game });
  });

  it('keeps its pictures as webp and under 1.5 MB', () => {
    const art = walkFiles(join(dir, 'art'));
    expect(art.filter((f) => !f.endsWith('.webp')).map(name)).toEqual([]);
    expect(art.reduce((sum, f) => sum + statSync(f).size, 0)).toBeLessThanOrEqual(1.5 * 1024 * 1024);
  });

  it('imports only the Standard and files of its own folder that exist', () => {
    const shipped = files.filter((f) => /\.ts$/.test(f) && !/\.test\.ts$|[\\/]tests?[\\/]/.test(f));
    const bad = shipped.flatMap((file) =>
      importsOf(read(file))
        .filter((target) => !target.startsWith('@pof-std/'))
        .filter((target) => {
          const at = join(dirname(file), target);
          return !target.startsWith('.') || !existsSync(at) || relative(dir, at).startsWith('..');
        })
        .map((target) => `${name(file)} -> ${target}`),
    );
    expect(bad).toEqual([]);
  });

  // A copied game sits in its own folder with Poof in ~/poof (START.md), so a command is run from that folder.
  it('gives only commands and links in its README and SHAPE that work in a copied game', () => {
    const wrong: string[] = [];
    for (const file of ['README.md', 'SHAPE.md'].map((f) => join(dir, f))) {
      const text = read(file);
      for (const m of text.matchAll(/\bnode (?:--?[\w-]+ )*([^\s`]+\.(?:ts|mjs))/g)) {
        const target = m[1]!;
        const at = target.startsWith('~/poof/') ? join(ROOT, '..', '..', target.slice('~/poof/'.length)) : join(dir, target);
        if (!existsSync(at)) wrong.push(`${name(file)}: node ${target}`);
      }
      for (const m of text.matchAll(/\]\((?!https?:|#)([^)#]+)[^)]*\)/g)) {
        if (!existsSync(join(dir, m[1]!))) wrong.push(`${name(file)}: ${m[1]}`);
      }
    }
    expect(wrong).toEqual([]);
  });

  it('says that the commands in its notes are not for a copied game', () => {
    const notes = read(join(dir, 'NOTES.md'));
    const authorOnly = /\b(?:tools|poof|game)\/[\w./-]+/.test(notes);
    expect(authorOnly && !notes.includes("These are the author's notes.")).toBe(false);
  });

  it('asks for nothing from the web, and every file its page and styles name exists', () => {
    const missing: string[] = [];
    for (const file of files.filter((f) => /\.(html|css)$/.test(f))) {
      for (const m of read(file).matchAll(/(?:src|href)="([^"#]+)"|url\(['"]?([^'")#]+)/g)) {
        const target = (m[1] ?? m[2])!;
        if (target.startsWith('data:')) continue;
        if (/^(https?:)?\/\//.test(target) || !existsSync(join(dirname(file), target))) missing.push(`${name(file)} -> ${target}`);
      }
    }
    expect(missing).toEqual([]);
  });
});

/** Checks that run under plain Node, the way the starter's own texts say to run them. */
const NODE_CHECKS = [
  'crpg/tests/routes.test.ts', 'jrpg/battle.test.ts', 'mech/duel.test.ts', 'platformer/tests/run.ts', 'racing/race.test.mjs',
  'roguelite/test/run.test.mjs', 'shooter/verify.ts', 'tactics/match.test.ts', 'tactics/rules.test.ts',
];

describe('the checks the starters ship', () => {
  it.each(NODE_CHECKS)('%s passes', async (file) => {
    const [id, ...rest] = file.split('/');
    await expect(run(process.execPath, [rest.join('/')], { cwd: join(ROOT, id!), timeout: SLOW })).resolves.toBeTruthy();
  }, SLOW);

  it('strategy: every decree, ending and lantern route holds in every season', async () => {
    const { verify } = await import('../starters/strategy/verify.ts');
    expect(verify().every((season) => season.wins > 0 && season.allLit > 0)).toBe(true);
  }, SLOW);

  it('story-rpg: every road and ending can be reached', async () => {
    const { verify } = await import('../starters/story-rpg/verify.ts');
    expect(verify().problems).toEqual([]);
  }, SLOW);

  it('tabletop-rpg: every die face and ending holds at every difficulty', async () => {
    const { verify } = await import('../starters/tabletop-rpg/verify.ts');
    for (const preset of [undefined, 'hard', 'gentle']) expect(verify(preset).endings).toHaveLength(4);
  }, SLOW);

  it('visual-novel: every reply sequence reaches one of the three endings', async () => {
    const { verify } = await import('../starters/visual-novel/verify.ts');
    expect(Object.keys(verify().endings)).toHaveLength(3);
  }, SLOW);

  // These two check at import and throw on a failure; they print their routes, which the gate does not need.
  it.each(['dating-sim/verify.ts', 'horror/story.test.ts'])('%s passes', async (file) => {
    const quiet = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const load = file === 'dating-sim/verify.ts' ? import('../starters/dating-sim/verify.ts') : import('../starters/horror/story.test.ts');
    await load;
    expect(quiet).toHaveBeenCalled();
    quiet.mockRestore();
  }, SLOW);
});
