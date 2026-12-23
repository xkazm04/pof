import { advanceStepper, createStepper, msToFrame } from '@pof-std/engine-core'
import { connectHost } from '@pof-std/engine-host'
import raw from './theme.json' with { type: 'json' }
import manifest from './game.poof.json' with { type: 'json' }
import { configure } from './battle.ts'
import { bests } from './best.ts'
import { prepareDyes } from './art.ts'
import { Director } from './director.ts'
import { controls } from './controls.ts'
import { createHUD, el } from './hud.ts'
import { makeStage } from './stage.ts'
import { createSound } from './sound.ts'

declare global {
  interface Window { __game: { ready: boolean, state: () => object } }
}

const g = new Director(configure(raw))
const host = connectHost(window.parent, { gameId: manifest.id, engineVersion: '0.1.0' })
const welcome = host.hello()
const best = bests(host, manifest, welcome)
let record = ''
window.__game = { ready: false, state: () => ({ ...g.snapshot(), best: best.of(g.rules.variant) }) }
await prepareDyes(g.rules.dyes)
const hud = createHUD(g, () => record)
const sound = createSound(g)
g.signal = kind => {
  if (kind === 'ending') {
    record = best.result(g.rules.variant, g.battle.result === 'victory' ? g.battle.round : 0, n => n + (n === 1 ? ' round' : ' rounds'), line => { record = line })
  }
  sound.play(kind)
}
const stage = await makeStage(g, el('#world') as HTMLCanvasElement, el('#effects') as HTMLCanvasElement)
void welcome.then(reply => {
  if (reply.ok) {
    if (reply.value.tier) stage.renderer.setTier(reply.value.tier)
    host.ready()
  }
})

let stepper = createStepper(), last = performance.now()
function frameOf(time: number) {
  return g.frame + Math.min(8, msToFrame(time - last + stepper.carryMs))
}
const input = controls(g,hud,frameOf,sound.unlock)
function resize() {
  const box = el('#game')
  const ratio = innerWidth/innerHeight
  const portrait = ratio < 1.16
  box.classList.toggle('portrait-mode',portrait)
  const w = portrait ? 720 : 1280
  const h = Math.round(portrait ? Math.min(1610, Math.max(w/ratio,910)) : Math.min(875, Math.max(w/ratio,605)))
  box.classList.toggle('compact',portrait && h < 1150)
  const scale = Math.min(innerWidth/w, innerHeight/h)
  box.style.cssText = `width:${w}px;height:${h}px;left:${(innerWidth-w*scale)/2}px;top:${(innerHeight-h*scale)/2}px;transform:scale(${scale});--tap:${44/scale}px`
  stage.resize()
  stage.draw()
  hud.update()
  hud.resize()
  input.measure(true)
}

function blur() {
  if (!g.paused && !g.ended) g.pause()
  sound.suspend()
  input.reset()
  last = performance.now()
}
window.addEventListener('blur', blur)
window.addEventListener('resize',resize)
document.addEventListener('visibilitychange', () => { if (document.hidden) blur() })
host.onLifecycle(event => { if (event === 'pause' || event === 'hidden') blur() })

function frame(now: number) {
  const advanced = advanceStepper(stepper, now - last)
  stepper = advanced.stepper
  last = now
  input.poll()
  for (let i=0;i<advanced.frames;i++) g.step()
  hud.update()
  input.measure()
  if (!g.paused && advanced.frames) stage.draw()
  requestAnimationFrame(frame)
}

resize()
el('#boot').hidden = true
// The sandbox may reserve focus for the host until the first click or Tab.
if (navigator.userActivation?.isActive || window.parent === window) el('#game').focus({ preventScroll: true })
window.__game.ready = true
last = performance.now()
requestAnimationFrame(frame)
