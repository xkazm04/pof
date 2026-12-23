// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { floorGame } from '@/lib/floor/read/game';
import { isInternalWording } from '@/lib/floor/read/internalWords';
import { armsPages } from '@/lib/floor/read/l2/arms';
import { characterPages } from '@/lib/floor/read/l2/character';
import { l2Ctx } from '@/lib/floor/read/l2/entry';
import { withRecords } from '@/lib/floor/read/l2/related';
import { described, valuesAndNotes, writer } from '@/lib/floor/read/l2/written';
import { storeRecords } from './recordRows';

storeRecords();

/** What only Sources shows: files, raw texts, engine ids and the table a figure was read from. */
const SOURCES = new Set(['asWritten', 'statsNotes', 'resistanceNotes', 'source', 'sources', 'statsSource', 'ratingsSource', 'typeBasis', 'raw', 'full', 'from', 'path', 'cells', 'timing', 'kind', 'key', 'id', 'node', 'weaponId', 'abilityId', 'stats']);

function shown(v: unknown, at: string, out: string[]): string[] {
  if (typeof v === 'string') { if (isInternalWording(v)) out.push(`${at}: ${v}`); }
  else if (Array.isArray(v)) v.forEach((x) => shown(x, at, out));
  else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!SOURCES.has(k)) shown(x, `${at}.${k}`, out);
  return out;
}

describe.each(['pof', 'gtai'])('%s: characters, weapons, abilities and spells', (id) => {
  const g = floorGame(id);
  if (!g.ok) throw new Error(g.error.error);
  const ctx = l2Ctx(g.data);
  const pages = [...characterPages(ctx), ...armsPages(ctx)];

  it('no text a page shows names code, a file or a task', () => {
    expect(pages.length).toBeGreaterThan(50);
    expect(pages.flatMap((p) => shown(p.item, `${p.kind}:${p.key}`, []))).toEqual([]);
  });
  it('a display rating is never given as a number of the fight', () => {
    const sheets = pages.flatMap((p) => (p.item.kind === 'character' && p.item.sheet ? [p.item.sheet] : []));
    expect(sheets.some((s) => s.ratings)).toBe(true);
    expect(sheets.filter((s) => s.ratings && s.stats)).toEqual([]);
  });
  it('the records around a page are worked out for that page only', () => {
    const sword = pages.find((p) => p.key === 'item-1');
    if (!sword) return;
    const again = withRecords(ctx, sword).item;
    expect(again.kind).toBe('weapon');
    expect(sword.item).not.toHaveProperty('conflicts');
  });
});

describe('texts made readable', () => {
  it('a description keeps what each sentence says before its first code name', () => {
    expect(described('Vael anchors the hub: an officer at level 5 (STR 16), configured over AARPGNPCActor with a role. He is a talker first: the talk is UARPGDialog. SKM_Manny is his mesh.'))
      .toBe('Vael anchors the hub: an officer at level 5 (STR 16). He is a talker first.');
  });
  it('a caption loses its code name, or says it as words where the sentence needs it; the original is kept', () => {
    const w = writer();
    expect(w.name('Caption', 'Impact on patrol cop (cop_patrol_claw_throw.png)')).toBe('Impact on patrol cop');
    expect(w.name('Caption', 'Impact on ped_elder (ped_elder_claw_throw.png)')).toBe('Impact on ped elder');
    expect(w.asWritten.map((x) => x.text)).toEqual(['Impact on patrol cop (cop_patrol_claw_throw.png)', 'Impact on ped_elder (ped_elder_claw_throw.png)']);
  });
  it('parts the values of a stat block from its notes to programmers', () => {
    expect(valuesAndNotes({ health: 420, damageType: 'Physical', tuningPath: 'These live in GetArchetypeDefaults, not a table' }))
      .toEqual({ values: { health: 420, damageType: 'Physical' }, notes: { tuningPath: 'These live in GetArchetypeDefaults, not a table' } });
  });
});
