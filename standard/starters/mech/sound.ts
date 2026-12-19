import type { Cue } from './duel.ts'

// Short synthesized sounds, unlocked by the first real press. No external files.
export class Radio {
  private context?: AudioContext
  private master?: GainNode
  private static?: AudioBuffer
  enabled = true

  unlock() {
    if (!this.enabled || typeof AudioContext === 'undefined') return
    if (!this.context) {
      const c = this.context = new AudioContext()
      this.master = c.createGain()
      this.master.gain.value = 0.3
      this.master.connect(c.destination)
      this.static = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
      const pcm = this.static.getChannelData(0)
      let seed = 164
      for (let i = 0; i < pcm.length; i++) {
        seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
        pcm[i] = seed / 2147483648 - 1
      }
    }
    if (this.context.state === 'suspended') void this.context.resume()
  }

  pause() { void this.context?.suspend() }
  play(cue: Cue) {
    const c = this.context, bus = this.master
    if (!this.enabled || !c || !bus || !this.static) return
    const noise = this.static
    const tone = (from: number, to: number, length: number, volume: number, type: OscillatorType | 'noise' = 'triangle', delay = 0) => {
      const at = c.currentTime + delay
      const gain = c.createGain()
      gain.connect(bus)
      gain.gain.setValueAtTime(0, at)
      gain.gain.linearRampToValueAtTime(volume, at + 0.006)
      gain.gain.exponentialRampToValueAtTime(0.0001, at + length)
      let source: AudioScheduledSourceNode, hz: AudioParam
      if (type === 'noise') {
        const sample = c.createBufferSource()
        source = sample
        sample.buffer = noise
        const filter = c.createBiquadFilter()
        filter.type = 'lowpass'
        sample.connect(filter).connect(gain)
        hz = filter.frequency
      } else {
        const wave = c.createOscillator()
        source = wave
        wave.type = type
        wave.connect(gain)
        hz = wave.frequency
      }
      hz.setValueAtTime(from, at)
      hz.exponentialRampToValueAtTime(to, at + length)
      source.start(at)
      source.stop(at + length + 0.01)
    }
    switch (cue) {
      case 'shot':
        tone(148, 32, 0.31, 0.76)
        tone(2500, 100, 0.23, 0.63, 'noise')
        tone(1150, 318, 0.15, 0.09, 'sawtooth')
        break
      case 'burst':
        tone(218, 48, 0.23, 0.6)
        tone(1850, 220, 0.25, 0.52, 'noise')
        break
      case 'strike':
        tone(4200, 530, 0.18, 0.45, 'noise')
        tone(590, 134, 0.16, 0.18, 'square')
        break
      case 'jump': case 'launch':
        tone(120, 330, 0.44, 0.34)
        tone(3200, 640, 0.68, 0.7, 'noise')
        break
      case 'land': case 'step':
        tone(115, 32, 0.38, cue === 'land' ? 0.8 : 0.27)
        tone(1200, 90, 0.29, 0.34, 'noise')
        break
      case 'warn':
        tone(784, 784, 0.22, 0.18, 'square')
        tone(988, 988, 0.22, 0.16, 'square', 0.14)
        break
      case 'dodge':
        tone(395, 792, 0.21, 0.15)
        tone(790, 1185, 0.23, 0.15, 'triangle', 0.065)
        break
      case 'hot': case 'repair': case 'loaded':
        tone(622, 622, 0.18, 0.24)
        tone(932, 932, 0.27, 0.24, 'triangle', 0.075)
        if (cue !== 'loaded') tone(1245, 1245, 0.32, 0.26, 'triangle', 0.15)
        break
      case 'reload': case 'overheat':
        tone(3750, 800, 0.94, 0.31, 'noise')
        if (cue === 'overheat') tone(319, 88, 0.91, 0.25, 'sawtooth')
        break
      case 'lance': case 'beam':
        tone(1250, 52, 0.79, 0.37, 'sawtooth')
        tone(152, 34, 0.84, 0.92)
        tone(4700, 132, 0.93, 0.72, 'noise')
        break
      case 'hurt': case 'phase': case 'blast': case 'crash':
        tone(158, 36, 0.82, 0.97)
        tone(3800, 64, 0.95, 1.15, 'noise')
        tone(1600, 95, 0.7, 0.85, 'noise', 0.09)
        break
      case 'win': case 'loss': {
        const notes = cue === 'win' ? [293, 440, 587, 740, 880] : [330, 294, 246, 165, 82]
        notes.forEach((f, i) => tone(f, f, 1.1, 0.33, 'triangle', 0.52 + i * 0.134))
      }
    }
  }
}
