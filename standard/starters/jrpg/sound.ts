import type { Director, Signal } from './director.ts'

/** Short original Web Audio cues. Created synchronously on the first input gesture. */
export function createSound(g: Director) {
  let audio: AudioContext | undefined
  const voices = new Map<OscillatorNode, GainNode>()
  const spells = [[330,392,494,659], [587,740,880,1175], [392,494,587,784]]

  function unlock() {
    if (!window.AudioContext) return
    audio ??= new AudioContext()
    if (audio.state === 'suspended') void audio.resume()
  }

  function note(hz: number, seconds: number, delay = 0, volume = .075, type: OscillatorType = 'sine', target = hz) {
    if (!audio || !g.sound) return
    const time = audio.currentTime + delay
    const o = audio.createOscillator(), gain = audio.createGain()
    o.type = type
    o.frequency.setValueAtTime(hz, time)
    o.frequency.exponentialRampToValueAtTime(target, time + seconds)
    gain.gain.setValueAtTime(0, time)
    gain.gain.linearRampToValueAtTime(volume, time + .009)
    gain.gain.exponentialRampToValueAtTime(.0001, time + seconds)
    o.connect(gain).connect(audio.destination)
    voices.set(o, gain)
    o.onended = () => voices.delete(o)
    o.start(time)
    o.stop(time + seconds)
  }

  // Cancel delayed notes as well as voices already sounding.
  function silence() {
    if (!audio) return
    const now = audio.currentTime
    for (const [voice, gain] of voices) {
      gain.gain.cancelScheduledValues(now)
      gain.gain.setTargetAtTime(0, now, .004)
      voice.stop(now + .025)
    }
  }

  function chime(notes: number[], interval = .09) {
    notes.forEach((hz,i) => {
      note(hz,.63,i*interval,.083,'triangle')
      note(hz*2,.49,i*interval,.025)
    })
  }
  function play(kind: Signal) {
    if (kind === 'silence' || kind === 'replay') silence()
    if (!g.sound || kind === 'silence') return
    const move = g.clip?.move
    const actor = g.clip?.before.actor ?? 0
    if (kind === 'select') note(784,.09,0,.032,'sine',988)
    if (kind === 'refuse') note(164,.27,0,.062,'triangle',110)
    if (kind === 'replay') chime([392,523,659])
    if (kind === 'bonus') chime(g.clip?.grade === 'perfect' ? [784,988,1568] : [659,988], .035)
    if (kind === 'begin') {
      if (move === 'dragon' || move === 'eclipse') {
        note(102,1.35,0,.15,'triangle',41)
        note(63,1.1,0,.035,'sawtooth',30)
      } else if (move === 'special') chime(spells[actor],.135)
      else if (move === 'chorus') chime([392,494,587,784,988,1175,1568],.135)
      else if (move === 'attack' && actor === 1) note(1175,.31,0,.065,'sine',587)
      else if (move === 'attack' && actor === 2) note(494,.28,0,.075,'sine',740)
      else note(587,.14,0,.06,'sine',880)
    }
    if (kind === 'impact') {
      if (move === 'guard') chime([330,494],.025)
      else if (move === 'special' && g.clip?.before.actor === 2) chime([659,784,988,1319])
      else {
        const heavy = move !== 'attack'
        note(188,heavy ? .56 : .26,0,.22,'triangle',32)
        note(860,.14,0,.034,'sawtooth',89)
        if (heavy) note(90,.7,.04,.16,'sine',28)
        if (move === 'chorus') chime([523,659,784,1046],.042)
      }
    }
    if (kind === 'ending') chime(g.battle.result === 'victory' ? [392,523,659,784,1046,988,1046] : [392,330,294,220,165],.16)
  }
  return { unlock, play, suspend: () => { if (audio) void audio.suspend() } }
}
