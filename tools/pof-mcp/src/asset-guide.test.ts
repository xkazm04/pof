import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { ASSET_DOC, POOF_ROOT, assetGuide } from './tools/assetGuide.js';
import { STATUS_GUIDE, STATUS_TOOLS } from './tools/status.js';

const doc = fs.readFileSync(path.join(POOF_ROOT, ASSET_DOC), 'utf8').split('\r\n').join('\n');
const guideTool = STATUS_TOOLS.find((t) => t.name === 'poof_status_guide')!;
/** The table rows of the document that name a script. */
const rows = doc.split('\n').filter((line) => /^\| `(scripts|shots|tools)\//.test(line));
const named = (row: string) => [...row.split('|')[1]!.matchAll(/`([^`]+)`/g)].map((m) => m[1]!);

test('the assets topic is the document itself, under the folder this server runs from', async () => {
  const text = String(await guideTool.handler({ topic: 'assets' }, {} as never));
  assert.ok(text.includes(doc), 'the guide is not the document');
  assert.ok(text.includes(`\`${POOF_ROOT}\``), 'the guide never says where Poof is');
  assert.match(STATUS_GUIDE, /guide topic `assets`/);
});

test('every script the document lists is there', () => {
  assert.ok(rows.length > 15, `${rows.length} rows found`);
  for (const row of rows) {
    let folder = '';
    for (const name of named(row)) {
      const file = name.includes('/') ? name : `${folder}${name}`;
      folder = file.slice(0, file.lastIndexOf('/') + 1);
      assert.ok(fs.existsSync(path.join(POOF_ROOT, file)), `${ASSET_DOC} names ${file}, which is not there`);
    }
  }
});

test('a script the document marks as costing something does nothing without --yes', () => {
  const costly = rows.filter((row) => /\| (paid|starts agents)\b/.test(row)).flatMap(named);
  assert.ok(costly.length >= 2, 'the paid scripts are not marked');
  for (const file of costly) assert.match(fs.readFileSync(path.join(POOF_ROOT, file), 'utf8'), /needYes\(/, file);
});

test('a server without the document says so and names no script', () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'pof-test-assets-'));
  try {
    const text = assetGuide(empty);
    assert.ok(text.includes(ASSET_DOC) && text.includes('ask the owner'));
    assert.doesNotMatch(text, /scripts\//);
  } finally {
    fs.rmdirSync(empty);
  }
});
