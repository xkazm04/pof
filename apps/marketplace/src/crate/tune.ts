/* One tune, two makers: the same eight bars, arranged twice and played by the browser. It only ever starts on a click.
   Lifted from the Crate prototype's tune.js (window.PoofTune), now one instance per page with a dispose(). */

const LEAD = [[0, 76], [1.5, 79], [2, 81], [3, 79], [4, 76], [5.5, 74], [6, 72], [7, 74], [8, 76], [9.5, 79], [10, 84], [11, 83], [12, 81], [13.5, 79], [14, 81]], BASS = [45, 45, 41, 41, 48, 48, 43, 43], CH = [[57, 60, 64], [53, 57, 60], [60, 64, 67], [55, 59, 62]];
const hz = (m: number) => 440 * Math.pow(2, (m - 69) / 12);

interface NoteOpts { slide?: number; cut?: number; a?: number }

export interface PoofTune {
  playing: boolean;
  onstop: (() => void) | null;
  play(k: number): void;
  stop(): void;
  /** Port addition: stop and close the audio context (page unmount). */
  dispose(): void;
}

export function createTune(): PoofTune {
  let ac: AudioContext | null = null, out: GainNode | null = null, timer: ReturnType<typeof setTimeout> | undefined;
  const T: PoofTune = { playing: false, onstop: null, play, stop, dispose };
  function note(type: OscillatorType, m: number, at: number, len: number, vol: number, o: NoteOpts = {}) {
    if (!ac || !out) return;
    const a = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter(); a.type = type; a.frequency.value = hz(m); if (o.slide) a.frequency.exponentialRampToValueAtTime(hz(o.slide), at + len * .5); f.type = 'lowpass'; f.frequency.setValueAtTime(o.cut || 3000, at); f.frequency.exponentialRampToValueAtTime((o.cut || 3000) * .3, at + len);
    g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(vol, at + (o.a || .01)); g.gain.exponentialRampToValueAtTime(.0008, at + len); a.connect(f).connect(g).connect(out); a.start(at); a.stop(at + len + .02);
  }
  function hit(at: number, len: number, vol: number, hp: number) { if (!ac || !out) return; const n = ac.createBufferSource(), b = ac.createBuffer(1, ac.sampleRate * len, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / d.length, 3); n.buffer = b; const f = ac.createBiquadFilter(), g = ac.createGain(); f.type = 'highpass'; f.frequency.value = hp; g.gain.value = vol; n.connect(f).connect(g).connect(out); n.start(at); }
  function stop() { if (out && ac) { const o = out; o.gain.setTargetAtTime(0, ac.currentTime, .04); setTimeout(() => o.disconnect(), 300); out = null; } clearTimeout(timer); if (T.playing) { T.playing = false; if (T.onstop) T.onstop(); } }
  function play(k: number) {
    ac = ac || new AudioContext(); void ac.resume(); if (out) out.disconnect(); clearTimeout(timer); out = ac.createGain(); out.gain.value = .5; out.connect(ac.destination); T.playing = true;
    const b = k ? .25 : .30, t = ac.currentTime + .06; /* 0: tape, soft and slow. 1: organ, bright and quick */
    LEAD.forEach(([at, m]) => { if (k) { note('square', m, t + at * b, .34, .10, { cut: 4200 }); note('square', m + 12, t + at * b + .03, .2, .035); } else { note('triangle', m, t + at * b, .9, .26, { a: .03 }); note('sine', m - 12, t + at * b, .9, .12, { a: .05 }); } });
    for (let i = 0; i < 8; i++) { note(k ? 'sawtooth' : 'sine', BASS[i], t + i * 2 * b, b * 1.8, k ? .14 : .34, { cut: 700 }); const c = CH[i >> 1]; if (k) for (let n = 0; n < 4; n++) note('square', c[n % 3] + 12, t + (i * 2 + n * .5) * b, .12, .045, { cut: 2600 }); else if (i % 2 === 0) c.forEach((m) => note('sawtooth', m, t + i * 2 * b, b * 3.8, .035, { a: .25, cut: 1100 })); }
    for (let i = 0; i < 16; i++) { if (i % 4 === 0) note('sine', 48, t + i * b, .22, .5, { slide: 24, cut: 900 }); if (i % 4 === 2) hit(t + i * b, .16, k ? .22 : .10, 1600); if (k) hit(t + (i + .5) * b, .05, .10, 7000); }
    timer = setTimeout(stop, 16 * b * 1000 + 700);
  }
  function dispose() { T.onstop = null; stop(); if (ac) { void ac.close(); ac = null; } }
  return T;
}
