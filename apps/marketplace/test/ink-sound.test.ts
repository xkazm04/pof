// @vitest-environment jsdom
// The two castle alarms of the phone page's sound scene: one plays at a time, however quickly they are pressed.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Sound } from '@m/ink/runtime/sound';

const param = () => ({ setValueAtTime() {}, exponentialRampToValueAtTime() {} });
let started = 0;
class FakeAudio {
  currentTime = 0;
  destination = {};
  resume() { return Promise.resolve(); }
  close() { return Promise.resolve(); }
  createOscillator() { return { type: '', frequency: param(), connect() {}, start() { started++; }, stop() {} }; }
  createGain() { return { gain: param(), connect() {} }; }
}
const button = (audio: string) => { const b = document.createElement('button'); b.dataset.audio = audio; return b; };

beforeEach(() => { started = 0; vi.stubGlobal('AudioContext', FakeAudio); });

describe('the alarm samples', () => {
  it('pressing the second before the first has started plays only the second', async () => {
    const sound = new Sound(), bells = button('bells'), horn = button('horn');
    await Promise.all([sound.preview(bells), sound.preview(horn)]);
    expect([bells, horn].map((b) => b.classList.contains('play'))).toEqual([false, true]);
    expect(started).toBe(9); // three notes of the horn's three partials
    sound.stopSample();
    expect(horn.classList.contains('play')).toBe(false);
  });

  it('a sample still on its way when the scene leaves does not start', async () => {
    const sound = new Sound(), bells = button('bells');
    const pending = sound.preview(bells);
    sound.stopSample();
    await pending;
    expect(bells.classList.contains('play')).toBe(false);
    expect(started).toBe(0);
  });
});
