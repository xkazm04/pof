import type { Cue } from './arena.ts'

// All cues are local synth voices. No music or audio files to load.
export class Sounds {
  private ctx?: AudioContext
  private bus?: GainNode
  private noise?: AudioBuffer
  private volume: number
  muted: boolean

  constructor(volume: number) {
    this.volume = volume
    this.muted = volume === 0
  }

  unlock() {
    if (!window.AudioContext) return
    if (!this.ctx) {
      const c = this.ctx = new AudioContext()
      this.bus = c.createGain()
      this.bus.gain.value = this.muted ? 0 : this.volume
      this.bus.connect(c.destination)
      this.noise = c.createBuffer(1, Math.ceil(c.sampleRate * .5), c.sampleRate)
      const wave = this.noise.getChannelData(0)
      for (let i = 0; i < wave.length; i++) wave[i] = Math.sin(i * 217.1 * (i + 33))
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume()
  }

  mute() {
    this.muted = !this.muted
    if (this.bus && this.ctx) this.bus.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, .01)
    if (!this.muted) this.play('heal')
  }

  pause(paused: boolean) {
    if (paused) void this.ctx?.suspend()
    else this.unlock()
  }

  private tone(hz: number, end: number, seconds: number, amp: number, type: OscillatorType | 'noise', delay = 0) {
    const c = this.ctx
    if (!c || !this.bus || this.muted) return
    const t = c.currentTime + delay
    const gain = c.createGain()
    gain.gain.setValueAtTime(0, t)
    gain.gain.linearRampToValueAtTime(amp, t + .004)
    gain.gain.exponentialRampToValueAtTime(.0001, t + seconds)
    gain.connect(this.bus)
    if (type === 'noise') {
      const src = c.createBufferSource()
      src.buffer = this.noise!
      const filter = c.createBiquadFilter()
      filter.frequency.setValueAtTime(hz, t)
      filter.frequency.exponentialRampToValueAtTime(end, t + seconds)
      src.connect(filter).connect(gain)
      src.start(t)
      src.stop(t + seconds)
    } else {
      const o = c.createOscillator()
      o.type = type
      o.frequency.setValueAtTime(hz, t)
      o.frequency.exponentialRampToValueAtTime(end, t + seconds)
      o.connect(gain)
      o.start(t)
      o.stop(t + seconds)
    }
  }

  play(cue: Cue) {
    if (!this.ctx || this.muted) return
    switch (cue) {
      case 'shoot':
        this.tone(650, 73, .08, .17, 'triangle')
        this.tone(5600, 170, .1, .14, 'noise')
        break
      case 'hit': this.tone(882, 407, .058, .07, 'sine'); break
      case 'slam': case 'burst':
        this.tone(160, 37, .25, .48, 'triangle')
        this.tone(5000, 230, .32, .35, 'noise')
        break
      case 'warn': this.tone(215, 579, .34, .15, 'sawtooth'); break
      case 'volley': this.tone(352, 103, .14, .21, 'square'); break
      case 'dash': this.tone(440, 4700, .28, .4, 'noise'); break
      case 'hurt':
        this.tone(229, 42, .37, .38, 'sawtooth')
        this.tone(5400, 110, .31, .45, 'noise')
        break
      case 'alarm': case 'break': case 'super':
        this.tone(3000, 260, .49, .6, 'noise')
        this.tone(179, 34, .58, .38, 'sawtooth')
        this.tone(193, 48, .55, .33, 'triangle', .12)
        break
      case 'reflect': this.tone(1598, 1186, .073, .06, 'sine'); break
      default: {
        const notes = {
          won: [392, 523, 659, 784, 1047, 784, 1047],
          lost: [392, 349, 294, 196],
          clear: [330, 392, 523, 659],
          upgrade: [523, 659, 784, 1047],
          heal: [988, 1319],
          parry: [1175, 1760],
          charge: [784, 1047, 1568]
        }[cue]
        notes.forEach((v, i) => this.tone(v, v, .45, .26, 'triangle', i * (cue === 'lost' ? .22 : .092)))
      }
    }
  }
}
