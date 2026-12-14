import assert from 'node:assert/strict';
import { chromium, expect as playwrightExpect } from '@playwright/test';

const expect = playwrightExpect.configure({ timeout: 12_000 });
const baseURL = 'http://localhost:3417';
const start = '/layout?legacy=0&v=cockpit&g=pof&c=items';
const large = '/layout?legacy=0&v=cockpit&room=cast&g=gtai&c=quests';
const desktop = { width: 1440, height: 900 };
const browser = await chromium.launch();
const errors = [];
const log = (label, data) => process.stdout.write(label + ' ' + JSON.stringify(data) + '\n');

async function visit(url, intercept) {
  const page = await browser.newPage({ baseURL, viewport: desktop, reducedMotion: 'reduce' });
  page.setDefaultTimeout(13_000);
  page.on('pageerror', err => errors.push(err.message));
  if (intercept) await intercept(page);
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 90_000 });
  await page.addStyleTag({ content: 'nextjs-portal {display:none}' });
  await expect(page.locator('.bp')).toBeVisible();
  return page;
}

async function frame(page, name) {
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.querySelectorAll('.bp img')].map(img => img.decode()));
  });
  const result = await page.locator('.bp').evaluate(e => ({
    width: e.clientWidth, height: e.clientHeight, overflow: e.scrollWidth - e.clientWidth,
    children: [...e.querySelectorAll('.project,.operations,.fold,.stand,.sheet-reader')].map(n => [n.className, n.clientWidth]),
  }));
  log(name, result);
  await page.screenshot({ path: 'docs/port/games-overview/media/live-' + name + '.png' });
  assert.equal(result.overflow, 0);
}

async function repaint(page) {
  const color = () => page.locator('.bp').evaluate(el => getComputedStyle(el).backgroundColor);
  const light = await color();
  await page.getByLabel('Switch to Studio Dark theme').click();
  await expect(page.locator('[data-theme=studio] .bp')).toBeVisible();
  await expect.poll(color).not.toBe(light);
  const dark = await color();
  await page.getByLabel('Switch to Blueprint theme').click();
  await expect.poll(color).toBe(light);
  log('Repaint', { light, dark });
}

const dimensions = ['pipelines', 'steps', 'entities', 'gates', 'readiness', 'lifecycle', 'craft', 'judges', 'features'];
const inventory = (p, key) => p[key === 'readiness' ? 'steps' : key === 'lifecycle' ? 'entities' : key];
const escape = page => page.keyboard.press('Escape');
const count = async (reader, n) => expect(reader.locator('.listHead')).toHaveText(n + ' records');
async function evidence(page, p) {
  const reader = page.locator('dialog.evidence');
  const list = reader.locator('.e-list');
  const nav = reader.locator('.eNav');
  const lenses = p.id === 'unknown' ? ['gates', 'craft', 'judges'] : dimensions;
  await expect(nav).toHaveCount(lenses.length);
  let filters = 0;
  let records = 0;
  for (const [i, lens] of lenses.entries()) {
    await nav.nth(i).click();
    const rows = inventory(p, lens);
    await count(reader, rows.length);
    records += rows.length;
    const chips = reader.locator('.chips button');
    for (let j = 1; j < await chips.count(); j++) {
      const chip = chips.nth(j);
      const n = Number(await chip.locator('b').textContent());
      await chip.click();
      await count(reader, n);
      await expect(chip).toHaveAttribute('aria-pressed', 'true');
      filters++;
    }
    await chips.first().click();
    await count(reader, rows.length);
    if (!rows.length) {
      await expect(list).toContainText('Unmeasured');
      continue;
    }
    const detail = reader.locator('.e-top h2');
    await list.focus();
    for (const [key, index] of [['End', rows.length - 1], ['Home', 0], ['ArrowDown', Math.min(1, rows.length - 1)], ['ArrowUp', 0]]) {
      await page.keyboard.press(key);
      await expect(list).toHaveAttribute('aria-activedescendant', 'record-' + index);
      await expect(list.locator('[aria-selected=true]')).toBeInViewport();
      await expect(detail).toHaveText(rows[index].name);
    }
    if (lens === 'gates' && p.id === 'pof') {
      const scope = rows[0].catalog;
      await reader.getByLabel('Record group').selectOption(scope);
      await count(reader, rows.filter(r => r.catalog === scope).length);
      const input = reader.getByLabel('Filter records');
      await input.fill('no-such-blueprint-record');
      await count(reader, 0);
      await input.fill(rows[0].name);
      await expect(detail).toHaveText(rows[0].name);
      const related = reader.locator('.link-list button').first();
      await related.click();
      await expect(reader.locator('.dimension-title')).toHaveText('Seed entities');
      await expect(reader.locator('.e-controls .link')).toContainText(rows[0].entity);
      await escape(page);
      await expect(input).toHaveValue(rows[0].name);
      await expect(detail).toHaveText(rows[0].name);
      await reader.locator('summary').click();
      await expect(reader.locator('details[open] dt')).toHaveCount(6);
    }
  }
  await escape(page);
  await expect(reader).toHaveCount(0);
  log(p.id, { dimensions: lenses.length, filters, records });
}

async function overview(page) {
  const response = await page.request.get('/api/games/blueprint');
  assert.equal(response.status(), 200);
  const { data } = await response.json();
  const app = page.locator('.bp');
  const selector = page.locator('[data-testid=game-selector] select');
  const reader = app.locator('dialog.evidence');
  const link = app.locator('[data-role=cast-link]');
  await expect(link).toBeVisible();
  await frame(page, 'overview');
  await repaint(page);
  for (const id of ['pof', 'gtai']) {
    await selector.selectOption(id);
    const p = data[id];
    await expect(app).toHaveAttribute('data-game', id);
    for (const [i, lens] of dimensions.slice(0, 3).entries()) {
      const items = p[lens].filter(row => lens !== 'pipelines' || !['planned', 'unregistered'].includes(row.state));
      const n = items.filter(row => Number(row.facts.Checks) > 0).length;
      const metric = app.locator('.metric').nth(i);
      await expect(metric.locator('.big')).toHaveText(n + ' / ' + items.length);
      await metric.click();
      await count(reader, p[lens].length);
      await escape(page);
    }
    for (const [section, rows] of [['acceptance', p.gates], ['readyline', p.steps]]) {
      const buttons = app.locator('.' + section + ' .readings button');
      for (let i = 0; i < 4; i++) {
        const button = buttons.nth(i);
        const state = await button.getAttribute('class');
        const n = rows.filter(r => r.state === state).length;
        await expect(button.locator('b')).toHaveText(String(n));
        if (!n) { await expect(button).toBeDisabled(); continue; }
        await button.click();
        await count(reader, n);
        await escape(page);
      }
    }
    await app.locator('.herolink').click();
    await evidence(page, p);
    await app.locator('button.manifest-row').nth(1).click();
    await expect(reader.locator('.e-top h2')).toHaveText(p.pipelines[1].name);
    await escape(page);
  }
  await app.locator('.bottom-note button').click();
  await evidence(page, data.unknown);
  await app.getByLabel('Compare projects').click();
  const comparison = app.locator('dialog.compareSheet');
  await expect(comparison.locator('thead')).toContainText('GTAI');
  await comparison.locator('tbody tr').filter({ hasText: 'L2' }).first().locator('button').first().click();
  await count(reader, data.pof.gates.filter(row => row.level === 'L2').length);
  await escape(page);
  await expect(comparison).toBeVisible();
  await escape(page);
  await app.getByLabel('Studio guide').click();
  await expect(app.locator('dialog.guide')).toContainText('Keyboard');
  await escape(page);
  await page.keyboard.press('?');
  await expect(app.locator('dialog.guide')).toBeVisible();
  await escape(page);
  await link.click();
  await expect(app.locator('.fold')).toBeVisible();
  await frame(page, 'cast');
  await expect(app.locator('.stamp').last()).toBeInViewport({ ratio: 1 });
  await expect(app.locator('.fold-foot')).toBeInViewport({ ratio: 1 });
  await repaint(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await frame(page, 'cast-narrow');
  await page.setViewportSize(desktop);
  await selector.selectOption('pof');
  await expect(app).toHaveAttribute('data-game', 'pof');
  await page.getByRole('tab', { name: 'Cast', exact: true }).click();
  await expect(app.locator('[data-role=cast-title] b')).toHaveText('3');
  await app.locator('.seed-pages .cast-card').first().click();
  await app.getByRole('button', { name: 'Full record' }).click();
  await expect(app.locator('dialog.document')).toContainText('Character seed');
  await escape(page);
  await escape(page);
  await expect(app.locator('.seed-pages')).toBeVisible();
  await app.getByRole('button', { name: 'Character pipeline' }).click();
  await expect(reader.getByLabel('Record group')).toHaveValue('characters');
  await escape(page);
  await page.keyboard.press('Escape');
  await expect(link).toBeVisible();
  await page.setViewportSize({ width: 390, height: 844 });
  await frame(page, 'overview-narrow');
  await page.setViewportSize(desktop);
  for (const chord of ['Control+k', 'Meta+k', '/']) {
    await page.keyboard.press(chord);
    const search = page.locator('dialog.jump input');
    await expect(search).toBeFocused();
    await search.press('ArrowDown');
    await expect(search).toHaveAttribute('aria-activedescendant', 'jump-1');
    await search.press('ArrowUp');
    await expect(search).toHaveAttribute('aria-activedescendant', 'jump-0');
    if (chord !== '/') await escape(page);
    else {
      await search.fill('Juno Stitch');
      await search.press('Enter');
      await expect(page).toHaveURL(url => ['gtai', 'cast', 'nurse', 'lore'].every((value, i) =>
        url.searchParams.get(['g', 'room', 'character', 'sheet'][i]) === value));
      await expect(app.locator('[data-tab=lore]')).toHaveAttribute('aria-current', 'page');
    }
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await frame(page, 'sheet-narrow');
  await page.setViewportSize(desktop);
  await page.goto(large + '&character=rivet&sheet=visual', { waitUntil: 'domcontentloaded' });
  await page.addStyleTag({ content: 'nextjs-portal {display:none}' });
  await expect(app.locator('[data-tab=visual]')).toHaveAttribute('aria-current', 'page');
  await frame(page, 'visual');
}

async function scale() {
  let ids = [];
  const page = await visit(large, p => p.route('**/api/games/blueprint/cast', async route => {
    const response = await route.fetch();
    const json = await response.json();
    const data = json.data;
    const repeat = (items, clone) => Array.from({ length: 10 }, (_, n) =>
      items.map(item => clone(item, '-replica-' + n))).flat();
    data.people = repeat(data.people.filter(person => person.game === 'gtai'),
      (person, suffix) => ({ ...person, id: person.id + suffix }));
    ids = data.people.map(person => person.id);
    for (const group of [...data.groups, ...data.acts]) {
      group.ids = repeat(group.ids, (id, suffix) => id + suffix);
    }
    await route.fulfill({ response, json });
  }));
  const root = page.locator('.cast-surface');
  await expect(root.locator('[data-role=cast-title] b')).toHaveText('460');
  assert.equal(ids.length, 460);
  const stamps = await root.locator('.stamp').count();
  assert.ok(stamps && stamps < ids.length);
  const input = root.getByPlaceholder('Find a character');
  await input.fill('replica');
  const cards = root.locator('[data-role=card]');
  await expect(root.locator('.filter-info b')).toHaveText('460 matches');
  await cards.first().focus();
  for (const [key, id] of [['End', ids.at(-1)], ['Home', ids[0]]]) {
    await page.keyboard.press(key);
    const selected = root.locator('[data-person]:focus');
    await expect(selected).toHaveAttribute('data-person', id);
    await expect(selected).toBeInViewport();
  }
  const metrics = await input.evaluate(async field => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    const app = document.querySelector('.bp');
    const next = () => new Promise(resolve => requestAnimationFrame(resolve));
    const times = [];
    let maxCards = 0;
    let maxNodes = 0;
    for (let i = 0; i < 30; i++) {
      const index = i % 3;
      const query = ['replica-3', 'rivet-replica-3', 'replica'][index];
      const start = performance.now();
      set.call(field, query);
      field.dispatchEvent(new Event('input', { bubbles: true }));
      await next();
      await next();
      times.push(performance.now() - start);
      if (app.querySelector('.filter-info b').textContent !== ['46 matches', '1 match', '460 matches'][index]) {
        throw new Error('Wrong result count for ' + query);
      }
      maxCards = Math.max(maxCards, app.querySelectorAll('[data-role=card]').length);
      maxNodes = Math.max(maxNodes, app.querySelectorAll('*').length);
    }
    times.sort((a, b) => a - b);
    let mutations = 0;
    const observer = new MutationObserver(list => { mutations += list.length; });
    observer.observe(app, { childList: true, subtree: true, attributes: true, characterData: true });
    await new Promise(resolve => setTimeout(resolve, 1250));
    observer.disconnect();
    return { maxNodes, maxCards, mutations, samples: times.length, p95ms: times[Math.ceil(times.length * .95) - 1] };
  });
  log('10x', { rows: ids.length, stamps, ...metrics });
  assert.ok(metrics.maxCards > 0 && metrics.maxCards <= 40 && metrics.maxNodes <= 1200);
  assert.equal(metrics.mutations, 0);
  await page.close();
}

try {
  if (!process.argv.includes('--scale-only')) {
    const page = await visit(start);
    await overview(page);
    await page.close();
  }
  await scale();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
