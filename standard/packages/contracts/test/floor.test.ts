import { describe, expect, it } from 'vitest';
import {
  FLOOR_STRUCTURE_FORMAT,
  FLOOR_THEME_TOKEN_NAMES,
  FLOOR_WRITE_OPS,
  LORE_FORMAT,
  SURVEY_FORMAT,
  THEME_FORMAT,
  parseFloorStructure,
  parseLore,
  parsePofTheme,
  parseSurvey,
  themeValueProblem,
  type ParseResult,
} from '@pof-std/contracts';

const pathsOf = (r: ParseResult<unknown>) => (r.ok ? [] : r.issues.map((i) => i.path));
const T = '2026-12-21T13:08:31.886Z';

const structure = (over: Record<string, unknown> = {}) => ({
  groups: [{ id: 'story', label: 'Story and progression', order: 1 }, { id: 'core', label: 'Core', order: 4 }],
  areas: [
    { id: 'quests', group: 'story', label: 'Quests', symbol: 'quests', lot: { x: 1, y: 0 }, size: 'M', state: 'measured', source: 'status snapshot production.acts' },
    { id: 'saving', group: 'core', label: 'Saving', state: 'no-source', note: 'nothing measures it yet' },
    { id: 'multiplayer', group: 'core', label: 'Multiplayer', state: 'proposed' },
  ],
  reason: 'The derived default put quests in Core; the game tracks them as story.',
  by: 'Opus 5.5',
  ...over,
});

const lore = (over: Record<string, unknown> = {}) => {
  const facet = { state: 'unknown', note: 'no document has a slot for it' };
  const score = { done: 0, partial: 0, missing: 0, unknown: 1 };
  const tally = { cells: 1, all: score, perFacet: {} };
  return {
    format: LORE_FORMAT, game: 'rtai', asOf: T,
    facetKeys: { characters: ['identity'], places: ['description'], factions: ['identity'] },
    counts: {
      characters: { total: 1, inL1: 1, documentOnly: 0, byKind: { protagonist: 1 }, facets: tally, l1Facets: tally },
      places: { total: 0, inL1: 0, documentOnly: 0, facets: tally },
      timeline: { total: 1, byState: { written: 1 }, byAct: { prologue: { written: 1 } }, byOrderBasis: { explicit: 1 }, excludedStatusBeats: 0 },
      factions: { total: 0, facets: tally },
      threads: { total: 0, byPayoffState: {} },
      gaps: { total: 0, byKind: {} },
    },
    characters: [{
      id: 'rivet', name: 'Rivet', kind: 'protagonist', l1: { node: 'characters', id: 'rivet' }, docs: [],
      facets: {
        identity: { state: 'done', source: 'pof/games/gtai/voices/rivet.md:5', excerpt: 'the only robot that survived' },
        backstory: facet, motivation: facet, voice: facet, relationships: facet, secret: facet, appearances: facet, look: facet,
      },
      mentions: { events: ['p-1'], places: [], threads: [] }, score: { done: 1, partial: 0, missing: 0, unknown: 7 },
    }],
    places: [],
    timeline: [{ order: 1, id: 'p-1', label: 'Rivet wakes on the line', act: 'prologue', orderBasis: 'explicit', state: 'written', characters: ['rivet'], places: [], source: 'pof/games/gtai/pitch.md:29' }],
    factions: [], threads: [], gaps: [],
    sources: [{ file: 'pof/games/gtai/pitch.md', citations: 2, role: 'the pitch' }],
    ...over,
  };
};

describe('floor write ops', () => {
  it('fixes the wire identifiers', () => {
    expect(FLOOR_WRITE_OPS).toEqual({ setStructure: 'pof.floor-structure/1', setLore: 'pof.lore/1', setSurvey: 'pof.survey/1' });
    expect([FLOOR_STRUCTURE_FORMAT, LORE_FORMAT, SURVEY_FORMAT, THEME_FORMAT]).toEqual(['pof.floor-structure/1', 'pof.lore/1', 'pof.survey/1', 'pof.theme/1']);
  });
});

describe('pof.floor-structure/1 (setStructure)', () => {
  it('accepts a structure override with who and why', () => {
    expect(parseFloorStructure(structure())).toMatchObject({ ok: true });
  });

  it('requires the reason, and refuses null for an optional key', () => {
    const { reason: _drop, ...noReason } = structure();
    void _drop;
    expect(pathsOf(parseFloorStructure(noReason))).toContain('reason');
    expect(pathsOf(parseFloorStructure(structure({ by: null })))).toContain('by');
  });

  it('refuses unknown groups, duplicate ids, the Hall lot and a taken lot', () => {
    const r = parseFloorStructure(structure({
      areas: [
        { id: 'quests', group: 'story', label: 'Quests', state: 'measured', lot: { x: 0, y: 0 } },
        { id: 'quests', group: 'nowhere', label: 'Again', state: 'partial', lot: { x: 2, y: 2 } },
        { id: 'acts', group: 'story', label: 'Acts', state: 'measured', lot: { x: 2, y: 2 } },
      ],
    }));
    expect(pathsOf(r)).toEqual(expect.arrayContaining(['areas.0.lot', 'areas.1.id', 'areas.1.group', 'areas.2.lot']));
  });

  it('refuses a state outside the honesty vocabulary and a size outside S/M/L', () => {
    const r = parseFloorStructure(structure({ areas: [{ id: 'x1', group: 'core', label: 'X', state: 'done', size: 'XL' }] }));
    expect(pathsOf(r)).toEqual(expect.arrayContaining(['areas.0.state', 'areas.0.size']));
  });
});

describe('pof.lore/1 (setLore)', () => {
  it('accepts the lore document shape', () => {
    expect(parseLore(lore())).toMatchObject({ ok: true });
  });

  it('refuses a facet state outside done|partial|missing|unknown and a timeline state outside written|outlined|missing', () => {
    const bad = lore();
    bad.characters[0].facets.look = { state: 'n/a', note: 'x' };
    bad.timeline[0].state = 'done';
    expect(pathsOf(parseLore(bad))).toEqual(expect.arrayContaining(['characters.0.facets.look.state', 'timeline.0.state']));
  });

  it('refuses a missing facet key and an unknown top-level key', () => {
    const bad = lore({ extra: true });
    delete (bad.characters[0].facets as Record<string, unknown>).secret;
    expect(pathsOf(parseLore(bad))).toEqual(expect.arrayContaining(['characters.0.facets.secret', '']));
  });
});

describe('pof.survey/1 (setSurvey)', () => {
  const item = { l1: 'districts-1', file: 'survey/prologue-yard.webp', widthM: 67.3, heightM: 72.3, pxPerM: 28.3, boundsM: [-3.6, -19.6, 63.6, 52.6], scene: 'res://boot/prologue/prologue.tscn', capturedAt: T, commit: '22d372170' };

  it('accepts survey captures relative to the game root', () => {
    expect(parseSurvey({ format: SURVEY_FORMAT, items: [item] })).toMatchObject({ ok: true });
  });

  it('refuses escaping paths, inverted bounds, non-image files and a bad commit', () => {
    const r = parseSurvey({ items: [
      { ...item, file: '../outside.webp' },
      { ...item, boundsM: [10, 0, 5, 1] },
      { ...item, file: 'survey/notes.txt' },
      { ...item, commit: 'HEAD' },
    ] });
    expect(pathsOf(r)).toEqual(expect.arrayContaining(['items.0.file', 'items.1.boundsM', 'items.2.file', 'items.3.commit']));
  });
});

describe('pof.theme/1 (pof.theme.json)', () => {
  const theme = {
    schema: 'pof.theme/1', extends: 'universal', label: 'RTAI: Riso Refined',
    tokens: {
      paper: '#f6efe1', 'font-ui': "'Bahnschrift', 'Segoe UI', system-ui, sans-serif",
      grain: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg'%3E%3Crect filter='url(%23n)'/%3E%3C/svg%3E\")",
    },
    art: { set: 'rtai', keys: ['weapons', 'hall'], dir: 'art/rtai' },
  };

  it('accepts a game theme over universal, with an inline data: image', () => {
    expect(parsePofTheme(theme)).toMatchObject({ ok: true });
  });

  it('knows the 53 universal token names and refuses any other', () => {
    expect(FLOOR_THEME_TOKEN_NAMES).toHaveLength(53);
    expect(pathsOf(parsePofTheme({ ...theme, tokens: { 'paper-dark': '#000000' } }))).toContain('tokens.paper-dark');
  });

  it('refuses a value that leaves a quote, a bracket or a comment open', () => {
    for (const v of ['"abc', "it's", 'rgb(1, 2, 3', 'calc((1px + 2px)', '1px)', '[a)', 'red /*', 'red /* x */']) expect(themeValueProblem(v), v).not.toBeNull();
    for (const v of [theme.tokens.grain, theme.tokens['font-ui'], 'url(data:image/png;base64,AA/BB)', '"a (b"']) expect(themeValueProblem(v as string), v as string).toBeNull();
  });

  it('refuses every other way a value can load something from elsewhere', () => {
    for (const v of [
      'image-set("https://example.com/x.png" 1x)',
      '-webkit-image-set("//example.com/x.png" 1x)',
      'IMAGE("https://example.com/x.png")',
      'cross-fade("https://example.com/x.png", red)',
      'src("https://example.com/x.png")',
      '\\75rl(https://example.com/x.png)',
      'u\\72l("https://example.com/x.png")',
    ]) expect(themeValueProblem(v), v).not.toBeNull();
    for (const v of ['image-set("data:image/png;base64,AAAA" 1x)', "'Bahnschrift', 'Segoe UI'", '0 0 0 2px rgba(0, 0, 0, .4)', 'var(--ink)', 'calc((1px + 2px) * 3)']) {
      expect(themeValueProblem(v), v).toBeNull();
    }
  });

  it('refuses a remote url(), declaration breaks, another base theme and duplicate art keys', () => {
    expect(themeValueProblem('url(https://example.com/x.png)')).not.toBeNull();
    expect(themeValueProblem('red; background: blue')).not.toBeNull();
    expect(themeValueProblem("url('data:image/png;base64,AAAA')")).toBeNull();
    const r = parsePofTheme({ ...theme, extends: 'studio-dark', art: { ...theme.art, keys: ['hall', 'hall'] } });
    expect(pathsOf(r)).toEqual(expect.arrayContaining(['extends', 'art.keys.1']));
  });
});
