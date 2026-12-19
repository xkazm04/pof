import { tuning, type Cue } from './rules.ts'

// Short synthesized cues. All information is also visible with sound off.
export class Sound {
  enabled = tuning.sound
  ctx?: AudioContext
  master?: GainNode

  unlock() {
    if (!this.enabled || !window.AudioContext) return
    if (!this.ctx) {
      this.ctx = new AudioContext()
      this.master = this.ctx.createGain()
      this.master.gain.value = 0.24
      this.master.connect(this.ctx.destination)
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }

  toggle() {
    this.enabled = !this.enabled
    this.unlock()
    if (this.master) this.master.gain.value = this.enabled ? 0.24 : 0
    this.play('heal')
  }

  tone(start: number, end: number, length: number, level: number, shape: OscillatorType, delay = 0) {
    const ctx = this.ctx!
    const t = ctx.currentTime + delay
    const osc = ctx.createOscillator(), envelope = ctx.createGain()
    osc.type = shape
    osc.frequency.setValueAtTime(start, t)
    osc.frequency.exponentialRampToValueAtTime(end, t + length)
    envelope.gain.setValueAtTime(0, t)
    envelope.gain.linearRampToValueAtTime(level, t + 0.007)
    envelope.gain.exponentialRampToValueAtTime(0.0001, t + length)
    osc.connect(envelope).connect(this.master!)
    osc.start(t)
    osc.stop(t + length)
  }

  play(cue: Cue) {
    if (!this.ctx || !this.enabled) return
    switch (cue) {
      case 'fire': this.tone(620, 280, 0.105, 0.14, 'sine'); break
      case 'strike': this.tone(260, 74, 0.13, 0.39, 'triangle'); break
      case 'critical':
      case 'fall':
        this.tone(180, 39, 0.23, 0.59, 'triangle')
        this.tone(792, 1460, 0.16, 0.14, 'sine')
        break
      case 'dash': this.tone(145, 930, 0.19, 0.25, 'triangle'); break
      case 'volley': this.tone(356, 138, 0.27, 0.23, 'triangle'); break
      case 'ouch':
        this.tone(210, 41, 0.34, 0.47, 'sawtooth')
        this.tone(140, 44, 0.43, 0.8, 'sine')
        break
      case 'impact': this.tone(125, 45, 0.19, 0.51, 'sine'); break
      case 'guard':
      case 'rage':
        this.tone(111, 53, 1.5, 0.7, 'triangle')
        this.tone(222, 90, 1.7, 0.39, 'sine')
        break
      case 'reflect':
      case 'block':
      case 'frost':
      case 'heal':
        this.tone(880, 880, 0.38, 0.28, 'sine')
        this.tone(1320, 1320, 0.51, 0.21, 'sine', 0.06)
        break
      case 'clear':
      case 'choose':
      case 'win':
      case 'loss': {
        const notes = cue === 'loss' ? [392, 330, 293, 196] : cue === 'clear' ? [523, 784, 880] :
          cue === 'choose' ? [658, 988, 1319] : [392, 523, 587, 784, 880, 1047, 1568]
        notes.forEach((f, i) => this.tone(f, f, 0.67, 0.38, 'sine', i * (cue === 'choose' ? 0.045 : 0.135)))
      }
    }
  }
}
