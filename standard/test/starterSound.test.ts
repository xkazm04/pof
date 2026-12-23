/** The sound of the action starters around a pause: silent when paused or hidden, back when play resumes. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

const calls: string[] = [];
/** A sound context as a browser gives one: still `suspended` for a moment after it was made or resumed. */
class StartingContext {
  state = 'suspended';
  currentTime = 0;
  sampleRate = 8;
  destination = {};
  resume = async () => { calls.push('resume'); };
  suspend = async () => { calls.push('suspend'); };
  createGain = () => this.node();
  createOscillator = () => this.node();
  createBufferSource = () => this.node();
  createBiquadFilter = () => this.node();
  createPeriodicWave = () => ({});
  createBuffer = () => ({ getChannelData: () => new Float32Array(8) });
  private node(): Record<string, unknown> {
    const node: Record<string, unknown> = { gain: { value: 0 }, frequency: { value: 0 }, setPeriodicWave: () => undefined, start: () => undefined };
    node.connect = (next: unknown) => next;
    return node;
  }
}

beforeEach(() => {
  calls.length = 0;
  vi.stubGlobal('window', { AudioContext: StartingContext });
  vi.stubGlobal('AudioContext', StartingContext);
});
afterEach(() => vi.unstubAllGlobals());

it('racing falls silent when it is paused before its sound has started', async () => {
  const { Sound } = await import('../starters/racing/audio.ts');
  const sound = new Sound();
  sound.quiet();
  expect(calls).toEqual([]);
  sound.unlock();
  sound.quiet();
  expect(calls).toEqual(['resume', 'suspend']);
});

it('crpg falls silent when it is paused before its sound has started', async () => {
  const { Sound } = await import('../starters/crpg/sound.ts');
  const sound = new Sound();
  sound.unlock();
  sound.pause();
  expect(calls.at(-1)).toBe('suspend');
});

it('racing wakes its sound for every press that starts or resumes the race, and for no other', async () => {
  const { wakes } = await import('../starters/racing/audio.ts');
  expect(wakes('touch', 'pause', true)).toBe(true);
  expect(wakes('mouse', 'confirm', true)).toBe(true);
  expect(wakes('key', 'menuLeft', true)).toBe(true);
  expect(wakes('touch', 'menuLeft', false)).toBe(true);
  expect(wakes('touch', 'menuLeft', true)).toBe(false);
  expect(wakes('touch', 'menuUp', false)).toBe(false);
  expect(wakes('key', 'cancel', false)).toBe(false);
});
