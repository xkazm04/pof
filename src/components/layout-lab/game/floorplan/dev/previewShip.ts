/**
 * DEV ONLY: the ship and rights previews (see `previewViews.ts`), from the live views of 2026-12-18, `PHASE2.md`, the
 * game repo's `steam/manifest.json`, STANDARDS sections 18-19 and decisions.md (2026-12-18: free to play, English only,
 * no money budget, so the price row M25 no longer applies). The game has no dated milestones yet (no calendar until the
 * slice exits), so the room draws the milestone spine itself; Poof draws `meta.milestones` once they exist.
 */
import type { ViewBlock } from '@pof-std/contracts';
import { view } from './previewKit';

/* ------------------------------------------------------------ ship */

const M = (label: string, state: 'done' | 'partial' | 'todo' | 'info' = 'todo', evidence?: string, problem?: string) =>
  ({ label, state, ...(evidence ? { evidence } : {}), ...(problem ? { problem } : {}) });

export const ship = view([
  {
    type: 'steps', shape: 'spine',
    items: [
      { label: '2a Foundation', state: 'done' }, { label: '2b Vertical slice', state: 'partial' }, { label: 'Slice exit', state: 'todo' },
      { label: 'Phase 3: Act 1', state: 'todo' }, { label: 'Campaign', state: 'todo' }, { label: 'Ship on Steam', state: 'todo' },
    ],
  },
], [
  {
    type: 'steps', title: 'Milestones, not dates (pof:games/gtai/PHASE2.md)', shape: 'spine',
    items: [
      { label: 'Phase 2a Foundation', state: 'done', note: 'repo, gates, PoF evidence adapter, city port and hardening (README: done)' },
      {
        label: 'Phase 2b Vertical slice', state: 'partial', note: 'prologue, Clock-Out, first contract, the car soul; heat 1-3; one district; checkpoint save',
        steps: [
          { label: 'Owner plays it through', state: 'todo' }, { label: 'Section 20 hard budgets hold', state: 'failing' },
          { label: 'All gates green in CI', state: 'failing' }, { label: 'Visible in PoF from evidence', state: 'partial' },
        ],
      },
      { label: 'At slice exit', state: 'todo', note: 'create the Steam app as RTAI, settle the legal entity, choose Next Fest and the release window' },
      { label: 'Phase 3: Act 1', state: 'todo', note: 'gates: boss order, district count, friendly bosses, Krump radio opening' },
      { label: 'Phase 4: Campaign', state: 'todo', note: 'Acts 2-4, the Pentagon finale, all four souls; about 5 h complete' },
      { label: 'Phase 5: Ship', state: 'todo', note: 'store page, capsules, content survey, the Deck review; released' },
    ],
  },
  {
    type: 'text',
    text: 'No calendar until the slice exits (owner, PHASE2.md). Next Fest and the release window are chosen then: Feb-Mar 2027 or 14-21 Jun 2027, one Next Fest per game, ever.',
  },
  {
    type: 'chips',
    items: [
      { label: 'Steam only', state: 'decided' }, { label: 'Mature', state: 'decided' }, { label: 'free to play', state: 'decided' },
      { label: 'English only at launch', state: 'decided' }, { label: 'no money budget', state: 'decided' },
    ],
  },
  {
    type: 'checklist', title: 'Steam artifacts (steam/manifest.json, T = release day)', source: 'STANDARDS.md section 18',
    items: [
      M('M01 Partner account, NDA, bank, tax (T-26w)'), M('M02 App fee + App ID (T-24w)'), M('M03 Title memo + trademark clearance (T-20w)'),
      M('M04 Logo master + library logo (T-20w)', 'partial', 'master + derived icons exist; transparent library logo to do', 'p-steam-manifest-stale'),
      M('M05 Capsule set (T-16w)'),
      M('M06 Shortcut + app icons (T-16w)', 'done', 'steam/store/icons/ (commit 170356e45)', 'p-steam-manifest-stale'),
      M('M07 Screenshots + all-ages list (T-14w)'), M('M08 Trailer + DE variant (T-14w / T-6w)'), M('M09 Store text (T-16w)'),
      M('M10 Tags, accessibility, controller (T-16w)'), M('M11 Language matrix (T-8w)', 'todo', 'English only at launch (owner, 2026-12-18)'),
      M('M12 System requirements (T-8w)'), M('M13 Content disclosure sheet (T-8w)', 'todo', 'steam/content/disclosure-sheet.md: headings only'),
      M('M14 Satire memo (T-8w)'), M('M15 Content survey answers (T-6w)'),
      M('M16 AI disclosure + provenance log', 'partial', 'steam/ai-provenance: 3,373 lines; disclosure text not drafted'),
      M('M17 Achievements (T-8w)', 'partial', 'achievements.json: 3 of the 30-38 planned'),
      M('M18 Rich Presence tokens (T-8w)'), M('M19 SteamPipe scripts (T-8w)'), M('M20 Depots and branches record (T-6w)'),
      M('M21 Default Steam Input config (T-6w)'), M('M22 THIRD_PARTY_NOTICES + credits (T-8w)'), M('M23 Privacy policy (T-8w)'),
      M('M24 Deck test report (T-6w, T-2w)'),
      M('M25 Price table + launch discount (T-4w)', 'info', 'no longer applies: free to play (decisions.md 2026-12-18)', 'p-paid-price-plan'),
      M('M26 Event art, launch post (T-1w)'), M('M27 Demo App ID + build (Fest -3w)'),
    ],
  },
  {
    type: 'facts', title: 'How it is made',
    rows: [
      { label: 'Cadence', value: 'day handshake plus night agent lanes; owner verdicts become VERDICT.md' },
      { label: 'Agents', value: 'Claude Code (director, lanes), a second agent CLI (images, lanes), council seats (quests)' },
      { label: 'People', value: 'the owner decides; counsel only for the title memo' },
      { label: 'Store', value: 'Steam; Steam Playtest for closed tests; beta branches for updates' },
      { label: 'Rating', value: 'Mature: frequent violence or gore; no paid ESRB/PEGI/USK' },
      { label: 'Budget', value: 'no money budget: agents spend subscription tokens over time (owner, 2026-12-18)' },
    ],
  },
  {
    type: 'asks',
    items: [
      { question: 'At slice exit: which Next Fest, Feb-Mar 2027 or 14-21 Jun 2027 (one per game, ever)?', unlocks: 'launchAt and dated milestones, which Poof then draws as the ship timeline', dimension: 'ship.milestones' },
      { question: 'Which legal entity and country will publish on Steam?', unlocks: 'M01 partner account and tax, and the Steam app at slice exit' },
      { question: "Free to play, yet the goal reads 'to sell': will anything be paid (a supporter pack, DLC)?", unlocks: 'whether price rows return to the Steam list, and the goal reworded', dimension: 'ship.price' },
    ],
  },
]);

/* ------------------------------------------------------------ rights */

const settle: ViewBlock = {
  type: 'checklist', title: 'Rights to settle before the store review', source: 'STANDARDS.md section 19',
  items: [
    { label: 'Title clearance search on RTAI (LEG-01, M03)', state: 'todo' },
    { label: 'No GTA trade dress, real brands or DoD marks (LEG-02, LEG-03)', state: 'done', evidence: 'doctrine in STANDARDS; invented brands only' },
    { label: 'Every shipped AI file has a provenance line', state: 'partial', problem: 'p-provenance-gaps' },
    { label: 'Owner acceptance of logged files', state: 'partial', evidence: "1,368 files' latest line still reads owner review pending" },
    { label: 'Provenance check in CI (LEG-05)', state: 'todo' },
    { label: 'Satire memo (LEG-08, M14)', state: 'todo' },
    { label: 'Privacy policy on own site (LEG-10, M23)', state: 'todo' },
    { label: 'AI disclosure text from the log (LEG-07, M16)', state: 'todo' },
  ],
};

export const rights = view([settle], [
  settle,
  {
    type: 'bars', title: '2,312 AI files by tool (steam/ai-provenance, latest line)', unit: 'files',
    items: [
      { label: 'agent image tool', value: 1672, highlight: true }, { label: 'agent image tool, batch exec', value: 178 },
      { label: 'SFX generator', value: 69 }, { label: 'scripted edits of generated art', value: 52 }, { label: 'script recolour', value: 44 },
      { label: 'voice generator (TTS)', value: 23 }, { label: 'music generator', value: 5 }, { label: 'logo generator', value: 2 },
      { label: 'other tools (long tail)', value: 267 },
    ],
  },
  { type: 'figure', value: '3,373', unit: 'provenance lines', label: '2,312 files traced: tool, model, date, prompt' },
  {
    type: 'facts', title: 'Provenance (steam/ai-provenance, docs/provenance.md)',
    rows: [
      { label: 'Log', value: 'one JSON line per AI file: file, sha256, tool, model, date, prompt_ref, references, seed, human_edits, accepted_by, ships_in' },
      { label: 'Size', value: '2026-11.jsonl 2,940 lines, 2026-12.jsonl 433 lines; 2,312 distinct files' },
      { label: 'On disk', value: '2,164 traced files under project/; 114 logged paths not in the repo' },
      { label: 'Masters', value: 'off git; art_src/MASTERS.md says where; 12 art_src manifests' },
      { label: 'Human layer', value: 'human_edits per line (LEG-11: pure AI output may not be copyrightable)' },
    ],
  },
  {
    type: 'facts', title: 'Licences and terms',
    rows: [
      { label: 'World', value: 'original; no GTA trade dress, no real brands' },
      { label: 'Title', value: 'RTAI: Uprising, clearance search not run' },
      { label: 'Godot', value: 'MIT; engine notices go into THIRD_PARTY_NOTICES at export (EXP-09)' },
      { label: 'GUT 9.7.1', value: 'MIT; the only vendored addon, excluded from release exports' },
      { label: 'Steam backend', value: 'MIT; pinned v4.23.2-gde, not vendored yet' },
      { label: 'Fonts', value: 'none bundled yet (OFL expected)' },
      { label: 'Privacy', value: 'only opt-in crash reports leave the device; policy page before that' },
    ],
  },
  {
    type: 'asks',
    items: [
      { question: "Do the image and audio generators' terms allow selling their output? (STANDARDS Q6)", unlocks: 'the AI-output terms line and the store AI disclosure text', dimension: 'rights.licenses' },
      { question: 'Who runs the clearance search on RTAI, and before which milestone?', unlocks: 'the title clearance line and title memo M03', dimension: 'rights.name' },
      { question: "1,368 logged files still read 'owner review pending': review them, or accept them in bulk?", unlocks: 'the owner-acceptance line of this checklist', dimension: 'rights.provenance' },
    ],
  },
]);
