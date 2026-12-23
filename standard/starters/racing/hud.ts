import type { Action, TouchRegion } from '@pof-std/engine-input'
import type { Settings } from './theme.ts'
import type { CameraInfo } from './world.ts'
import { doublePads, HZ, type Race, type RaceEvent } from './race.ts'
import { LENGTH, path, WRAP, clamp } from './track.ts'
import { sheet } from './art.ts'

const el = (id: string) => document.getElementById(id)!
const panel = el('hud')
const route = (el('route') as HTMLCanvasElement).getContext('2d')!
const dial = (el('tach') as HTMLCanvasElement).getContext('2d')!
const buttonList = Array.from(document.querySelectorAll<HTMLElement>('[data-action]'))
const tags = [el('rival1'),el('rival2')]
const set = (id: string, value: string) => {
  const node = el(id)
  if (node.textContent !== value) node.textContent = value
}
function formatTime(seconds: number) {
  const pad = (x: number) => String(x).padStart(2,'0')
  const cs = Math.round(seconds*100)
  return pad(Math.floor(cs/6000))+':'+pad(Math.floor(cs/100)%60)+'.'+pad(cs%100)
}

function mapPoint(m: number, mirror: number) {
  const p = path[Math.floor(WRAP(m))]
  return {x: 230 + (p.x-320)*.555*mirror, y: 135 + (p.y-188)*.544}
}

function mapBase(theme: Settings) {
  return sheet(460,270,g => {
    const sign = theme.twist.mirror ? -1 : 1
    g.beginPath()
    for (let i=0; i<LENGTH; i+=4) {
      const p = mapPoint(i,sign)
      g.lineTo(p.x,p.y)
    }
    g.closePath()
    g.fillStyle = '#09193b45'
    g.fill()
    g.strokeStyle = theme.palette.ink
    g.lineWidth = 26
    g.stroke()
    g.strokeStyle = '#fff'
    g.lineWidth = 12
    g.stroke()
    const {x,y} = mapPoint(0,sign)
    for (let i=0; i<4; i++) for (let j=0; j<5; j++) {
      g.fillStyle = (i+j)%2 ? '#fff' : theme.palette.ink
      g.fillRect(x-16+i*8,y-20+j*8,8,8)
    }
  })
}

function plot(r: Race, theme: Settings, base: HTMLCanvasElement) {
  route.clearRect(0,0,460,270)
  route.drawImage(base,0,0)
  const p = theme.palette
  const metres = [...r.rivals,r.hero].map(v=>v.finish ? 0 : WRAP(v.distance))
  const colours = [p.rival1,p.rival2,p.hero]
  for (let i=0; i<3; i++) {
    const m = metres[i]
    let {x,y} = mapPoint(m,r.mirror)
    // Close packs share a pixel on a small map. Separate their markers
    // across the track without moving them along it.
    if (i<2) {
      const gapTo = (at: number) => Math.min(Math.abs(m-at), LENGTH-Math.abs(m-at))
      const gap = Math.min(gapTo(metres[2]),gapTo(metres[1-i]))
      const side = i ? 1 : -1
      const angle = path[Math.floor(m)].angle
      const offset = side * 27 * clamp((75-gap)/33)
      x -= Math.sin(angle)*offset*r.mirror
      y += Math.cos(angle)*offset
    }
    route.beginPath()
    route.arc(x,y,i===2?13:10,0,Math.PI*2)
    route.strokeStyle = p.ink
    route.lineWidth = 12
    route.stroke()
    if (i===2) {
      route.strokeStyle = '#fff'
      route.lineWidth = 7
      route.stroke()
    }
    route.fillStyle = colours[i]
    route.fill()
  }
}

function speedometer(speed: number, theme: Settings) {
  const p = theme.palette
  const fraction = clamp(speed / (theme.tuning.topSpeed*theme.tuning.boostSpeed))
  dial.clearRect(0,0,388,306)
  dial.save()
  dial.translate(194,194)
  dial.beginPath()
  dial.arc(0,0,184,Math.PI*.79,Math.PI*2.21)
  dial.fillStyle = p.ink+'ee'
  dial.fill()
  dial.strokeStyle = '#fff'
  dial.lineWidth = 5
  dial.stroke()
  const ticks = 36
  for (let i=0; i<ticks; i++) {
    const angle = Math.PI*(.835+1.33*i/ticks)
    dial.beginPath()
    dial.arc(0,0,155,angle,angle+.086)
    dial.strokeStyle = i/ticks <= fraction ? (i>29?p.turbo:p.accent) : (i>29?'#ff5257':'#6d87a6')
    dial.lineWidth = 23
    dial.stroke()
  }
  dial.rotate(Math.PI*(.835+fraction*1.33))
  dial.beginPath()
  dial.moveTo(143,0)
  dial.lineTo(115,13)
  dial.lineTo(115,-13)
  dial.fillStyle = '#fff'
  dial.fill()
  dial.restore()
}

function row(title: string, value: string) {
  const line = document.createElement('div')
  const data = document.createElement('b')
  data.textContent = value
  line.append(title,data)
  el('splits').append(line)
}

export class Hud {
  theme: Settings
  regions: TouchRegion[] = []
  private base: HTMLCanvasElement
  private scene = ''
  private speed = -1
  private until = 0
  private prev = -1
  private priority = 0
  private hinted = false
  private goal: string
  private mobile = matchMedia('(pointer:coarse)').matches
  private reduced = matchMedia('(prefers-reduced-motion: reduce)').matches

  constructor(theme: Settings) {
    this.theme = theme
    this.base = mapBase(theme)
    const n = theme.names, t = theme.tuning
    for (const [k,v] of Object.entries(theme.palette)) panel.style.setProperty('--'+k,v)
    this.goal = (t.winPlace === 1 ? 'Finish first' : 'Finish top '+t.winPlace)+
      '  •  '+t.laps+(t.laps === 1 ? ' lap' : ' laps')
    set('track',n.track)
    set('rival1',n.rival1)
    set('rival2',n.rival2)
    set('laps',String(t.laps))
    set('goal', this.goal)
    el('view').setAttribute('aria-label',n.game+' at '+n.track+'. '+this.goal)
    document.querySelectorAll('.turbo').forEach(node => {node.textContent = n.turbo})
    panel.hidden = false
  }

  resize(w: number, h: number) {
    this.mobile = matchMedia('(pointer:coarse)').matches || w < 1050
    panel.style.width = w+'px'
    panel.style.height = h+'px'
    panel.style.transform = 'scale('+innerWidth/w+','+innerHeight/h+')'
    panel.style.setProperty('--tap',44*Math.max(w/innerWidth,h/innerHeight)+'px')
    panel.classList.toggle('mobile',this.mobile)
    panel.classList.toggle('narrow',w<980)
    panel.classList.toggle('portrait',h>1170)
    panel.classList.toggle('compact',h<=1400)
    el('start').style.bottom = h>875 ? Math.round(h*.62 - Math.min(742,w*.68+(h-840)*.4)*.45 - 106)+'px' : ''
    this.bind()
  }

  // Convert the measured button positions into engine-input touch regions.
  // The sides of the windscreen also work as oversized steering controls.
  private bind() {
    this.regions.length = 0
    for (const b of buttonList) {
      if (!el('modal').hidden && b.id!=='again') continue
      const box = b.getBoundingClientRect()
      if (!box.width || !box.height) continue
      this.regions.push({action: b.dataset.action as Action, x:(box.left-4)/innerWidth,
        y:(box.top-4)/innerHeight, w:(box.width+8)/innerWidth, h:(box.height+8)/innerHeight})
    }
    this.regions.push(
      {action:'menuLeft',x:0,y:0,w:.34,h:1},
      {action:'menuRight',x:.66,y:0,w:.34,h:1})
  }

  buttons(steer:number, brake:boolean, turbo:boolean, muted:boolean) {
    el('sound').classList.toggle('muted',muted)
    for (const b of buttonList) {
      const a = b.dataset.action
      b.classList.toggle('pressed',a==='menuLeft' && steer<0 || a==='menuRight' && steer>0 ||
        a==='menuDown' && brake || a==='press' && turbo)
    }
  }

  private show(r: Race, best: number, improved: boolean) {
    const mode = r.paused ? 'paused' : r.stage
    if (mode === this.scene) return
    this.scene = mode
    if (mode !== 'racing') this.until = 0
    panel.classList.toggle('grid',mode === 'grid')
    panel.classList.toggle('won',mode === 'won')
    const modal = el('modal')
    modal.hidden = mode === 'grid' || mode === 'racing'
    if (!modal.hidden) {
      const n = this.theme.names
      const why = el('reason'), title = modal.querySelector('h1')!
      el('splits').replaceChildren()
      set('where',n.track+'   /   '+(r.paused ? this.theme.light : n.hero))
      if (r.paused) {
        title.textContent = 'Paused'
        why.textContent = 'Auto-accelerate is on. Ride the glowing arrows'+
          (this.theme.twist.drafting?' or follow close behind a rival':'')+' to charge '+n.turbo+'.'
        row('Steer',this.mobile?'Hold ← or →':'←   →  /  A   D')
        row('Brake',this.mobile?'Hold ↓':'↓  /  S')
        row(n.turbo,this.mobile?'Tap the bolt':'Space')
        if (best) row('Best time',formatTime(best))
        set('again','Resume')
      } else {
        const win = mode === 'won'
        title.textContent = win ? 'You win!' : 'You lost'
        const rank = ['','1st','2nd','3rd'][r.position]
        const lead = Math.min(...r.rivals.map(b => b.finish || Infinity))
        const winner = r.rivals[0].finish === lead ? n.rival1 : n.rival2
        const [a,b] = r.rivals
        const next = a.distance > b.distance ? n.rival1 : n.rival2
        const gap = Math.max(0,Math.round(r.hero.distance - Math.max(a.distance,b.distance)))
        why.textContent = !r.hero.finish ? 'Time ran out on lap '+r.lap+'. '+winner+' won.'
          : r.position === 1 ? 'Finished first, '+(gap ? gap+' m ahead of '+next+'.' : 'just ahead of '+next+'!')
          : 'Finished '+rank+', '+(r.hero.finish - lead).toFixed(2)+'s behind '+winner+'.'
        row(improved?'New best':'Race time',formatTime(r.hero.finish || r.frame/HZ))
        if (best && !improved) row('Best time',formatTime(best))
        if (r.lapTimes.length) row('Best lap', formatTime(Math.min(...r.lapTimes)))
        row(n.turbo+' bursts',String(r.boosts))
        set('again', 'Race again')
      }
    }
    this.bind()
  }

  event(e: RaceEvent, r: Race, now: number) {
    const name = this.theme.names.turbo
    const lap = r.lapTimes.at(-1) ?? 0
    const announce = (title: string, sub = '', duration = 1, priority = 1) => {
      if (now < this.until && priority < this.priority) return
      this.until = now + duration
      this.priority = priority
      const node = el('call')
      node.classList.toggle('launch',e === 'launch')
      node.querySelector('strong')!.textContent = title
      node.querySelector('div')!.textContent = sub
      if (!this.reduced) node.animate([
        {scale:'.78', translate:'0 8px'},{scale:'1.045'},{scale:'1',translate:'0 0'}
      ],{duration:225,easing:'ease-out'})
    }
    switch(e) {
      case 'launch': this.hinted = false; announce('Go!','',1); break
      case 'pass': if (r.position===1) announce('1st place','',.8); break
      case 'pad': announce(doublePads(r,this.theme)?'Double charge!':'Boost!','',.55); break
      case 'charged': announce(name+' ready',this.mobile?'Tap '+name:'Press Space',1.25,2); break
      case 'boost': announce(name+'!','',.85,2); break
      case 'empty':
        if (!this.hinted && now >= this.until) {
          this.hinted = true
          announce(Math.floor(r.charge*100)+'% charged','Ride the arrows to refill',1.45,0)
        }
        break
      case 'draft': announce('Slipstream','Charging '+name,.9); break
      case 'rail': announce('Off track',r.hero.lane<0?'Steer right →':'← Steer left',.85); break
      case 'lap': announce('Lap '+r.lap,formatTime(lap),1.6,3); break
      case 'final': announce('Final lap',this.theme.twist.lastLapDouble?'Double charge on pads':formatTime(lap),2,3); break
    }
  }

  draw(r: Race, c: CameraInfo, time: number, best: number, improved: boolean) {
    this.show(r,best,improved)
    const limit = r.stage==='racing' && r.cutOff>0
    panel.classList.toggle('deadline',limit)
    set('goal',limit ? Math.ceil(r.cutOff-r.frame/HZ)+'s to finish' : this.goal)
    set('best',best && r.stage==='grid'?'Best  '+formatTime(best):'')
    if (!this.reduced && el('rank').textContent!==String(r.position)) {
      el('rank').animate([{scale:'1.26',color:this.theme.palette.accent},{scale:'1',color:'white'}],
        {duration:280,easing:'ease-out'})
    }
    set('rank',String(r.position))
    set('lap',String(r.lap))
    set('time',formatTime(r.hero.finish || r.frame/HZ))
    const speed = Math.round(r.hero.speed*3.6)
    if (speed !== this.speed) {
      this.speed = speed
      set('speed',String(speed))
      speedometer(speed,this.theme)
    }
    if (r.frame !== this.prev) {
      this.prev = r.frame
      plot(r,this.theme,this.base)
    }
    const charge = r.nitro>0 ? r.nitro/this.theme.tuning.boostSeconds : r.charge
    el('fuel').style.transform = 'scaleX('+charge+')'
    if (this.mobile) el('touch').style.setProperty('--charge',Math.round(charge*100)+'%')
    panel.classList.toggle('full',r.charge>=1 || r.nitro>0)
    const call = el('call')
    call.style.opacity = String(clamp((this.until-time)*5))
    for (let i=0; i<2; i++) {
      const d = r.rivals[i].distance - r.hero.distance
      const {x,y} = c.labels[i]
      const overlap = i && Math.abs(x-c.labels[0].x)<105 && Math.abs(y-c.labels[0].y)<42
      tags[i].style.opacity = String(clamp((35-d)/13)*clamp((d+1)/2))
      tags[i].style.transform = 'translate('+x+'px,'+(y-(overlap?56:15))+'px) translate(-50%,-100%) skewX(-8deg)'
    }
  }
}
