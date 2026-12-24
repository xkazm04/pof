/* eslint-disable no-console -- a CLI: printing is its output */
// The one-time clean-up of what test runs left loose in the OS temp dir before each run had a folder of its own.
//   node scripts/storage/sweep.mjs --temp-leftovers [--apply] [--older-than-hours N]
// Lists by name pattern (count, size, newest date); removes only with --apply, and only what matches a pattern below,
// is older than N hours (24) by its newest file, holds no .keep and is not itself a link. Every pattern is a name a
// test of this repository gives, now or in its history; nothing is matched by a bare `pof` or `tmp` prefix.
import { lstatSync, readdirSync, rmdirSync, rmSync, unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DAY, measure } from './scratch.mjs';

/** Folders made by `mkdtemp`: the name a test gives, then exactly six characters of the OS's choosing. */
const MKDTEMP = [
  // the app's tests
  ...'ability-forms add-columns anim-png archeologist-allowlist arena arena-ev art asset audio balance-matrix bh-lane blueprint build-health bvh canon-damaged cap citygrid cli cli-args cli-crash cli-silent cli-split cli-stop combat combat-game combat-route concat contracts contracts-hard copies corpus decisions director-damaged dispatch echo feel-ue figure footage-gate frame-jail-test fs-guard game-evidence game-root gd-complete-validate gd-completion gd-harness-import generate generate-jobs godot-evidence godot-l2 harness-owner harness-shots home icon iconlib iconmesh icons-partial import-escape intake-files jcal kits-empty kits-partial knowhow lanes-route ledger ledger-fail linear-bounds linear-guard linear-prop live-board logdir logdir-cwd logdir-q logdir-s loop loopmf lore-facts lotc-calib lotv-b lotv-c macro mcp-config mesh-routes mini-heavy nights one-damaged-row oracle path-guard places preflight preflight-maps progress-damaged progress-db progress-routes provenance py quality-scores reaper-retry recipes ref ref-swap refs refs-bad refs-partial regression-chronology regression-miss review-ledger review-null rig-check rules-seed runners save-audit scaffold-route scan-assets scan-cap secrets secrets-out sheet sheetcut sizes sizewalk slots spend src-registry stage state-io static-game-ue stations story-map strip studio studio-git style-dna-edit style-dna-fork tool-path tree trial-world tripo-empty ue uebinding ueimp ueplan uestatic unreadable unsearched upgrade-race verify-conc verify-semantic view-gate vlm vocab voice voice-game water weekly-digest who workroom write'
    .split(' ').map((n) => `pof-${n}-`),
  ...'artifact-changes cast fm-callback-scope fm-history-delta gaps hall-asset print progress proof proven rules-scope tmpin'.split(' ').map((n) => `pof-test-${n}-`),
  ...'chrome codex config encode genre hall-req hook inject light runs strip sweep'.split(' ').map((n) => `poof-${n}-`),
  'poof clone ', 'poof showcase ',
  ...'agree final fresh gtai l0-voice measure media memo proto searched stamps theme voice'.split(' ').map((n) => `floor-${n}-`),
  'council-owner-', 'council-test-', 'deletion-boundary-', 'ds-out-', 'ds-outside-', 'gtai-quest-', 'gtai-quest-empty-', 'lanejson-', 'media-facts-',
  // standard/ and the marketplace
  'catalog-writer-', 'cook-cache-', 'cook-cli-', 'cook-store-', 'cook-verify-', 'cook-views-', 'pof-catalog-revision-',
  'pof-kestrel-', 'pof-ktxtool-', 'pof-phase2-run-', 'pof-texture-', 'pof-texture-heavy-', 'poof-bridge-test-', 'poof-play-',
];

const escaped = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** `{ label, test, folder }`: what one pattern matches. */
export const PATTERNS = [
  ...MKDTEMP.map((prefix) => ({ label: `${prefix}??????`, test: new RegExp(`^${escaped(prefix)}[A-Za-z0-9]{6}$`), folder: true })),
  // named by process id and time
  { label: 'pof-test-<name>-<pid>[-<time>]', test: /^pof-test-(registered-games|move-game|links)-\d+-\d+$/, folder: true },
  { label: 'pof-batch-<time>', test: /^pof-batch-\d{10,}$/, folder: true },
  { label: 'pof-vitest-ai-(record-run|history)-<pid>', test: /^pof-vitest-ai-(record-run|history)-\d+$/, folder: true },
  { label: 'pof-test-*.db[-wal|-shm]', test: /^pof-test-.*\.db(-wal|-shm)?$/, folder: false },
];

/** Children of this folder are the tests' own databases and what was made beside them; each is judged by its own age. */
export const SHARED = 'pof-vitest';

/** One entry's size and newest write, without following links; null when it went while we looked. */
function look(abs) {
  let st;
  try { st = lstatSync(abs); } catch { return null; }
  if (st.isSymbolicLink()) return null;
  if (!st.isDirectory()) return { folder: false, bytes: st.size, newestMs: st.mtimeMs, pinned: false };
  const m = measure(abs);
  return { folder: true, bytes: m.bytes, newestMs: m.newestMs || st.mtimeMs, pinned: m.keeps.length > 0 };
}

/** Links and junctions go as themselves first, so the recursive removal has none to walk through. */
function unlinkLinks(dir) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const at = join(dir, e.name);
    if (e.isSymbolicLink()) { try { unlinkSync(at); } catch { rmdirSync(at); } } else if (e.isDirectory()) unlinkLinks(at);
  }
}

const names = (dir) => { try { return readdirSync(dir); } catch { return []; } };

/** What matches, by pattern: `{ label, entries: [{ abs, bytes, newestMs, stale, folder }] }`, and the Poof-looking rest. */
export function surveyTemp(root, { now = Date.now(), minAgeMs = DAY } = {}) {
  const groups = new Map();
  const unmatched = new Map();
  const add = (label, abs, seen) => {
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push({ abs, ...seen, stale: !seen.pinned && now - seen.newestMs >= minAgeMs });
  };
  for (const name of names(root)) {
    if (name === SHARED) {
      for (const child of names(join(root, name))) {
        const seen = look(join(root, name, child));
        if (seen) add(`${SHARED}/*`, join(root, name, child), seen);
      }
      continue;
    }
    const candidates = PATTERNS.filter((p) => p.test.test(name));
    const seen = candidates.length || /^po?of/i.test(name) ? look(join(root, name)) : null;
    if (!seen) continue;
    const hit = candidates.find((p) => p.folder === seen.folder);
    if (hit) add(hit.label, join(root, name), seen);
    else {
      const shape = name.replace(/\d{3,}/g, 'N');
      unmatched.set(shape, (unmatched.get(shape) ?? 0) + 1);
    }
  }
  return { groups: [...groups].map(([label, entries]) => ({ label, entries })), unmatched };
}

export function removeStale(groups) {
  let removed = 0; let failed = 0; let bytes = 0;
  for (const entry of groups.flatMap((g) => g.entries).filter((e) => e.stale)) {
    try {
      if (lstatSync(entry.abs).isSymbolicLink()) continue;
      if (entry.folder) { unlinkLinks(entry.abs); rmSync(entry.abs, { recursive: true, force: true }); } else unlinkSync(entry.abs);
      removed++; bytes += entry.bytes;
    } catch { failed++; }
  }
  return { removed, failed, bytes };
}

const mb = (b) => (b / 2 ** 20).toFixed(1);
const date = (ms) => new Date(ms).toISOString().slice(0, 16).replace('T', ' ');

/** `root` is a parameter for tests only: the command line has no way to point the removal anywhere else. */
export function runLeftovers({ apply = false, olderThanHours = 24, root = tmpdir(), out = console.log, now = Date.now() } = {}) {
  const { groups, unmatched } = surveyTemp(root, { now, minAgeMs: olderThanHours * 3600_000 });
  const total = (list) => list.reduce((s, e) => s + e.bytes, 0);
  const all = groups.flatMap((g) => g.entries);
  for (const g of [...groups].sort((a, b) => b.entries.length - a.entries.length)) {
    const newest = g.entries.reduce((m, e) => Math.max(m, e.newestMs), 0);
    const young = g.entries.filter((e) => !e.stale).length;
    out(`leftovers: ${String(g.entries.length).padStart(6)}  ${mb(total(g.entries)).padStart(8)} MB  newest ${date(newest)}  ${young ? `(${young} kept) ` : ''}${g.label}`);
  }
  const other = [...unmatched].sort((a, b) => b[1] - a[1]);
  if (other.length) out(`leftovers: not matched, never removed: ${other.slice(0, 40).map(([n, c]) => `${n} x${c}`).join(', ')}${other.length > 40 ? ` and ${other.length - 40} more names` : ''}`);
  const stale = all.filter((e) => e.stale);
  out(`leftovers: ${all.length} matched (${mb(total(all))} MB), ${stale.length} older than ${olderThanHours} h (${mb(total(stale))} MB) in ${root}`);
  if (!apply) { out('leftovers: DRY RUN: --apply removes what is old enough'); return 0; }
  const done = removeStale(groups);
  out(`leftovers: DONE: removed ${done.removed} (${mb(done.bytes)} MB), ${done.failed} could not be removed`);
  return done.failed ? 1 : 0;
}
