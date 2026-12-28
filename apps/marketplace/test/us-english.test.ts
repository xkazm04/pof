// The site is written in US English, sample games included, and without em dashes. Every text in a page's source and
// every data field a visitor can read is held to it; the names a programmer gives (`cancelled`) are not text. The art
// prompts in the data (`screen`, `scene`) are a record of what was asked for and are never shown, so they are not read here.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { getGames, getGenres } from '@m/data/load';
import { getShowcase } from '@m/data/showcase';

const APP = fileURLToPath(new URL('..', import.meta.url));

const BRITISH = new RegExp(
  `\\b(?:${[
    '[a-z]*(?:armour|behaviour|colour|favour|flavour|harbour|honour|humour|labour|neighbour|parlour|rumour|saviour|vapour)[a-z]*',
    // "analyses" is left out: it is the American plural of "analysis" as well as a British verb.
    'analys(?:ed?|ers?|ing)', '(?:apologi|categori|customi|finali|memori|minimi|maximi|optimi|organi|personali|prioriti|reali|recogni|speciali|styli|summari|visuali)s(?:ed?|es|ers?|ing|ations?)',
    '(?:cancel|counsel|duel|label|level|marvel|model|quarrel|signal|travel|tunnel)l(?:ed|ers?|ing|ists?|ors?)',
    'councillors?', 'centre[ds]?', 'theatres?', '(?:kilo|centi|milli)?metres?', 'licence[ds]?', 'defence', 'offence',
    'grey(?:s|er|ish)?', 'cos(?:y|ier|iest)', '(?:snow)?plough[a-z]*', 'catalogues?', 'programmes?', 'jewellery', 'manoeuvre[a-z]*',
    'mould[a-z]*', 'sceptic[a-z]*', 'storeys?', 'tyres?', 'kerbs?', 'cheques?', 'pyjamas', 'skilful', 'fulfil', 'enrol',
    'learnt', 'dreamt', 'spelt', 'whilst', 'amongst', 'straight away', 'under way',
    // Another thing to an American: a cot is a camp bed there, a baby sleeps in a crib.
    'cots?',
  ].join('|')})\\b`,
  'gi',
);

/** What in a text is not US English, or is an em dash. */
const faults = (text: string): string[] => [...(text.match(BRITISH) ?? []), ...(text.match(/—/g) ?? [])];

/** A shader is a string too, with comments of its own. A line comment follows a space or starts the line, `https://` does not. */
const withoutComments = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');

/** The texts of a source file: its strings and the words between its tags. Not its comments, names, keys and imports. */
function textsOf(file: string, src: string): string[] {
  const out: string[] = [];
  const visit = (n: ts.Node): void => {
    if (ts.isImportDeclaration(n) || ts.isExportDeclaration(n)) return;
    const name = n.parent && ts.isPropertyAssignment(n.parent) && n.parent.name === n;
    if (!name && (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateHead(n) || ts.isTemplateMiddleOrTemplateTail(n) || ts.isJsxText(n))) out.push(withoutComments(n.text));
    ts.forEachChild(n, visit);
  };
  visit(ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS));
  return out;
}

function sources(dir: string): string[] {
  return fs.readdirSync(path.join(APP, dir), { withFileTypes: true }).flatMap((e) => {
    const p = `${dir}/${e.name}`;
    return e.isDirectory() ? sources(p) : /\.tsx?$/.test(e.name) ? [p] : [];
  });
}

describe('US English on every page', () => {
  it('knows a British spelling when it sees one, and leaves the American one alone', () => {
    expect(faults('Stylised art of a grey harbour — cosy, with travellers')).toEqual(['Stylised', 'grey', 'harbour', 'cosy', 'travellers', '—']);
    expect(faults('Stylized art of a gray harbor: cozy, with travelers. A promise, a surprise, the dialogue.')).toEqual([]);
    expect(faults('Two analyses, analyzed. A cancellation.')).toEqual([]);
    expect(faults('Analysed by an analyser, cancelled')).toEqual(['Analysed', 'analyser', 'cancelled']);
  });

  it('reads the texts of a source, and not its comments, names, keys and imports', () => {
    const src = `import a from './grey'; // a colour
      let cancelled = false; const tags = { cosy: 'one', 'creepy-cosy': 'two' };
      /* harbour */ export const X = () => <p title="three">four {\`five \${cancelled} six\`} 'https://example.org'</p>;`;
    expect(textsOf('x.tsx', src).map((t) => t.trim())).toEqual(['one', 'two', 'three', 'four', 'five', 'six', "'https://example.org'"]);
    expect(textsOf('x.tsx', '<p>It was cancelled in <b>grey</b></p>').flatMap(faults)).toEqual(['cancelled', 'grey']);
  });

  it('in the source of every page', () => {
    const files = [...sources('app'), ...sources('src')];
    expect(files.length).toBeGreaterThan(80);
    const found = files.flatMap((f) => faults(textsOf(f, fs.readFileSync(path.join(APP, f), 'utf8')).join('\n')).map((w) => `${f}: ${w}`));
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
