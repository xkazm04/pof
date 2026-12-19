import type { View } from './renderer.ts'
import type { CameraInfo } from './world.ts'
import { color, type Settings } from './theme.ts'
import { clamp } from './track.ts'
import { doublePads, type Race, type RaceEvent } from './race.ts'

type Kind = 'smoke'|'shard'|'confetti'|'spark'
function particle() {
  return { kind:'smoke' as Kind, x:0, y:0, vx:0, vy:0, turn:0, size:0,
    tint:0xffffff, life:0, age:0 }
}

// Bounded screen-space particle pool. Effects never change a lap time.
export class Juice {
  private pool = Array.from({length:192},particle)
  private cursor = 0
  private seed = 59
  private spray = 0
  private glow = 0
  private turbo: number
  private confetti: number[]
  private reduced: boolean
  private theme: Settings

  constructor(theme: Settings, reduced: boolean) {
    this.theme = theme
    this.turbo = color(theme.palette.turbo)
    this.confetti = [this.turbo,color(theme.palette.accent),0xff4162,0xffffff,0x9480ff]
    this.reduced = reduced
  }

  private roll() {
    this.seed = this.seed * 16807 % 2147483647
    return this.seed/2147483647
  }

  private emit(kind: Kind, x: number, y: number, vx: number, vy: number, size: number, tint: number, life: number) {
    const p = this.pool[this.cursor]
    this.cursor = (this.cursor+1)%this.pool.length
    p.kind=kind; p.x=x; p.y=y; p.vx=vx; p.vy=vy; p.size=size
    p.turn=this.roll()*6.28; p.tint=tint; p.life=life; p.age=0
  }

  event(e: RaceEvent, r: Race, c: CameraInfo, v: View) {
    const {x,y} = c.hero, w=c.heroWidth
    if (e==='launch') {
      for (const p of this.pool) p.life = 0
      this.glow=0
      if (this.reduced) return
      for (const side of [-1,1]) for (let i=0;i<8;i++) {
        this.emit('smoke',x+w*.37*side,y-10,side*(70+this.roll()*175),this.roll()*130-40,
          24+this.roll()*52,0xeaf0ff,.45+this.roll()*.25)
      }
    }
    if (e==='rail' || e==='bump') {
      v.effect('shake',235,this.theme.tuning.shake * (e==='rail'?9:6))
      if (!this.reduced) v.effect('flash',165,.16,0xff8167)
      const other = r.rivals.find(b=>b.contact>.99)
      const side = Math.sign(other && e==='bump' ? other.lane-r.hero.lane : r.hero.lane) || 1
      for (let i=0;i<(this.reduced?5:21);i++) {
        this.emit('spark',x+side*w*.43,y-w*.15,side*(50+this.roll()*640),
          this.roll()*880-500,17+this.roll()*28,i%2?0xffbe24:0xfffcca,.22+this.roll()*.31)
      }
    }
    if (e==='pad'||e==='boost') {
      this.glow = 1
      const double = e==='pad' && doublePads(r,this.theme)
      const tint = double ? color(this.theme.palette.accent) : this.turbo
      if (!this.reduced) v.effect('flash',200,.18,double ? tint : 0xcbfff7)
      for (let i=0; i<(this.reduced ? 4 : double ? 44 : 26); i++) {
        const side = i%2 ? 1 : -1
        this.emit('shard',x+w*(.23+this.roll()*.24)*side,y-8,side*(80+this.roll()*490),
          this.roll()*650-395,5+this.roll()*8,i%3 ? tint : 0xffffff,.26+this.roll()*.35)
      }
    }
    if ((e==='lap'||e==='final'||e==='won') && !this.reduced) {
      const count = e==='won' ? 152 : e==='final' ? 90 : 52
      for (let i=0; i<count; i++) {
        const side = i%2 ? 1 : -1
        this.emit('confetti', v.width*(side>0?.05:.95),v.height*(.33+this.roll()*.5),
          side*v.width*(.12+this.roll()*.52),-220-this.roll()*760,6+this.roll()*11,
          this.confetti[i%5],.9+this.roll()*1.7)
      }
    }
  }

  private speedLines(v: View, c: CameraInfo, now: number, power: number) {
    if (power<=0 || this.reduced) return
    const reach = Math.hypot(v.width,v.height)*.66
    for (let i=0; i<42; i++) {
      const f = (i*.693 + now*(1.5+(i%6)*.23))%1
      const angle = 2.4*i
      const radius = (.25+f*.43)*reach
      const x = v.width*.5 + Math.cos(angle)*radius
      const y = c.horizon + Math.sin(angle)*radius*.76
      const opacity = power*Math.sin(f*Math.PI)*.65
      v.put('fx','streak',x,y,(.08+f*.15)*reach,1+f*6,0,opacity,
        i%4 ? 0xffffff : this.turbo,Math.atan2(y-c.horizon,x-v.width*.5),undefined,true)
    }
  }

  draw(r: Race, c: CameraInfo, v: View, now: number, dt: number) {
    const {x,y}=c.hero,w=c.heroWidth
    const live = r.stage==='racing'
    const speed = r.hero.speed * 3.6 / this.theme.tuning.topSpeed
    const turn = Math.abs(r.steer)<.24 ? 0 : Math.sign(r.steer)
    this.glow = Math.max(0,this.glow-dt*2.7)
    if (live) {
      this.speedLines(v,c,now,r.nitro>0 ? .98 : r.surge>0 ? .58 : .12*clamp((speed-.75)*4))
      for (const side of [-1,1]) {
        const wx = x+w*side*.397
        if (r.braking) {
          const lx = x+w*(side*.274-.054*turn)
          v.put('fx','glow',lx,y-w*(.228+side*r.steer*.011),w*.36,w*.18,
            0,.86,0xff2806,0,undefined,true)
          v.put('fx','glow',lx,y-w*(.228+side*r.steer*.011),w*.21,w*.061,
            0,.88,0xff7850,0,undefined,true)
        }
        if (this.glow>0 || r.draft>.15 && r.charge<1) {
          v.put('fx','glow',wx,y-5,w*.8,w*.17,0,.37+.32*this.glow,this.turbo,0,undefined,true)
        }
        if (r.skidding || r.braking || r.outside) {
          const slip = .16*side - r.steer*.38
          v.put('roadside','streak',wx+slip*70,y+58,w*.66,w*.15,.1,.47,0x090d19,
            -Math.PI/2-Math.atan(slip))
        }
      }
      if (!this.reduced) {
        this.spray += dt*60
        while (this.spray>=1) {
          this.spray--
          for (const side of [-1,1]) {
            if (r.skidding || r.braking || r.outside) {
              const dust = r.outside
              this.emit('smoke',x+w*.4*side,y-8,side*90-r.steer*160+this.roll()*80-40,
                this.roll()*200+80,14+this.roll()*33,dust?0xf9cb78:0xe9f3ff,.24+this.roll()*.25)
            }
            if (r.nitro>0 || r.surge>0 || r.draft>.22 && r.charge<1) {
              this.emit('spark',x+w*(side*.265-.055*turn),y-6,side*(20+this.roll()*140),
                170+this.roll()*440,10+this.roll()*34,this.roll()>.4?this.turbo:0xffffff,.21)
            }
          }
        }
      }
    }
    for (const p of this.pool) {
      if (p.age>=p.life) continue
      p.age += dt
      const f = clamp(p.age/p.life)
      p.x += p.vx*dt
      p.y += p.vy*dt
      if (p.kind==='smoke') {
        const size=p.size*(.6+f*1.6)
        v.put('roadside','smoke',p.x,p.y,size,size*.8,.012,.54*(1-f),p.tint,p.turn+f)
      } else if (p.kind==='spark') {
        p.vy += 875*dt
        v.put('fx','streak',p.x,p.y,p.size,4,0,1-f,p.tint,Math.atan2(p.vy,p.vx),undefined,true)
      } else {
        const falling=p.kind==='confetti'
        p.vy += dt*(falling?910:760)
        const angle=p.turn+f*7
        v.put('fx','pixel',p.x,p.y,p.size*Math.cos(angle),p.size*.5,0,
          clamp((1-f)*3),p.tint,angle)
      }
    }
  }
}
