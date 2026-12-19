import type { Library } from './art.ts'
import type { Race } from './race.ts'
import { clamp, HALF, path, WRAP } from './track.ts'
import { roadRow } from './asphalt.ts'
import { onBridge,props } from './world.ts'

// A clipped dashboard instrument. A convex mirror compresses depth so a
// car on our bumper stays visible until it draws alongside.
export class RearView {
  private housing = document.getElementById('mirror')!
  private ctx = (document.getElementById('rear') as HTMLCanvasElement).getContext('2d')!
  private art:Library
  private daylight:string
  private lastFrame = -1

  constructor(art:Library, daylight:string) {
    this.art=art
    this.daylight=daylight
  }

  draw(r:Race) {
    if (r.frame===this.lastFrame && r.stage==='racing') return
    this.lastFrame = r.frame
    const here = r.hero.distance
    const show = r.stage==='racing' && r.rivals.some(b=>here>b.distance+.6 && here<b.distance+95)
    this.housing.style.opacity = show?'1':'0'
    if (!show) return
    const g=this.ctx, art=this.art
    const origin=path[Math.floor(WRAP(here))]
    const sin=Math.sin(origin.angle),cos=Math.cos(origin.angle)
    function centre(d:number, k:number) {
      const p=path[Math.floor(WRAP(here-d))]
      const bend=(p.y-origin.y)*cos-(p.x-origin.x)*sin
      return 260+k*(bend*r.mirror*.39-r.hero.lane*HALF*.72)
    }
    const hy=46
    g.drawImage(art.bay,-91+sin*71,-119,730,243)
    const road=art.road
    for (let y=56;y<132;y+=2) {
      const k=(y-hy+1)/2.3
      const d=(370/k-8)*1.5
      const m=WRAP(here-d), span=onBridge(m)
      const w=(span?3:8)*HALF*k
      const sw=span?1296:road.width
      g.drawImage(road,(road.width-sw)/2,roadRow(m),sw,1,centre(d,k)-w/2,y,w,2)
    }
    // Reuse the circuit landmarks in back-to-front order across the lap seam.
    const from = WRAP(here-94)
    const first = Math.max(0,props.findIndex(o=>o.at>=from))
    for (let i=0; i<props.length; i++) {
      const o=props[(first+i)%props.length]
      const d=WRAP(here-o.at)
      if (d>95) break
      if (o.texture==='arrow'||o.texture==='gate') continue
      const image=art[o.texture], k=370/(d/1.5+8)
      const x=centre(d,k)+o.side*r.mirror*HALF*k
      const w=Math.abs(o.width)*k, h=image.height/image.width*w
      if (x+w*.5>=0 && x-w*.5<=520) g.drawImage(image,x-w/2,hy+2.3*k-h,w,h)
    }
    if (this.daylight!=='#ffffff') {
      g.globalCompositeOperation='multiply'
      g.fillStyle=this.daylight
      g.fillRect(0,0,520,132)
      g.globalCompositeOperation='source-over'
    }
    const far = r.rivals[0].distance<r.rivals[1].distance?0:1
    for (const i of [far,1-far]) {
      const car = r.rivals[i]
      const d=here-car.distance
      if (d<0 || d>98) continue
      const k=370/(d/1.5+8), x=centre(d,k)+car.lane*HALF*k, y=hy+2.3*k
      const w=3.15*k, h=w*(i?.62:.53)
      g.globalAlpha=clamp(d/1.6)*clamp((98-d)/16)
      g.drawImage(art.shadow,x-w*.58,y-w*.15,w*1.16,w*.21)
      g.drawImage(i?art['rally-front']:art['wedge-front'],x-w/2,y-h,w,h)
    }
    g.globalAlpha=1
  }
}
