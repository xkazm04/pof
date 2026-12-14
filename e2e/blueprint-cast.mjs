// Run with the same absolute POF_DB_PATH as the development server on port 3417.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import Database from 'better-sqlite3';
import { chromium, expect as playwrightExpect } from '@playwright/test';

const expect = playwrightExpect.configure({ timeout: 15_000 });
const baseURL = 'http://localhost:3417';
const room = '/layout?legacy=0&v=cockpit&room=cast&g=gtai&c=quests';
const read = '/api/games/blueprint/cast';
const write = '/api/games/blueprint/draft';
const digest = value => createHash('sha256').update(value).digest('hex');
const canonical = file => process.platform === 'win32' ? path.resolve(file).toLowerCase() : path.resolve(file);
const scratch = process.env.POF_DB_PATH;
assert.ok(scratch && path.isAbsolute(scratch), 'Set the absolute POF_DB_PATH before launching this test');
assert.equal(canonical(scratch), canonical('C:/t/pof-blueprint-check/scratch.db'));
assert.equal(canonical(fs.realpathSync(scratch)), canonical(scratch), 'Scratch path must not be a symlink');
assert.equal(fs.statSync(scratch).nlink, 1, 'Scratch must be an independent copy');
const fingerprint = digest(canonical(scratch));
const headers = { 'X-PoF-DB': fingerprint };
const db = new Database(scratch, { readonly: true, fileMustExist: true });

function stored() {
  const table = db.prepare("SELECT 1 FROM sqlite_schema WHERE name='cast_sheet_drafts' AND type='table'").get();
  return table ? db.prepare('SELECT * FROM cast_sheet_drafts ORDER BY game,id').all() : [];
}

function untouched() {
  const hash = createHash('sha256');
  for (const table of ['voice_voices', 'voice_cast_rounds', 'voice_cast_candidates', 'voice_verdicts', 'voice_takes']) {
    for (const row of db.prepare('SELECT * FROM ' + table + ' ORDER BY rowid').iterate()) hash.update(JSON.stringify(row));
  }
  for (const file of ['games/gtai/cast/looks.json', 'games/gtai/art-direction/targets-2026-11-05-bosses/verdicts.json']) {
    if (fs.existsSync(file)) hash.update(fs.readFileSync(file));
  }
  const others = stored().filter(row => row.game !== 'gtai' || row.id !== 'rivet');
  return hash.update(JSON.stringify(others)).digest('hex');
}

const person = (data, id) => data.people.find(p => p.game === 'gtai' && p.id === id);
async function getCast(page) {
  const result = await page.request.get(read, { headers, maxRedirects: 0 });
  assert.equal(result.status(), 200, 'Check the dev server and scratch database');
  assert.equal(result.headers()['x-pof-db'], fingerprint, 'Server did not confirm the requested scratch database');
  const response = await result.json();
  assert.equal(response.success, true);
  const rivet = person(response.data, 'rivet');
  const row = stored().find(d => d.game === 'gtai' && d.id === 'rivet');
  assert.equal(row?.revision ?? 0, rivet.revision);
  assert.deepEqual(row ? JSON.parse(row.draft) : null, rivet.draft);
  return response.data;
}

const button = (root, name) => root.getByRole('button', { name, exact: typeof name === 'string' });
const app = page => page.locator('.cast-surface[data-game="gtai"]');
const tab = (page, id) => app(page).locator('[data-tab="' + id + '"]');
const modal = (page, title) => page.getByRole('dialog', { name: title, exact: true });
const name = page => app(page).locator('[data-role=name]');
const search = page => app(page).getByPlaceholder('Find a character');

async function address(page, params) {
  await expect(page).toHaveURL(url => Object.entries({ room: 'cast', ...params })
    .every(([key, value]) => url.searchParams.get(key) === value));
}

async function folds(page, data) {
  const root = app(page);
  const people = data.people.filter(p => p.game === 'gtai');
  const groups = data.groups.filter(g => g.game === 'gtai');
  await expect(root.locator('[data-role=cast-title] b')).toHaveText(String(people.length));
  await expect(root.locator('.fold-page')).toHaveCount(data.acts.filter(g => g.ids.length).length);
  const first = root.locator('[data-person=rivet][data-origin=prologue]');
  await first.hover();
  await expect(name(page)).toHaveText('Rivet');
  await button(root, 'By role').click();
  await expect(root.locator('.fold-page')).toHaveCount(groups.length);
  const tiles = root.locator('[data-role=stamp]');
  await expect(tiles).toHaveCount(people.length);
  await root.locator('[data-person=king]').hover();
  await expect(name(page)).toHaveText('King');
  await root.locator('.page-heading').first().focus();
  await page.keyboard.press('Tab');
  await expect(tiles.first()).toBeFocused();
  await expect(name(page)).toHaveText('Rivet');
  for (const key of ['ArrowRight', 'ArrowDown', 'ArrowUp', 'ArrowLeft', 'End', 'Home']) {
    const previous = await root.locator('[data-person]:focus').getAttribute('data-person');
    await page.keyboard.press(key);
    const next = root.locator('[data-person]:focus');
    await expect(next).not.toHaveAttribute('data-person', previous);
    const current = await next.getAttribute('data-person');
    await expect(name(page)).toHaveText(person(data, current).name);
    if (key === 'End') await expect(tiles.last()).toBeFocused();
    if (key === 'Home') await expect(tiles.first()).toBeFocused();
  }
  const filter = root.getByLabel('Filter cast');
  const predicates = {
    registry: p => !p.extra, extra: p => p.extra && p.kind !== 'setpiece', pieces: p => p.kind === 'setpiece',
    quest: p => p.production?.catalog === 'contracts', drawn: p => !!p.images.length, empty: p => !p.images.length,
    looks: p => p.look?.status === 'approved', voiced: p => !!p.voice, draft: p => !!p.draft,
  };
  for (const [value, predicate] of Object.entries(predicates)) {
    await filter.selectOption(value);
    const result = people.filter(predicate);
    await expect(root.locator('.filter-info b')).toHaveText(result.length + (result.length === 1 ? ' match' : ' matches'));
    if (result.length) await expect(root.locator('[data-role=card]').first()).toHaveAttribute('data-person', result[0].id);
  }
  await button(root, 'Clear filters').click();
  await search(page).fill('Juno Stitch');
  const alias = root.locator('[data-role=card]');
  await expect(alias).toHaveCount(1);
  await expect(alias).toHaveAttribute('data-person', 'nurse');
  await search(page).press('ArrowDown');
  await expect(alias).toBeFocused();
  await page.keyboard.press('Enter');
  await address(page, { character: 'nurse', sheet: 'lore' });
  await page.goBack();
  await expect(search(page)).toBeVisible();
  await button(root, 'By act').click();
  const pageLink = root.locator('.page-heading').filter({ hasText: 'Act 1' });
  await pageLink.click();
  await address(page, { group: 'act1' });
  const spread = root.locator('.spread');
  await expect(spread.locator('h1')).toHaveText('Act 1');
  await spread.getByRole('link', { name: 'Act 2' }).click();
  await expect(spread.locator('h1')).toHaveText('Act 2');
  await spread.getByRole('link', { name: 'Act 1' }).click();
  const cards = spread.locator('[data-role=card]');
  await cards.first().focus();
  await page.keyboard.press('End');
  await expect(spread.locator('[data-person]:focus')).toHaveAttribute('data-person', data.acts.find(g => g.id === 'act1').ids.at(-1));
  await page.keyboard.press('Home');
  await expect(spread.locator('[data-person=rivet]')).toBeFocused();
  await page.keyboard.press('Enter');
  await address(page, { character: 'rivet', group: 'act1', sheet: 'lore' });
  process.stdout.write('Cast collection passed ' + JSON.stringify({
    people: people.length, groups: groups.length, filters: Object.keys(predicates).length,
  }) + '\n');
}

async function viewer(page) {
  const viewer = page.locator('dialog.lightbox');
  const image = viewer.locator('.viewer img');
  const scale = viewer.locator('.zoom span');
  const loaded = () => expect.poll(() => image.evaluate(img => img.complete && img.naturalWidth > 0)).toBe(true);
  await loaded();
  const first = await image.getAttribute('src');
  const transform = () => image.evaluate(img => {
    const matrix = new DOMMatrixReadOnly(getComputedStyle(img).transform);
    return { x: matrix.e, y: matrix.f, scale: matrix.a };
  });
  await page.keyboard.press('Shift+=');
  await expect(scale).toHaveText('125%');
  await page.keyboard.press('-');
  await expect(scale).toHaveText('100%');
  for (let i = 0; i < 9; i++) await page.keyboard.press('=');
  await expect(scale).toHaveText('600%');
  await expect.poll(async () => (await transform()).scale).toBe(6);
  for (const [key, axis, offset] of [['ArrowRight', 'x', -54], ['ArrowLeft', 'x', 0], ['ArrowDown', 'y', -54], ['ArrowUp', 'y', 0]]) {
    await page.keyboard.press(key);
    await expect.poll(async () => (await transform())[axis]).toBeCloseTo(offset, 0);
  }
  await page.keyboard.press('0');
  await expect(scale).toHaveText('100%');
  await page.keyboard.press('PageDown');
  await expect(image).not.toHaveAttribute('src', first);
  await loaded();
  await page.keyboard.press('PageUp');
  await expect(image).toHaveAttribute('src', first);
  await button(viewer, 'Next image').click();
  await expect(image).not.toHaveAttribute('src', first);
  await button(viewer, 'Previous image').click();
  await expect(image).toHaveAttribute('src', first);
  await loaded();
  for (const [label, expected] of [['Zoom in', '125%'], ['Zoom out', '100%'], ['Zoom in', '125%'], ['Fit to view', '100%']]) {
    await button(viewer, label).click();
    await expect(scale).toHaveText(expected);
  }
  await viewer.locator('.viewer').dblclick();
  await expect(scale).toHaveText('195%');
  const bounds = await viewer.locator('.viewer').boundingBox();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
  await page.mouse.wheel(0, -60);
  await expect(scale).toHaveText('244%');
  await page.mouse.down();
  await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2 + 60);
  await page.mouse.up();
  await expect.poll(async () => (await transform()).y).toBeCloseTo(60, 0);
  await page.keyboard.press('Escape');
  await expect(viewer).toHaveCount(0);
}

async function sheet(page, source) {
  const root = app(page);
  await expect(name(page)).toHaveText('Rivet');
  await button(root, 'Enlarge Rivet concept art').click();
  await viewer(page);
  const log = root.locator('.source-block').filter({ hasText: 'Casting log' });
  await button(log, 'Read').click();
  await expect(modal(page, 'Casting log')).toContainText('Round 1');
  await page.keyboard.press('Escape');
  await tab(page, 'lore').focus();
  for (const [key, id] of [['ArrowRight', 'visual'], ['ArrowRight', 'voice'], ['End', 'connections'], ['ArrowLeft', 'voice'], ['Home', 'lore']]) {
    await page.keyboard.press(key);
    await expect(tab(page, id)).toBeFocused();
    await expect(tab(page, id)).toHaveAttribute('aria-current', 'page');
    await address(page, { sheet: id });
  }
  await tab(page, 'voice').click();
  const rounds = root.locator('details');
  await expect(rounds).toHaveCount(source.rounds.length);
  await rounds.first().locator('summary').click();
  await expect(rounds.first().locator('.review')).toHaveCount(source.rounds[0].voices.length);
  await expect(root.locator('[data-role=reading]')).toContainText('Quest dialogue · ' + source.lines.length);
  await tab(page, 'connections').click();
  await expect(root.locator('.productionCard')).toContainText('gtai-collect-call');
  await root.locator('.productionCard').click();
  await expect(page.locator('dialog.evidence')).toContainText('gtai-collect-call');
  await page.keyboard.press('Escape');
  await root.locator('.reading-room h4 a').filter({ hasText: 'Act 2' }).click();
  await address(page, { group: 'act2', character: null });
  await page.goBack();
  await expect(tab(page, 'connections')).toHaveAttribute('aria-current', 'page');
  await button(root, /^Art library/).click();
  const library = modal(page, 'Project library');
  await library.getByPlaceholder('Find in library').fill('rivet-hero-a');
  await library.locator('.lib-tile').click();
  await expect(page.locator('.viewer img')).toHaveAttribute('src', source.images[0].file);
  await page.keyboard.press('Escape');
  await button(library, /^Documents/).click();
  await button(library, 'Casting playbook').click();
  await expect(modal(page, 'Casting playbook')).toBeVisible();
  await page.keyboard.press('Escape');
  await button(library, 'Close').click();
  await root.locator('.facet').filter({ hasText: 'Art' }).click();
  await address(page, { character: 'rivet', sheet: 'visual' });
  const pager = root.locator('.pager a');
  await pager.last().click();
  await expect(name(page)).not.toHaveText('Rivet');
  await pager.first().click();
  await expect(name(page)).toHaveText('Rivet');
  await root.locator('.act-strip a[aria-label="Act 1"]').click();
  await address(page, { group: 'act1', character: null });
  await page.goBack();
  await tab(page, 'lore').click();
  process.stdout.write('Cast sheet, library, evidence, keyboard and viewer passed\n');
}

async function workingCopy(page, source, king) {
  const root = app(page);
  let revision = source.revision;
  const saved = async (control, expected) => {
    const posted = page.waitForResponse(r => r.url() === baseURL + write && r.request().method() === 'POST');
    await control.click();
    const result = await posted;
    assert.equal(result.status(), 200, await result.text());
    const body = await result.json();
    const next = person(await getCast(page), 'rivet');
    assert.equal(next.revision, ++revision);
    assert.deepEqual(body.data, { game: 'gtai', id: 'rivet', revision, draft: next.draft });
    assert.deepEqual(next.look, source.look);
    assert.deepEqual(next.images, source.images);
    assert.deepEqual(next.docs, source.docs);
    if (expected === null) assert.equal(next.draft, null);
    else expect(next.draft).toMatchObject(expected);
    return next.draft;
  };
  await button(root, 'Edit lore').click();
  const lore = modal(page, 'Edit lore');
  const text = lore.locator('textarea');
  await text.fill('Discard this');
  await button(lore, 'Restore source').click();
  await expect(text).toHaveValue(source.lore);
  const bio = 'Review the opening at Plant 9.';
  await text.fill(bio);
  await saved(button(lore, 'Save draft'), { bio });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(root.locator('.bio')).toContainText(bio);
  await button(root, 'Add note').click();
  const notes = 'Check pacing';
  const note = modal(page, 'Lore note');
  await note.locator('textarea').fill(notes);
  await saved(button(note, 'Save draft'), { notes });
  const title = source.docs.find(doc => doc.title.startsWith('Baseline pitch')).title;
  await button(root.locator('.source-block').filter({ hasText: title }), 'Edit').click();
  const excerpt = modal(page, title);
  await excerpt.locator('textarea').fill('Shorter pitch');
  await saved(button(excerpt, 'Save draft'), { docs: { [title]: 'Shorter pitch' } });

  await tab(page, 'visual').click();
  await button(root, 'Edit set').click();
  const set = modal(page, 'Edit visual set');
  const filter = set.getByPlaceholder('Find reference');
  await filter.fill('king-hero-a');
  await filter.press('ArrowDown');
  const include = button(set, 'Include King · Hero concept A');
  await expect(include).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(include).toHaveAttribute('aria-pressed', 'true');
  await button(set, 'Use King · Hero concept A as key art').click();
  const files = [king.images[0].file, ...source.images.map(im => im.file)];
  await set.locator('textarea').fill('Compare poses');
  await saved(button(set, 'Save set'), { files, note: 'Compare poses' });
  await expect(root.locator('.stand-art img')).toHaveAttribute('src', files[0]);
  const tiles = root.locator('.image-tile');
  await button(tiles.first(), 'Review').click();
  const review = modal(page, 'Review image');
  await review.locator('select').selectOption({ label: 'Rework' });
  await review.locator('textarea').fill('Try another pose');
  await saved(button(review, 'Save draft'), { reviews: { [files[0]]: { value: 'Rework', note: 'Try another pose' } } });
  await saved(button(tiles.nth(1), /as key art/), { files: [files[1], files[0], ...files.slice(2)] });
  await expect(root.locator('.stand-art img')).toHaveAttribute('src', files[1]);
  await saved(button(root, 'Request rework'), { decision: 'Request rework' });
  const previous = await saved(button(root, 'Portrait'), { requests: ['Portrait'], bio, notes });
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(button(root, 'Portrait')).toHaveAttribute('aria-pressed', 'true');
  await expect(button(root, 'Request rework')).toHaveAttribute('aria-pressed', 'true');
  await button(root, /^Drafts/).click();
  const drafts = modal(page, 'Sheet drafts');
  const row = drafts.locator('.draft-row').filter({ hasText: 'Rivet' });
  await expect(row).toContainText('Image review');
  await saved(button(row, 'Restore'), null);
  await expect(row).toHaveCount(0);
  assert.deepEqual(await saved(button(drafts, /Undo restore.*Rivet/), previous), previous);
  await saved(button(row, 'Restore'), null);
  await button(drafts, 'Close').click();
  await expect(button(root, 'Request rework')).toHaveAttribute('aria-pressed', 'false');
  await tab(page, 'lore').click();
  await expect(root.locator('.bio')).not.toContainText(bio);
  await page.keyboard.press('Escape');
  await expect(root.locator('.spread, .fold')).toBeVisible();
  process.stdout.write('Cast draft saves verified in POST, GET and scratch SQLite ' + (revision - source.revision) + '\n');
}

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ baseURL, viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  page.setDefaultTimeout(20_000);
  await page.route(baseURL + write, route => route.continue({ headers: { ...route.request().headers(), ...headers } }));
  const data = await getCast(page);
  const source = person(data, 'rivet');
  const king = person(data, 'king');
  const baseline = untouched();
  assert.equal(source.draft, null, 'Use a scratch copy without an existing Rivet draft');
  try {
    await page.goto(room, { waitUntil: 'domcontentloaded', timeout: 90_000 });
    await folds(page, data);
    await sheet(page, source);
    await workingCopy(page, source, king);
  } catch (reason) {
    const last = person(await getCast(page), 'rivet');
    if (last.draft) {
      const cleanup = await page.request.post(write, { headers,
        data: { game: 'gtai', id: last.id, revision: last.revision, draft: null } });
      assert.equal(cleanup.status(), 200, 'Could not restore the browser fixture');
    }
    throw reason;
  }
  const end = await getCast(page);
  const last = person(end, 'rivet');
  assert.deepEqual(person(end, 'king'), king);
  assert.deepEqual(last, { ...source, revision: last.revision });
  assert.equal(untouched(), baseline, 'Approval records or unrelated drafts changed');
  process.stdout.write('Unrelated drafts, look, art and voice approvals unchanged\n');
} finally {
  await browser.close();
  db.close();
}
