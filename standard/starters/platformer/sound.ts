import type { Signal } from './run.ts'

// Short synthesized notes. The scene and interface convey every cue on mute.
export class Sound {
  context?: AudioContext
  muted = false
  stopped = false
  step = 0

  unlock = () => {
    if (this.stopped || this.muted || !window.AudioContext) return
    this.context ??= new AudioContext()
    if (this.context.state === 'suspended') void this.context.resume()
  }

  pause(paused: boolean) {
    this.stopped = paused
    if (paused || this.muted) void this.context?.suspend()
    else this.unlock()
  }

  private tone(hz: number, end: number, duration: number, volume: number, delay = 0, type: OscillatorType = 'sine') {
    const c = this.context
    if (!c || this.muted || this.stopped) return
    const t = c.currentTime + delay
    const source = c.createOscillator()
    const gain = c.createGain()
    source.type = type
    source.frequency.setValueAtTime(hz, t)
    source.frequency.exponentialRampToValueAtTime(end, t + duration)
    gain.gain.setValueAtTime(0.0001, t)
    gain.gain.exponentialRampToValueAtTime(volume, t + 0.01)
    gain.gain.exponentialRampToValueAtTime(0.0001, t + duration)
    source.connect(gain).connect(c.destination)
    source.start(t)
    source.stop(t + duration)
  }

  play: Signal = cue => {
    switch (cue) {
      case 'land': this.tone(140, 50, 0.1, 0.075, 0, 'triangle'); break
      case 'jump': this.tone(330, 670, 0.21, 0.055); break
      case 'dash': this.tone(780, 103, 0.24, 0.09, 0, 'triangle'); break
      case 'flame':
      case 'feather': {
        const note = [659, 784, 880, 988, 1175, 1318][this.step++ % 6]
        this.tone(note, note, 0.37, 0.056)
        this.tone(2.01 * note, note * 2, 0.19, 0.022)
        break
      }
      case 'hurt':
      case 'break': this.tone(244, 38, 0.36, 0.18, 0, 'triangle'); break
      case 'loss': [392, 330, 247].forEach((n, i) => this.tone(n, n * 0.94, 0.67, 0.08, i * 0.16)); break
      case 'warning': this.tone(494, 494, 0.12, 0.05); break
      default: {
        const notes = cue === 'win' ? [392, 494, 587, 784, 880, 1175, 1568] : [587, 880, 1175]
        notes.forEach((n, i) => this.tone(n, n, 0.76, 0.06, i * 0.115))
      }
    }
  }
}
