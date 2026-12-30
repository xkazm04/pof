/** Why a decision was drafted or chosen is shown only beside the words it was given for, whichever door changed them. */
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { buildSnapshot } from '@/lib/game-status/snapshot';
import { ensureStatusTables } from '@/lib/game-status/statusDb';
import { recordOwnerAction, writeDecision, type DecisionWrite, type OwnerAction } from '@/lib/game-status/writes';

const G = 'gtai';
const DIM = 'play.session';
const DRAFT = 'A run lasts 45 minutes', WHY = 'Dead Cells and Hades both settle near 45 minutes';
const NOW = new Date('2026-12-28T12:00:00.000Z');
let db: Database.Database;
const opts = () => ({ db, now: NOW });

const agent = (w: Omit<DecisionWrite, 'dimension'>) => expect(writeDecision(G, { dimension: DIM, ...w }, opts())).toMatchObject({ ok: true });
const owner = (a: OwnerAction) => expect(recordOwnerAction(G, { dimension: DIM, ...a }, opts())).toMatchObject({ ok: true });
/** The words the page shows (a draft before the answer) and the reason beside them. */
const shown = () => {
  const d = buildSnapshot(G, NOW, { db })!.dimensions[DIM];
  return [d.state, d.proposal ?? d.answer, d.reason];
};

beforeEach(() => { db = new Database(':memory:'); ensureStatusTables(db); });
afterEach(() => { db.close(); });

describe('other words end the reason', () => {
  beforeEach(() => agent({ action: 'propose', proposal: DRAFT, reason: WHY }));
  it.each<[string, () => void, string, string]>([
    ['the owner answers something else', () => owner({ kind: 'answer', value: 'Two hours' }), 'confirmed', 'Two hours'],
    ['the agent confirms another answer', () => agent({ action: 'confirm', value: 'Two hours' }), 'confirmed', 'Two hours'],
    ['the agent changes it', () => agent({ action: 'change', value: 'Two hours' }), 'confirmed', 'Two hours'],
    ['the agent locks another answer', () => agent({ action: 'lock', value: 'Two hours' }), 'locked', 'Two hours'],
    ['a new draft', () => agent({ action: 'propose', proposal: 'Two hours' }), 'proposed', 'Two hours'],
    ['asked with a new draft', () => agent({ action: 'ask', proposal: 'Two hours' }), 'asked', 'Two hours'],
  ])('%s', (_name, act, state, words) => {
    act();
    expect(shown()).toEqual([state, words, undefined]);
  });

  it('a locked answer the owner words anew', () => {
    owner({ kind: 'move', value: 'locked' });
    owner({ kind: 'answer', value: 'Two hours' });
    expect(shown()).toEqual(['locked', 'Two hours', undefined]);
  });

  it('the owner opens it again', () => {
    owner({ kind: 'move', value: 'open' });
    expect(shown()).toEqual(['open', undefined, undefined]);
  });
});

describe('the same words keep it', () => {
  beforeEach(() => agent({ action: 'propose', proposal: DRAFT, reason: WHY }));
  it.each<[string, () => void, string]>([
    ['the owner confirms the draft', () => owner({ kind: 'move', value: 'confirmed', draft: DRAFT }), 'confirmed'],
    ['the owner locks it', () => owner({ kind: 'move', value: 'locked' }), 'locked'],
    ['the owner types the draft as it is', () => owner({ kind: 'answer', value: DRAFT }), 'confirmed'],
    ['the owner lets the agent decide', () => owner({ kind: 'decide-for-me' }), 'confirmed'],
    ['the agent confirms the draft', () => agent({ action: 'confirm' }), 'confirmed'],
    ['asked again', () => agent({ action: 'ask' }), 'asked'],
    ['drafted again without saying why', () => agent({ action: 'propose', proposal: DRAFT }), 'proposed'],
  ])('%s', (_name, act, state) => {
    act();
    expect(shown()).toEqual([state, DRAFT, WHY]);
  });

  it('a reason given with the new words replaces it, also on a lock', () => {
    agent({ action: 'lock', value: 'Two hours', reason: 'You said so in chat' });
    expect(shown()).toEqual(['locked', 'Two hours', 'You said so in chat']);
  });
});

it.each<[string, Omit<DecisionWrite, 'dimension'>]>([
  ['not needed', { action: 'na', reason: 'Offline game' }],
  ['blocked', { action: 'block', reason: 'Waits for the server contract' }],
])('why it was %s ends when it is answered', (_name, before) => {
  agent({ action: 'confirm', value: DRAFT });
  agent(before);
  owner({ kind: 'answer', value: DRAFT });
  expect(shown()).toEqual(['confirmed', DRAFT, undefined]);
});
