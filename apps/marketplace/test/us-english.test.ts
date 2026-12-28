// The site is written in US English, sample games included, and without em dashes. Every page's source (comments
// taken out) and every data field a visitor can read is held to it. The art prompts in the data (`screen`, `scene`)
// are a record of what was asked for and are never shown, so they are not read here.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { getGames, getGenres } from '@m/data/load';
import { getShowcase } from '@m/data/showcase';

const APP = fileURLToPath(new URL('..', import.meta.url));

const BRITISH = new RegExp(
  `\\b(?:${[
    '[a-z]*(?:armour|behaviour|colour|favour|flavour|harbour|honour|humour|labour|neighbour|parlour|rumour|saviour|vapour)[a-z]*',
    '(?:analy|apologi|categori|customi|finali|memori|minimi|maximi|optimi|organi|personali|prioriti|reali|recogni|speciali|styli|summari|visuali)s(?:ed?|es|ers?|ing|ations?)',
    '(?:cancel|counsel|duel|label|level|marvel|model|quarrel|signal|travel|tunnel)l(?:ed|ers?|ing|ists?|ors?)',
    'councillors?', 'centre[ds]?', 'theatres?', '(?:kilo|centi|milli)?metres?', 'licence[ds]?', 'defence', 'offence',
    'grey(?:s|er|ish)?', 'cos(?:y|ier|iest)', '(?:snow)?plough[a-z]*', 'catalogues?', 'programmes?', 'jewellery', 'manoeuvre[a-z]*',
    'mould[a-z]*', 'sceptic[a-z]*', 'storeys?', 'tyres?', 'kerbs?', 'cheques?', 'pyjamas', 'skilful', 'fulfil', 'enrol',
    'learnt', 'dreamt', 'spelt', 'whilst', 'amongst', 'straight away', 'under way',
  ].join('|')})\\b`,
  'gi',
);

/** What in a text is not US English, or is an em dash. */
const faults = (text: string): string[] => [...(text.match(BRITISH) ?? []), ...(text.match(/—/g) ?? [])];

/** A source file without its comments (`https://` is not one: a line comment follows a space or starts the line). */
const withoutComments = (src: string): string => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');

function sources(dir: string): string[] {
  return fs.readdirSync(path.join(APP, dir), { withFileTypes: true }).flatMap((e) => {
    const p = `${dir}/${e.name}`;
    return e.isDirectory() ? sources(p) : /\.tsx?$/.test(e.name) ? [p] : [];
  });
}

describe('US English on every page', () => {
  it('knows a British spelling when it sees one, and leaves the American one and a comment alone', () => {
    expect(faults('Stylised art of a grey harbour — cosy, with travellers')).toEqual(['Stylised', 'grey', 'harbour', 'cosy', 'travellers', '—']);
    expect(faults('Stylized art of a gray harbor: cozy, with travelers. A promise, a surprise, the dialogue.')).toEqual([]);
    expect(withoutComments("// a colour\nconst url = 'https://example.org'; // grey\n/* cosy */ 'kept'")).toBe("\nconst url = 'https://example.org'; \n 'kept'");
  });

  it('in the source of every page', () => {
    const files = [...sources('app'), ...sources('src')];
    expect(files.length).toBeGreaterThan(80);
    const found = files.flatMap((f) => faults(withoutComments(fs.readFileSync(path.join(APP, f), 'utf8'))).map((w) => `${f}: ${w}`));
    expect(found).toEqual([]);
  });

  it('in the sample games, the genres and the showcase', () => {
    const texts: [string, readonly string[]][] = [
      ...getGames().map((g): [string, readonly string[]] => [g.id, [g.title, g.maker, g.logline, ...g.tags]]),
      ...getGenres().map((g): [string, readonly string[]] => [g.id, [g.name, g.short, g.hook, g.ask, ...g.knows]]),
      ...getShowcase().games.map((g): [string, readonly string[]] => [g.id, [g.title, g.genre, g.logline, ...g.controls]]),
    ];
    expect(texts.length).toBe(240 + 16 + 10);
    expect(texts.flatMap(([id, all]) => faults(all.join('\n')).map((w) => `${id}: ${w}`))).toEqual([]);
  });
});
