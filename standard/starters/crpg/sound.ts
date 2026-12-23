import { SECOND_TOLL, type Cue } from './adventure.ts'

/** Short synthesised cues. No audio files or network requests. */
export class Sound {
  private ctx?: AudioContext
  private output?: GainNode
  muted = false

  unlock() {
    if (this.muted || !window.AudioContext) return
    if (!this.ctx) {
      try {
        this.ctx = new AudioContext()
        this.output = this.ctx.createGain()
        this.output.connect(this.ctx.destination)
      } catch {
        this.muted = true
        return
      }
    }
    this.resume()
  }

  toggle() {
    // Let notes decay silently while muted. Suspending here would replay an
    // unfinished bell or hit the next time the player switches sound on.
    this.muted = !this.muted
    if (!this.muted) this.unlock()
    if (this.output && this.ctx) this.output.gain.setTargetAtTime(this.muted ? 0 : 1, this.ctx.currentTime, .009)
  }

  resume() {
    if (!this.ctx) return
    if (this.ctx.state === 'suspended') void this.ctx.resume().catch(() => {})
  }
  // A context that was only just woken still says suspended, so its state does not tell whether it will sound.
  pause() { void this.ctx?.suspend().catch(() => {}) }

  private tone(hz: number, length: number, volume: number, after = 0, to = hz, wave: OscillatorType = 'sine') {
    const ctx = this.ctx
    if (!ctx || !this.output || this.muted) return
    const osc = ctx.createOscillator(), gain = ctx.createGain()
    const time = ctx.currentTime + after
    osc.type = wave
    osc.frequency.setValueAtTime(hz, time)
    osc.frequency.exponentialRampToValueAtTime(to, time + length)
    gain.gain.setValueAtTime(.0001, time)
    gain.gain.exponentialRampToValueAtTime(volume, time + .009)
    gain.gain.exponentialRampToValueAtTime(.0001, time + length)
    osc.connect(gain).connect(this.output)
    osc.start(time)
    osc.stop(time + length + .01)
  }

  private bell(delay: number) {
    for (const [ratio, vol] of [[.5,.1],[1,.15],[1.2,.045],[1.5,.07],[2.001,.07],[2.51,.03],[3.3,.025],[4.1,.012]]) {
      this.tone(294 * ratio, 5 / Math.sqrt(ratio), vol, delay)
    }
  }

  cue(event: Cue, twice: boolean) {
    if (event.kind === 'page') this.tone(392, .115, .052, 0, 330, 'triangle')
    if (event.kind === 'reward' || event.kind === 'pass') {
      ;[523, 659, 784].forEach((f,i) => this.tone(f, .63, .055, i * .081))
    }
    if (event.kind === 'ring') {
      this.bell(0)
      if (twice) this.bell(SECOND_TOLL)
    }
    if (event.kind === 'combat') {
      if (event.move === 'swing') this.tone(109, .34, .058, 0, 216, 'triangle')
      else if (event.move === 'guard' || event.move === 'counter') {
        this.tone(1015, .47, .061)
        this.tone(1831, .3, .044)
      } else if (event.move === 'heal') this.tone(440, .5, .075, 0, 880)
      else if (event.move !== 'rest') {
        this.tone(175, .38, .185, 0, 45, 'triangle')
        this.tone(883, .21, .046, 0, 150, 'sawtooth')
      }
    }
    if (['start','lose','fall'].includes(event.kind)) this.tone(159, 1.4, .11, 0, 51, 'triangle')
  }
}
