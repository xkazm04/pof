/**
 * DEV ONLY: the tech preview (see `previewViews.ts`), from the live view of 2026-12-18 and the game repo. The trend is
 * the full unit suite as measured on main, four dated points: README "Where it stands" at 3982af1a (2026-11-07, 1,691),
 * `evidence/gate.json` at d0da8cf23 (2026-11-18, 2,945), README at the n34 gate 0839b04ae (2026-11-30, 4,991) and
 * `build/evidence/unit-tests.json` at 316353ca1 (2026-12-18, 8,068). The repo holds no dated series of bench timings on
 * main, so no frame-time trend is drawn.
 */
import type { ViewBlock } from '@pof-std/contracts';
import { view } from './previewKit';

const productionReady: ViewBlock = {
  type: 'checklist', title: 'Production-ready Godot on Steam', source: 'Godot knowledge',
  items: [
    { label: 'Engine and godot-cpp pinned', state: 'done', evidence: 'versions.toml' },
    { label: 'CI green on main', state: 'done', evidence: 'run 50274795106 green on 787f6f9e2' },
    { label: 'Evidence at HEAD', state: 'partial', evidence: '316353ca1: lint, unit 8068, scenarios 71, parity, export-audit pass' },
    { label: 'Render selftest goldens', state: 'failing', evidence: 'selftest goldens failed at 316353ca1' },
    { label: 'Inside the perf budget', state: 'failing', evidence: 'bench timed out at 316353ca1', problem: 'p-n42-crowd-perf' },
    { label: 'Release export + PCK audit in CI', state: 'partial', evidence: 'export-audit passes; ci.yml export job a stub (TST-04)' },
    { label: 'Measured on a Steam Deck', state: 'todo' },
    { label: 'Steam backend', state: 'todo', evidence: 'not vendored (sha256 TODO); NullBackend stands in' },
    { label: 'Crash reporting', state: 'todo', evidence: 'the crash reporter pin in versions.toml is TODO' },
    { label: 'Bundled fonts', state: 'missing', problem: 'p-no-font' },
  ],
};

export const tech = view([productionReady], [
  { type: 'figure', value: 'Godot 4.7.2', unit: 'GDScript + one C++ GDExtension', label: 'godot-cpp e103d348 (api 4.7), GUT 9.7.1, gdtoolkit 4.5.0, Node 24' },
  {
    type: 'checklist', title: 'What a production-ready Godot game on Steam still needs', source: 'Godot knowledge',
    items: [
      { label: 'Engine, templates, godot-cpp, test framework pinned', state: 'done', evidence: 'versions.toml (SHA-512 of the official builds, checked 2026-11-02)' },
      { label: 'CI runs lint, import, tests, native, export on every push', state: 'done', evidence: 'all six jobs green on 787f6f9e2 (run 50274795106), first since 2026-11-21' },
      { label: 'Machine evidence at HEAD for Poof', state: 'partial', evidence: 'at 316353ca1: lint, unit 8068, scenarios 71, parity, export-audit pass; bench timed out; goldens failed; HEAD a5c0afb4b is 5 commits on' },
      { label: 'Render selftest goldens match', state: 'failing', evidence: 'selftest goldens failed at 316353ca1' },
      { label: 'Native sim matches the GDScript reference', state: 'done', evidence: 'parity pass at 316353ca1; gate.json: bit for bit over 1,200 steps' },
      { label: 'Determinism and replay', state: 'done', evidence: '--replay exit 0/1/2 (SIM-05); per-OS digests pinned (DEVIATION SIM-04, 787f6f9e2)' },
      { label: 'Export presets committed, dev code excluded', state: 'done', evidence: 'project/export_presets.cfg: 10 presets' },
      { label: 'Release export and PCK audit gated in CI', state: 'partial', evidence: 'export-audit evidence passes at 316353ca1; ci.yml export job still echoes a warning (DEVIATION TST-04)' },
      { label: 'Perf budget held (1% low > 45 fps, p99 <= 7 ms)', state: 'failing', evidence: 'bench timed out at 316353ca1; N42 crowding and reduced-effects regressions open', problem: 'p-n42-crowd-perf' },
      { label: 'Steam Deck measured (40 fps target, 30 hard)', state: 'todo', evidence: 'never run on a Deck; CPU-throttle proxy only' },
      { label: 'Steam backend, achievements, cloud, overlay', state: 'todo', evidence: 'Steam backend not vendored (sha256 TODO); 3 achievements seeded' },
      { label: 'Crash reporting with symbols, opt-in', state: 'todo', evidence: 'crash reporter pin TODO in versions.toml; TEL-04 before the first external playtest' },
      { label: 'Save versioning with migration fixtures', state: 'done', evidence: 'project/tests/saves/v1.sav, progress_v1.sav, settings_v1.json (SAV-04)' },
      { label: 'Save folder matches the rulebook and Auto-Cloud', state: 'failing', problem: 'p-save-folder' },
      { label: 'Localisation pipeline (PO, Loc.t, lint)', state: 'partial', evidence: 'project/data/loc/en.po + po-lint; English only at launch (owner, 2026-12-18)' },
      { label: 'Bundled fonts with a fallback chain', state: 'missing', problem: 'p-no-font' },
      { label: 'Third-party notices generated at export', state: 'todo', evidence: 'EXP-09; no generator found under tools/' },
    ],
  },
  {
    type: 'trend', title: 'Unit tests passing on main (full GUT suite)', unit: 'tests', label: 'README, gate.json and the evidence writer, each at a main commit',
    better: 'up',
    points: [
      { at: '2026-11-07', value: 1691 },
      { at: '2026-11-18', value: 2945 },
      { at: '2026-11-30', value: 4991 },
      { at: '2026-12-18', value: 8068 },
    ],
  },
  {
    type: 'chips',
    items: [{ label: 'Windows + Deck (Linux depot)', state: 'decided' }, { label: '10 export presets', state: 'done' }, { label: 'no AI at play time', state: 'decided' }],
  },
  {
    type: 'bars', title: 'Section 20 hard limits (STANDARDS.md)', unit: 'ms',
    items: [
      { label: 'desktop frame (60 fps)', value: 16.6 }, { label: 'CPU p99 hard', value: 7, highlight: true },
      { label: 'native step hard', value: 3 }, { label: 'swap frame hard', value: 50 },
      { label: 'hitch log threshold', value: 25 }, { label: 'Deck frame (40 fps)', value: 25 },
    ],
  },
  {
    type: 'facts', title: 'How it runs',
    rows: [
      { label: 'Boot', value: '"$GODOT_BIN" --rendering-driver d3d12 --path project' },
      { label: 'Quest 1', value: 'res://boot/quest1.tscn' },
      { label: 'Evidence', value: 'node tools/evidence/run.mjs -> build/evidence/<kind>.json' },
      { label: 'Platforms', value: 'Windows (d3d12); Steam Deck via native Linux depot' },
      { label: 'Online', value: 'Steam achievements, Auto-Cloud, Rich Presence; no servers' },
      { label: 'Repo', value: 'private GitHub xkazm04/rtai with LFS; masters off git' },
    ],
  },
  {
    type: 'asks',
    items: [
      { question: 'Turn on opt-in crash reporting (and its privacy page) before the first outside playtest?', unlocks: 'the crash-reporting line, and when TEL-04 is due', dimension: 'tech.online' },
    ],
  },
]);
