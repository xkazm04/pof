import type { View } from './renderer.ts'
import { color, type Settings } from './theme.ts'
import { clamp, corner, path, pads, padLane, HALF, LENGTH, WRAP } from './track.ts'
import { doublePads, PAD_LENGTH, type Race } from './race.ts'
import { ROWS, PERIOD, roadRow, ATLAS_WIDTH } from './asphalt.ts'

const FAR = 178
const CAMERA = 7
const HEIGHT = 3.14
const roadFrames = Array.from({length: ROWS * PERIOD * 2}, (_,y) => ({x:0, y, w:ATLAS_WIDTH, h:1}))
const spanFrames = roadFrames.map(({y}) => ({x:ATLAS_WIDTH/2-648,y,w:1296,h:1}))
const padFrames = Array.from({length: ROWS * PAD_LENGTH}, (_,y) => ({x:0, y, w:320, h:1}))
const NEAR_TOWER = 1340, FAR_TOWER = 1460
const DECK_START = NEAR_TOWER-45, DECK_END = FAR_TOWER+45
export const onBridge = (m:number) => m>=DECK_START && m<=DECK_END

interface Prop {
  at: number
  side: number
  texture: string
  width: number
}

function scenery() {
  const props: Prop[] = []
  function add(at: number, side: number, texture: string, width: number) {
    props.push({ at, side, texture, width })
  }
  for (const side of [-1,1]) {
    for (const d of [4,17,29,46,LENGTH-16,LENGTH-28,LENGTH-40]) add(d, side*1.29,'banner',1.45*side)
    add(7, side*1.84, 'palm', -side*5.7)
    add(27, side*1.92, 'grove', -side*6.6)
    add(47, side*1.94, 'palm', side*7.9)
  }
  for (let d=0; d<LENGTH; d+=11) {
    if (onBridge(d)) continue
    const village = d < 175 || (d > 700 && d < 940) || d > 1470
    const cliff = d > 390 && d < 680 || d > 1090 && d < 1280
    const sea = d > 175 && d < 400 || d > 920 && d < 1080
    if (village && d%33===0) add(d+8, 2.85, 'villa', d%66 ? -8.7 : 10.4)
    if (cliff) add(d, 2.75,'cliff', d%22 ? 13 : 14.6)
    if (!sea) add(d+3,1.76,'hibiscus',5.3)
    if (d>51 && d<LENGTH-42) {
      if (d%33===0) add(d,1.68,'palm',-6.5)
      if (d%33===11 && !sea) add(d+3,2.18,'grove',6.9)
      if (!sea && d%44===0) add(d+1,-1.69,'palm',7)
      if (cliff && d%22===0) add(d,-1.91,'grove',6)
      if (d%55===0) add(d+1, 1.28,'banner',1.4)
    }
  }
  for (let d=57; d<LENGTH-50; d+=15) {
    const turn = corner(d+12)
    if (Math.abs(turn) > .53) add(d, -Math.sign(turn)*1.25, 'arrow', Math.sign(turn)*1.87)
  }
  add(NEAR_TOWER,0,'tower',27)
  add(FAR_TOWER,0,'tower',27)
  add(0,0,'gate',15.6)
  return props.sort((a,b)=>a.at-b.at)
}

export const props = scenery()
type Point = { x: number, y: number }
export type CameraInfo = { hero: Point, heroWidth: number, labels: Point[], horizon: number, scale: number }

export class World {
  view: View
  theme: Settings
  info: CameraInfo = { hero: { x: 0, y: 0 }, heroWidth: 0, labels: [], horizon: 0, scale: 0 }
  zoom = 0
  private metres = 0
  private lane = 0
  private mirror = 1
  private sin = 0
  private cos = 0
  private originX = 0
  private originY = 0
  private focal = 0
  private centre = 0
  private light: number
  private nitro: number

  constructor(v: View, theme: Settings) {
    this.view = v
    this.theme = theme
    this.light = color(theme.palette.daylight)
    this.nitro = color(theme.palette.turbo)
  }

  private setCamera(r: Race, seconds: number) {
    const v = this.view, p = r.hero
    const m = this.metres = WRAP(p.distance)
    const a = path[Math.floor(m)], b = path[(Math.floor(m)+1)%LENGTH]
    this.originX = a.x + (b.x-a.x)*(m%1)
    this.originY = a.y + (b.y-a.y)*(m%1)
    const rad = a.angle + Math.atan2(Math.sin(b.angle-a.angle), Math.cos(b.angle-a.angle))*(m%1)
    this.sin = Math.sin(rad)
    this.cos = Math.cos(rad)
    this.mirror = r.mirror
    this.lane = p.lane * HALF * .69
    this.centre = v.width * .5
    this.zoom += ((r.nitro > 0 ? 1 : r.surge > 0 ? .42 : 0)-this.zoom) * (1-Math.exp(-seconds*9))
    const climb = Math.sin(m/LENGTH * Math.PI*6)
    this.focal = Math.min(742, v.width*.68 + Math.max(0,v.height-840)*.4) * (1 - 0.11*this.zoom)
    this.info.horizon = Math.round(v.height * (v.height>875 ? .38 : .36) + 9*climb + 19*this.zoom)
    this.info.scale = this.focal / CAMERA
  }

  // Local right-vector projection of the closed track. Keep forward
  // distance monotonic, even through the tightest hairpin.
  private x(d: number, scale: number, lane = 0) {
    const i = WRAP(this.metres + d)
    const a = path[Math.floor(i)], b = path[(Math.floor(i)+1)%LENGTH]
    const dx = a.x + (b.x-a.x)*(i%1) - this.originX
    const dy = a.y + (b.y-a.y)*(i%1) - this.originY
    const bend = (dy*this.cos - dx*this.sin) * this.mirror
    return this.centre + (bend * .79 - this.lane + lane * HALF)*scale
  }

  private sky(time: number) {
    const v = this.view
    const y = this.info.horizon - 8
    const w = Math.max(v.width+340, 1680), h = Math.max(w/3,(y+25)/.757)
    const pan = this.sin * this.mirror * -151
    const x = this.centre + pan
    v.put('sky','bay',x, y-h*.257,w,h,0,1,this.light)
    for (let i=0; y+h*.243+i*113 < v.height+10; i++) {
      v.put('sky','bay',x,y+h*.243+(i+.5)*113,w,i%2?114:-114,0,1,this.light,0,
        {x:0,y:568,w:2172,h:156})
    }
    const lift = Math.sin(time*.6)*4
    v.put('sky','balloon',x+w*.215,y-111+lift,56,69,0,1,this.light)
    v.put('sky','balloon',x+w*.257,y-83-lift,25,31,0,1,this.light)
  }

  private pavement(r: Race) {
    const v = this.view, hy = this.info.horizon
    const pad = doublePads(r, this.theme) ? 'double' : 'pad'
    const top = hy+Math.ceil(this.focal*HEIGHT/(FAR+CAMERA))
    for (let y=top; y < v.height+8; y++) {
      const k = (y+.5-hy) / HEIGHT
      const d = this.focal/k-CAMERA
      let m = this.metres + d
      if (m > LENGTH-14) m -= LENGTH
      const x = this.x(d,k)
      const row = roadRow(m)
      const span = onBridge(m)
      const shadow = Math.abs(m-NEAR_TOWER)<2 || Math.abs(m-FAR_TOWER)<2
      v.put('surface','road', x,y+.5,(span?3:8)*HALF*k,1,0,1,
        shadow ? 0xabb5d5 : 0xffffff,0,span?spanFrames[row]:roadFrames[row])
      if (m <= 0) continue
      for (let i=0; i<pads.length; i++) {
        const to = pads[i][0]+PAD_LENGTH-m
        if (to < 0 || to >= PAD_LENGTH) continue
        v.put('surface',pad, x + padLane(i,r.mirror)*HALF*k,y+.5,HALF*.54*k,1,
          0,1,0xffffff,0,padFrames[Math.floor(to*ROWS)])
      }
    }
  }

  private cables() {
    const v = this.view, hy = this.info.horizon
    const start = Math.max(DECK_START,this.metres-4)
    if (start-this.metres>FAR || start>DECK_END) return
    for (const side of [-1,1]) {
      let px = 0, py = 0, prev = 0
      for (let at=start; at<=DECK_END; at=Math.min(DECK_END+1,Math.floor(at/5+1)*5)) {
        const d = at - this.metres
        if (d>=FAR) break
        const k = this.focal/(d+CAMERA)
        const from = Math.min(Math.abs(at-NEAR_TOWER),Math.abs(at-FAR_TOWER))
        const outer = at<NEAR_TOWER || at>FAR_TOWER
        const h = outer ? .5+25.7*(1-from/45) : 3.2+23*(1-from/60)**2
        const x = this.x(d,k,side*1.46)
        const y = hy+(HEIGHT-h)*k
        const alpha = clamp((FAR-d)/30)
        if (prev && Math.min(px,x)<v.width+40 && Math.max(px,x)>-40) {
          const w = Math.hypot(y-py,x-px)
          const angle = Math.atan2(y-py,x-px)
          v.put('roadside','pixel',(px+x)/2,(py+y)/2,w+.42*k,.43*k,d-2,alpha,0xc63221,angle)
          v.put('roadside','pixel',(px+x)/2,(py+y)/2-.11*k,w+.21*k,.1*k,d-2.1,alpha,0xff783d,angle)
        }
        if (at%5===0 && x>=-10 && x<=v.width+10 && from>1.8) {
          v.put('roadside','pixel',x,y+h*k/2,.095*k,h*k,d,alpha,0xd13623)
        }
        px=x; py=y; prev=at
      }
    }
  }

  private rails() {
    const v = this.view, hy = this.info.horizon
    for (const side of [-1,1]) {
      const lane = side * 1.37
      let x = 0, y = 0
      for (let z=FAR; z>2; z*=.925) {
        const k = this.focal/z
        const nx = this.x(z-CAMERA,k,lane)
        const ny = hy + (HEIGHT-.54)*k
        if (y && Math.max(x,nx)>-15 && Math.min(x,nx)<v.width+15) {
          const angle = Math.atan2(ny-y,nx-x)
          v.put('roadside','rail',(x+nx)/2,(y+ny)/2,Math.hypot(ny-y,nx-x)+k*.055+1,
            .335*k,z*1.03-CAMERA,clamp((FAR-z)/32),this.light,angle+(nx<x?Math.PI:0))
        }
        x = nx; y = ny
      }
      for (let d=5-this.metres%5;d<FAR;d+=5) {
        const k = this.focal/(CAMERA+d)
        const px = this.x(d,k,lane)
        if (px<-20 || px>v.width+20) continue
        v.put('roadside','post',px,hy+(HEIGHT-.46)*k,k*.22,k*.92,d+2,clamp((FAR-d)/30),this.light)
      }
    }
  }

  private objects() {
    const v = this.view
    for (const o of props) {
      const d = WRAP(o.at-this.metres+5)-5
      if (d > FAR) continue
      const k = this.focal/(d+CAMERA)
      const x = this.x(d,k,o.side*this.mirror), y = this.info.horizon + HEIGHT*k
      const sheet = v.art[o.texture]
      const w = Math.abs(o.width*k)
      const h = w * sheet.height/sheet.width
      if (x + w*.5 < -10 || x - w*.5 > v.width+10) continue
      const fade = clamp((FAR-d)/34)
      const flip = o.texture==='gate' ? 1 : Math.sign(o.width)*this.mirror
      if (o.texture === 'tower') {
        for (const sign of [-1,1]) {
          v.put('roadside','pixel',x+sign*w*.391,y+.63*k,w*.213,k*1.34,d+.02,fade,0x647998)
        }
      }
      if (o.texture !== 'gate' && o.texture!=='tower') {
        v.put('roadside','shadow',x,y,w*.8,w*.11,d+.02,.32*fade)
      }
      // Signs stand on the near side of the rail. Fade them at the camera
      // when a scrape would put a whole sign between the player and the car.
      const sign = o.texture==='arrow' || o.texture==='banner'
      const depth = sign ? d - .19*(d+CAMERA) : d
      const byCar = Math.abs(o.side*this.mirror - this.lane/(HALF*.69)) < .48
      const opacity = sign && byCar ? fade * clamp((d+1.9)/3.6) : fade
      v.put('roadside',o.texture,x,y-h/2,flip*w,h,depth,opacity,o.texture==='gate' ? 0xffffff : this.light)
    }
  }

  private cars(r: Race, time: number) {
    const v = this.view
    const hy = this.info.horizon
    const p = r.hero
    for (let i=0; i<2; i++) {
      const b = r.rivals[i]
      const d = b.distance - p.distance
      if (d < -2.35 || d > FAR) {
        this.info.labels[i] = { x: -300, y: -300 }
        continue
      }
      const k = this.focal/(CAMERA+d)
      const x = this.x(d,k,b.lane), y = hy+HEIGHT*k
      const w = k*2.52, h = w*(i ? .595 : .49)
      this.info.labels[i] = { x, y: y-h }
      if (x+w<0 || x-w>v.width) continue
      const fade = clamp((d+2.35)/1.15)*clamp((FAR-d)/28)
      v.put('roadside','shadow',x,y-w*.028,w*1.34,w*.257,d+.02,.86*fade)
      v.put('roadside',i?'rally':'wedge',x,y-h*.5,w,h,d,fade,0xffffff,b.lateral*.025)
    }

    const k = this.info.scale
    const x = this.x(0,k,p.lane)
    const w = this.info.heroWidth = k*2.86
    const base = hy+HEIGHT*k
    const lift = (r.outside ? 2 : 0.65) * Math.sin(time*34)
    const y = base - lift
    const h = w*.562
    this.info.hero = { x, y }
    const turn = Math.abs(r.steer) < .24 ? 0 : Math.sign(r.steer)
    v.put('roadside','shadow',x+5,base-w*.032,w*1.28,w*.256,.05,.97)
    v.put('roadside',turn ? (turn>0?'right':'left') : 'coupe',x,y-h*.5,w,h,0,1,
      0xffffff,-r.steer*.039)
    if (r.nitro > 0 || r.surge > 0) {
      for (const sign of [-1,1]) {
        const ex = x+(sign*.261-turn*.056)*w
        const ey = y-w*.04
        const size = (r.nitro ? .3 : .19)*w*(.87+.13*Math.sin(time*53+sign*2))
        v.put('fx','glow',ex,ey+size*.3,size*1.6,size*1.6,0,.68,this.nitro,0,undefined,true)
        v.put('fx','jet',ex,ey+size*.4,w*.155,size,0,.94,0xffffff,-r.steer*.08)
      }
    }
  }

  draw(r: Race, time: number, elapsed: number) {
    this.setCamera(r,elapsed)
    this.sky(time)
    this.pavement(r)
    this.cables()
    this.rails()
    this.objects()
    this.cars(r,time)
    return this.info
  }
}
