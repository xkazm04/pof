// Short local sound sketches (Web Audio, nothing is downloaded): the chime on each scene when sound is on, and
// the two castle-alarm samples of the sound scene. As in the prototype; sound starts off.

export class Sound {
  private audio: AudioContext | null = null;
  private enabled = false;
  private nodes: OscillatorNode[] = [];
  private timer: ReturnType<typeof setTimeout> | undefined;
  private playing: HTMLElement | null = null;
  /** Counts presses and stops: a sample whose audio came up after a later one does not start. */
  private turn = 0;

  get on(): boolean {
    return this.enabled;
  }

  private async context(): Promise<AudioContext | null> {
    try {
      if (!this.audio) this.audio = new AudioContext();
      await this.audio.resume();
      return this.audio;
    } catch {
      return null;
    }
  }

  /** Turns the chimes on or off; returns the new state, or null when the browser has no audio. */
  async toggle(): Promise<boolean | null> {
    const audio = await this.context();
    if (!audio) return null;
    this.enabled = !this.enabled;
    if (!this.enabled) this.stopSample();
    return this.enabled;
  }

  chime(i: number): void {
    const audio = this.audio;
    if (!this.enabled || !audio) return;
    const time = audio.currentTime;
    const sequence = [[196, 293.66, 392], [220, 329.63, 493.88], [261.63, 392, 523.25]][i % 3]!;
    sequence.forEach((hz, n) => {
      const osc = audio.createOscillator();
      const gain = audio.createGain();
      const start = time + n * 0.064;
      osc.type = n === 2 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(hz * 0.98, start);
      osc.frequency.exponentialRampToValueAtTime(hz, start + 0.045);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(0.053, start + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.76);
      osc.connect(gain);
      gain.connect(audio.destination);
      osc.start(start);
      osc.stop(start + 0.81);
    });
  }

  stopSample(): void {
    this.turn++;
    clearTimeout(this.timer);
    for (const node of this.nodes) {
      try {
        node.stop();
      } catch {
        // already stopped: nothing to do
      }
    }
    this.nodes = [];
    this.playing?.classList.remove('play');
    this.playing = null;
  }

  /** Auditions one alarm (bells or horn); a second press on the playing sample stops it. */
  async preview(button: HTMLElement): Promise<void> {
    const wasPlaying = button.classList.contains('play');
    this.stopSample();
    if (wasPlaying) return;
    const turn = this.turn;
    const audio = await this.context();
    if (!audio || turn !== this.turn) return;
    const bells = button.dataset.audio === 'bells';
    button.classList.add('play');
    this.playing = button;
    const start = audio.currentTime;
    const notes = bells ? [440, 659.25, 440] : [130.81, 164.81, 196];
    notes.forEach((base, i) => {
      const time = start + i * 0.38;
      (bells ? [1, 2.01, 2.72, 4.03] : [1, 2, 3]).forEach((ratio, k) => {
        const osc = audio.createOscillator();
        const gain = audio.createGain();
        osc.type = bells ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(base * ratio * (bells ? 1 : 0.91), time);
        osc.frequency.exponentialRampToValueAtTime(base * ratio, time + 0.08);
        gain.gain.setValueAtTime(0.0001, time);
        gain.gain.exponentialRampToValueAtTime(0.115 / (k + 1), time + (bells ? 0.012 : 0.12));
        gain.gain.exponentialRampToValueAtTime(0.0001, time + (bells ? 1.39 : 0.85));
        osc.connect(gain);
        gain.connect(audio.destination);
        osc.start(time);
        osc.stop(time + 1.5);
        this.nodes.push(osc);
      });
    });
    this.timer = setTimeout(() => this.stopSample(), 2080);
  }

  dispose(): void {
    this.stopSample();
    void this.audio?.close().catch(() => undefined);
    this.audio = null;
  }
}
