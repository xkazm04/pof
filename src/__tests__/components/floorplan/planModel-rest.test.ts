/**
 * Floor Plan rooms at rest draw ONE block (`restBlockOf`: the most visual the agent wrote) and an opened room shows the
 * rest in the hall (`openBlocksOf`: the room blocks the hall does not already draw in a fuller form, then the hall's).
 */
import { describe, expect, it } from 'vitest';
import type { StatusView, ViewBlock } from '@pof-std/contracts';
import { openBlocksOf, restBlockOf } from '@/components/layout-lab/game/floorplan/planModel';

const fig: ViewBlock = { type: 'figure', value: '3/5', unit: 'ready' };
const text: ViewBlock = { type: 'text', text: 'A robot wakes up.' };
const facts: ViewBlock = { type: 'facts', rows: [{ label: 'Engine', value: 'Godot 4.7.2' }] };
const chips: ViewBlock = { type: 'chips', items: [{ label: 'Gamepad' }] };
const spine: ViewBlock = { type: 'steps', shape: 'spine', items: [{ label: 'Act 1', state: 'done' }] };
const cycle: ViewBlock = { type: 'steps', shape: 'cycle', items: [{ label: 'Rob' }, { label: 'Run' }] };
const check: ViewBlock = { type: 'checklist', items: [{ label: 'CI', state: 'failing' }] };
const imgs: ViewBlock = { type: 'images', items: [{ ref: { asset: 'a' } }] };
const plainCards: ViewBlock = { type: 'cards', items: [{ name: 'Image model' }] };
const portraitCards: ViewBlock = { type: 'cards', items: [{ name: 'Rivet', image: { asset: 'rivet' } }] };
const view = (room?: ViewBlock[], hall?: ViewBlock[]): StatusView => ({ room, hall, by: 'Claude Code', updatedAt: '2026-12-18T00:00:00.000Z' });

describe('restBlockOf', () => {
  it('picks figure, then steps, bars, swatches, images, checklist, portraits', () => {
    expect(restBlockOf([text, check, spine, fig])).toBe(fig);
    expect(restBlockOf([chips, check, spine])).toBe(spine);
    expect(restBlockOf([check, imgs])).toBe(imgs);
    expect(restBlockOf([facts, check])).toBe(check);
    expect(restBlockOf([portraitCards])).toBe(portraitCards);
  });

  it('never draws text, facts, chips or cards without a picture at rest', () => {
    expect(restBlockOf([text, facts, chips, plainCards])).toBeUndefined();
    expect(restBlockOf(undefined)).toBeUndefined();
  });
});

describe('openBlocksOf', () => {
  it('puts the room blocks the hall lacks first, then the hall; a same-kind hall block replaces the room one', () => {
    const fuller: ViewBlock = { ...spine, title: 'The story so far' };
    expect(openBlocksOf(view([fig, spine, chips], [fuller, facts]))).toEqual([fig, chips, fuller, facts]);
  });

  it('keeps a room loop when the hall draws a route (steps differ by shape)', () => {
    expect(openBlocksOf(view([cycle], [spine]))).toEqual([cycle, spine]);
  });

  it('shows the room blocks alone when there is no hall, and nothing without a view', () => {
    expect(openBlocksOf(view([fig, text]))).toEqual([fig, text]);
    expect(openBlocksOf(undefined)).toEqual([]);
  });
});
