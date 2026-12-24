/**
 * Throwaway night roots shaped like the real ones (`kiro/gtai-n39/page-draft/lanes.json`, 2026-12-13):
 *  - `gtai-n7`  a full page: two lanes, shared calls, an encoded `v/` copy, a src-only clip, a missing text take;
 *  - `gtai-n12` a page whose schema is wrong (still read, with a problem);
 *  - `gtai-n3`  a root with no page; `gtai-nx` and `other` are not night roots.
 */
import fs from 'node:fs';
import path from 'node:path';
import { makeTempDir } from '@/__tests__/helpers/temp-dirs';

export const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');

export interface NightsFixture { base: string; glob: string; env: Record<string, string>; page: (night: string) => string; cleanup: () => void }

export function lanesDoc(night: string, masters: string, schema = 'gtai.night-page/1') {
  return {
    schema, note: 'test', night, title: `Night ${night}: 2 lanes`, lede: '2 lanes, 9 commits.', small: 'off by default',
    lanes_note: 'at most 3 media', how_to_play: ['# The arena', '& godot.exe --path x'],
    shared_calls: [['Merge the night?', 'Yes, all of it.']],
    lanes: [
      {
        id: 'alpha', short: 'alpha', name: 'Alpha', commits: 7, who: '`n-alpha`', verdict: 'the boss reads',
        got: ['a parry throws him'], weak: ['the car is most of the outline'],
        calls: [['Keep the crown gag?', 'Keep.'], ['How far is he thrown?']],
        report: 'x/REPORT.md',
        media: [
          { id: 'alpha-1', type: 'img', src: path.join(masters, 'gone.png'), caption: 'before | after' },
          { id: 'alpha-2', type: 'video', src: path.join(masters, 'clip.mp4'), caption: 'the clip' },
          { id: 'alpha-3', type: 'text', src: path.join(masters, 'missing.md') },
        ],
        sources: { got: 'REPORT' }, problems: ['no takes ranked'],
      },
      {
        id: 'beta', name: 'Beta', commits: 2, verdict: 'tooling', got: [], weak: [],
        calls: [['   '], ['Ship the smoke test?', 'Yes.']],
        media: [{ id: 'beta-1', type: 'img', src: 'relative/shot.png' }],
      },
    ],
  };
}

export function makeNightsFixture(): NightsFixture {
  const base = makeTempDir('pof-nights-');
  const masters = path.join(base, 'masters');
  fs.mkdirSync(masters);
  fs.writeFileSync(path.join(masters, 'clip.mp4'), Buffer.alloc(256, 3));
  const page = (night: string) => path.join(base, `gtai-${night}`, 'page-draft');
  fs.mkdirSync(path.join(page('n7'), 'v'), { recursive: true });
  fs.writeFileSync(path.join(page('n7'), 'lanes.json'), JSON.stringify(lanesDoc('n7', masters), null, 1));
  fs.writeFileSync(path.join(page('n7'), 'v', 'alpha-1.jpg'), PNG);
  fs.writeFileSync(path.join(page('n7'), 'v', 'alpha-2.jpg'), PNG); // a clip's poster is not the clip
  fs.mkdirSync(page('n12'), { recursive: true });
  fs.writeFileSync(path.join(page('n12'), 'lanes.json'), JSON.stringify(lanesDoc('n12', masters, 'gtai.night-page/0')));
  fs.mkdirSync(path.join(base, 'gtai-n3'));
  fs.mkdirSync(path.join(base, 'gtai-nx'));
  fs.mkdirSync(path.join(base, 'other'));
  const glob = path.join(base, 'gtai-n*');
  // The Studio page root is pinned inside the temp base too (absent until a test writes it), so a real
  // `<repo>/../gtai-studio` page can never leak into these suites.
  const env = { POF_GAME_NIGHTS_GTAI: glob, POF_GAME_STUDIO_PAGE_GTAI: path.join(base, 'gtai-studio') };
  return { base, glob, env, page, cleanup: () => fs.rmSync(base, { recursive: true, force: true }) };
}
