import { signals, type Theme } from './story.ts'

// Nothing starts until the player turns sound on. A scene has its own gain
// node, so changing rooms silences any knocks that have yet to sound.
let context: AudioContext | undefined
let room: GainNode | undefined
let chime: number | undefined
let playing = false

/** The knocks use the same timeline on the page and in the speakers. */
export function knocksFor(twist: Theme['twist']) {
  return ['left', 'right'].flatMap((side, index) => {
    const n = signals(twist).count(side)
    const start = index ? 900 + (twist.knocks + 1) * 400 : 450
    return Array.from({ length: n }, (_, beat) => ({ side, beat, count: n, delay: start + 400 * beat }))
  })
}

function hush() {
  clearInterval(chime)
  if (room) {
    const old = room
    old.gain.setTargetAtTime(0, old.context.currentTime, .02)
    setTimeout(() => old.disconnect(), 160)
    room = undefined
  }
}

export function enableSound(on: boolean) {
  if (!on) {
    playing = false
    hush()
    return false
  }
  if (!window.AudioContext) return false
  context ??= new AudioContext()
  void context.resume()
  playing = true
  return true
}

export function pauseSound(paused: boolean) {
  if (paused) void context?.suspend()
  else if (playing) void context?.resume()
}

// All cues are made of short, softly gated partials.
function tone(hz: number, gain: number, length: number, delay = 0, end = hz, pan = 0, attack = .006) {
  if (!context || !room) return
  const t = context.currentTime + delay
  const pitch = context.createOscillator()
  const envelope = context.createGain()
  const position = context.createStereoPanner()
  position.pan.value = pan
  pitch.frequency.setValueAtTime(hz, t)
  pitch.frequency.exponentialRampToValueAtTime(end, t + length)
  envelope.gain.setValueAtTime(0, t)
  envelope.gain.linearRampToValueAtTime(gain, t + attack)
  envelope.gain.exponentialRampToValueAtTime(.0001, t + length)
  pitch.connect(envelope).connect(position).connect(room)
  pitch.start(t)
  pitch.stop(t + length + .01)
}

function bell() {
  for (let i = 0; i < 10; i++) {
    const delay = i * .086 + (i >= 5 ? .3 : 0)
    const hz = i % 2 ? 776 : 635
    tone(hz, .083, .34, delay)
    tone(hz * 1.615, .029, .21, delay)
    tone(hz * 2.71, .02, .15, delay)
  }
}

function knock(side: string, time: number) {
  const x = side === 'left' ? -.74 : .74
  tone(146, .41, .32, time, 82, x, .002)
  tone(315, .12, .17, time, 199, x)
  tone(749, .076, .071, time, 520, x)
  tone(106, .09, .43, time + .063, 105, -x * .25)
}

export function soundScene(key: string, twist: Theme['twist']) {
  if (!playing || !context) return
  hush()
  room = context.createGain()
  room.gain.value = .27
  room.connect(context.destination)

  if (key !== 'dawn' && key !== 'blackout') {
    // The two close tones beat against each other, then fade into silence.
    tone(81.8, .13, 14, 0, 81.7, -.16, 1)
    tone(82.5, .11, 14, 0, 83, .16, 1.2)
  }
  switch (key) {
    case 'hall':
      bell()
      chime = window.setInterval(() => { if (context?.state === 'running') bell() }, 5400)
      break
    case 'doors':
      for (const { side, delay } of knocksFor(twist)) knock(side, delay / 1000)
      break
    case 'caller':
      tone(405, .061, 1.7)
      tone(442, .064, 1.6)
      tone(198, .15, .12, .2, 68)
      break
    case 'echo':
      tone(97, .44, 2.2, 0, 32)
      for (const hz of [214, 218, 227, 233]) tone(hz, .084, 2.75, .02, hz / 2, 0, .08)
      break
    case 'blackout':
      tone(1290, .13, .12, 0, 170)
      tone(117, .44, .45, 0, 31)
      // One last ring, on the other end of the line.
      tone(635, .042, 2.5, 1.1)
      tone(776, .039, 2.5, 1.18)
      break
    case 'trade':
      knock('left', 0)
      for (let i = 0; i < twist.knocks; i++) knock('right', 1.8 + .4 * i)
      break
    case 'dawn':
      ;[196, 293.66, 369.99, 440, 587.33].forEach((hz, i) => tone(hz, .18, 5, i * .33, hz, 0, .22))
      break
    case 'key':
      tone(1320, .15, .65)
      tone(1987, .07, .85, .09)
      break
    case 'lock':
      knock('left', 0)
      tone(552, .08, .35, .095, 174)
      break
    case 'nell':
      tone(74, .44, .44, 0, 52)
      tone(71, .37, .42, .24, 49)
      break
    default:
      tone(146, .3, .46, 0, 68)
      tone(422, .084, .1, .06, 188)
  }
}
