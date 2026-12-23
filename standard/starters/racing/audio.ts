import type { Race, RaceEvent } from './race.ts'

// Whether a press wakes the sound: any press that starts or resumes the race. While paused, a finger on the
// screen that resumes nothing leaves it off.
export const wakes = (source: string, action: string, paused: boolean) =>
  action !== 'cancel' && (source === 'key' || action === 'confirm' || action === 'pause' || !paused && action !== 'menuUp')

// Small, locally synthesised cues. No audio files, network or audio clock
// in the simulation. The first gesture unlocks sound in the sandbox.
export class Sound {
  muted = false
  private context?: AudioContext
  private bus?: GainNode
  private motor?: OscillatorNode
  private rumble?: GainNode
  private hiss?: GainNode
  private noise?: AudioBuffer
  private nextHit = 0

  unlock() {
    if (this.muted || !window.AudioContext) return
    if (!this.context) {
      try {
        const c = this.context = new AudioContext()
        const bus = this.bus = c.createGain()
        bus.gain.value = .35
        bus.connect(c.destination)
        // One rich but quiet engine tone underneath the action cues.
        const osc = this.motor = c.createOscillator()
        osc.setPeriodicWave(c.createPeriodicWave(
          new Float32Array(9), new Float32Array([0,1,.6,.35,.2,.29,.12,.08,.04])
        ))
        const g = this.rumble = c.createGain()
        g.gain.value = 0
        osc.connect(g).connect(bus)
        osc.start()
        const audio = this.noise = c.createBuffer(1,c.sampleRate,c.sampleRate)
        const channel = audio.getChannelData(0)
        for (let i=0; i<channel.length; i++) channel[i] = Math.random()*2 - 1
        const src = c.createBufferSource()
        const wind = c.createBiquadFilter()
        wind.type = 'lowpass'
        wind.frequency.value = 1350
        src.buffer = audio
        src.loop = true
        const gain = this.hiss = c.createGain()
        gain.gain.value = 0
        src.connect(wind).connect(gain).connect(bus)
        src.start()
      } catch {
        this.muted = true
        return
      }
    }
    if (this.context.state==='suspended') void this.context.resume().catch(()=>{})
  }

  toggle(paused: boolean) {
    this.muted = !this.muted
    if (!this.muted && !paused) this.unlock()
    if (this.bus && this.context) {
      this.bus.gain.setTargetAtTime(this.muted ? 0 : .35, this.context.currentTime, .015)
    }
  }

  quiet() {
    // A context that was only just woken still says suspended, so its state does not tell whether it will sound.
    if (this.context) void this.context.suspend().catch(()=>{})
  }

  private tone(hz: number, to: number, length: number, delay=0, amplitude=.21) {
    const c = this.context!
    const at = c.currentTime + delay
    const osc = c.createOscillator(), gain = c.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(hz,at)
    osc.frequency.exponentialRampToValueAtTime(to,at+length)
    gain.gain.setValueAtTime(0,at)
    gain.gain.linearRampToValueAtTime(amplitude,at+.013)
    gain.gain.exponentialRampToValueAtTime(.0001,at+length)
    osc.connect(gain).connect(this.bus!)
    osc.start(at)
    osc.stop(at+length)
  }

  private rush(frequency: number, end: number, length: number, volume: number) {
    const c = this.context!
    const at = c.currentTime
    const src = c.createBufferSource(), gain = c.createGain()
    const filter = c.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.setValueAtTime(frequency,at)
    filter.frequency.exponentialRampToValueAtTime(end,at+length)
    gain.gain.setValueAtTime(0,at)
    gain.gain.linearRampToValueAtTime(volume,at+.021)
    gain.gain.exponentialRampToValueAtTime(.001,at+length)
    src.buffer = this.noise!
    src.connect(filter).connect(gain).connect(this.bus!)
    src.start(at)
    src.stop(at+length)
  }

  event(event: RaceEvent) {
    if (!this.context || this.muted) return
    const now = this.context.currentTime
    switch (event) {
      case 'launch':
        this.tone(470,940,.28)
        this.rush(1450,320,.47,.5)
        break
      case 'rail':
      case 'bump':
        if (now < this.nextHit) return
        this.nextHit = now + .18
        this.tone(95,29,.28,0,.66)
        this.rush(2800,160,.28,.85)
        break
      case 'boost':
        this.tone(75,530,.55,0,.35)
        this.rush(350,3800,.89,.84)
        break
      case 'charged':
        this.tone(880,880,.13)
        this.tone(1320,1320,.21,.08)
        break
      case 'pad':
        this.tone(440,880,.22)
        this.rush(660,2000,.36,.33)
        break
      case 'pass': this.rush(1300,400,.35,.38); break
      case 'final':
      case 'lap':
        for (const [i,n] of [587,740,880].entries()) this.tone(n,n,.3,i*.092)
        break
      case 'won':
        for (const [i,n] of [392,494,587,784,988,1175].entries()) this.tone(n,n,.68,i*.104,.35)
        break
      case 'lost':
        for (const [i,n] of [330,294,220].entries()) this.tone(n,n*.98,.54,i*.15)
        break
    }
  }

  drive(r: Race, top: number) {
    if (!this.context || this.muted || !this.rumble || !this.hiss) return
    const driving = r.stage==='racing' && !r.paused
    const t = this.context.currentTime
    const speed = r.hero.speed * 3.6 / top
    const rpm = 45 + speed*88 + (speed*3.9%1)*24 + Math.sin(t*21)*1.4
    this.motor!.frequency.setTargetAtTime(rpm,t,.075)
    this.rumble.gain.setTargetAtTime(driving ? .055+.033*speed : 0,t,.08)
    const wind = speed*.065 + (r.outside ? .21 : r.skidding ? .12 : 0)
    this.hiss.gain.setTargetAtTime(driving ? wind : 0,t,.08)
  }
}
