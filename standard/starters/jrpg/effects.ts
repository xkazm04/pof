import { valueAt } from '@pof-std/engine-core'
import { arts, power } from './battle.ts'
import type { Director } from './director.ts'
import type { Body } from './stage.ts'

type Pen = CanvasRenderingContext2D
export const clamp = (v: number) => Math.min(1, Math.max(0, v))
export const ease = (v: number) => 1 - (1-clamp(v))**3
const tau = Math.PI*2

function flare(p: Pen, x: number, y: number, radius: number, color: string) {
  const gradient = p.createRadialGradient(x,y,0,x,y,radius)
  gradient.addColorStop(0, '#fff')
  gradient.addColorStop(.14, color)
  gradient.addColorStop(1, color + '00')
  p.fillStyle = gradient
  p.fillRect(x-radius,y-radius,radius*2,radius*2)
}

function spark(p: Pen, x: number, y: number, r: number, ink: string) {
  p.beginPath()
  p.moveTo(x, y-r)
  p.quadraticCurveTo(x,y,x+r*.7,y)
  p.quadraticCurveTo(x,y,x,y+r)
  p.quadraticCurveTo(x,y,x-r*.7,y)
  p.quadraticCurveTo(x,y,x,y-r)
  p.fillStyle = ink
  p.fill()
}

function slash(p: Pen, x: number, y: number, size: number, angle: number, ink: string) {
  p.save()
  p.translate(x,y)
  p.rotate(angle)
  p.scale(size,size)
  p.shadowBlur = 20
  p.shadowColor = ink
  p.fillStyle = ink
  p.beginPath()
  p.moveTo(-1,-.28)
  p.quadraticCurveTo(.1,.55,1,-.34)
  p.quadraticCurveTo(.1,.2,-1,-.28)
  p.fill()
  p.fillStyle = '#fffce7'
  p.scale(1,.54)
  p.fill()
  p.restore()
}

function burst(p: Pen, x: number, y: number, age: number, ink: string, radius: number, reduced: boolean) {
  if (age < 0 || age > 42) return
  const spread = ease(age / 42)
  p.save()
  p.globalCompositeOperation = 'lighter'
  p.globalAlpha = (1 - spread)*.88
  flare(p,x,y,radius,ink)
  spark(p,x,y,radius * .82, '#fff9cb')
  if (!reduced) {
    p.globalAlpha = clamp(1 - age/40)
    p.strokeStyle = ink
    p.lineWidth = 6 - spread*5
    p.beginPath()
    p.arc(x,y,radius*spread*.63,0,tau)
    p.stroke()
    for (let j=0; j<32; j++) {
      const a = valueAt(2,j) * tau
      const d = radius * (.22 + valueAt(9,j)) * spread
      const xx = x + Math.cos(a)*d, yy = y + Math.sin(a)*d + age*age*.035
      if (j % 2 === 0) spark(p, xx, yy, 5 + 13*valueAt(83,j), '#fff4bd')
      else {
        p.beginPath()
        p.moveTo(xx,yy)
        p.lineTo(xx + Math.cos(a)*22, yy + Math.sin(a)*22)
        p.stroke()
      }
    }
  }
  p.restore()
}

function number(p: Pen, x: number, y: number, label: string, age: number, color: string, reduced: boolean) {
  if (age < 0) return
  p.save()
  p.translate(x, y - (reduced ? 0 : 46*ease(age/42)))
  const scale = 1 + (reduced ? 0 : .38*Math.sin(Math.PI*clamp(age/16)))
  p.scale(scale,scale)
  p.font = 'italic 900 61px Georgia, serif'
  p.textAlign = 'center'
  p.textBaseline = 'middle'
  p.lineWidth = 9
  p.lineJoin = 'round'
  p.globalAlpha = clamp((53-age)/14)
  p.strokeStyle = '#0b0c23'
  p.fillStyle = color
  p.shadowColor = '#04051a'
  p.shadowBlur = 7
  p.shadowOffsetY = 4
  p.strokeText(label,0,0)
  p.shadowColor = 'transparent'
  p.fillText(label,0,0)
  p.restore()
}

function pointer(p: Pen, x: number, y: number, ink: string) {
  p.save()
  p.translate(x,y)
  p.shadowColor = '#271123'
  p.shadowBlur = 5
  p.shadowOffsetY = 2
  p.lineJoin = 'round'
  p.beginPath()
  p.moveTo(0,15)
  p.lineTo(-18,-8)
  p.lineTo(0,-2)
  p.lineTo(18,-8)
  p.closePath()
  p.lineWidth = 4
  p.strokeStyle = '#361e21'
  p.fillStyle = ink
  p.stroke()
  p.fill()
  p.shadowBlur = 0
  p.fillStyle = '#fffae0'
  p.beginPath()
  p.moveTo(0,11)
  p.lineTo(0,-1)
  p.lineTo(13,-6)
  p.fill()
  spark(p,0,-12,10,ink)
  p.restore()
}

function chorus(p: Pen, g: Director, b: Body[], x: number, y: number, age: number) {
  if (age < -14 || age > 44 || g.reduced) return
  const { palette } = g.rules
  p.save()
  p.globalCompositeOperation = 'lighter'
  p.lineCap = 'round'
  for (let j = 0; j < 3; j++) {
    const caster = b[j]
    const offset = age - j * 5
    const trail = ease((offset+14)/14)
    if (offset >= 18 || !trail) continue
    const ink = palette[arts[j]]
    const startX = caster.x - caster.width*.3, startY = caster.y - caster.height*.6
    p.globalAlpha = 1 - clamp(offset/18)
    p.beginPath()
    p.moveTo(startX,startY)
    for (let t=0; t<=1; t+=.025) {
      const progress = t*trail
      p.lineTo(startX+(x-startX)*progress, startY+(y-startY)*progress + (j-1)*110*Math.sin(progress*Math.PI))
    }
    p.strokeStyle = p.shadowColor = ink
    p.lineWidth = 19
    p.shadowBlur = 18
    p.stroke()
    p.strokeStyle = '#fff9e0'
    p.lineWidth = 6
    p.stroke()
  }
  if (age >= 0) {
    p.globalAlpha = 1 - clamp(age/44)
    p.translate(x,y)
    const radius = 286*ease(age/27)
    p.shadowBlur = 0
    p.lineWidth = 2
    p.strokeStyle = palette.accent
    for (const r of [radius, radius*.86]) {
      p.beginPath()
      p.arc(0,0,r,0,tau)
      p.stroke()
    }
    p.rotate(age*.019)
    for (let j=0; j<12; j++) {
      p.rotate(tau/12)
      spark(p,0,radius, j%3 === 0 ? 58 : 17,palette.accent)
    }
  }
  p.restore()
}

// The casters fire from the raised hand or staff. Keep the trail attached to the projectile.
function bolt(p: Pen, actor: Body, star: boolean, x: number, y: number, age: number, ink: string) {
  if (age < -15 || age >= 0) return
  const fromX = actor.x - actor.width * (star ? .25 : .42)
  const fromY = actor.y - actor.height * (star ? .88 : .84)
  const progress = 1 + age / 15
  p.save()
  p.shadowColor = ink
  p.shadowBlur = 12
  p.lineCap = 'round'
  for (let k=10; k>=0; k--) {
    const t = Math.max(0, progress-k*.033)
    const xx = fromX+(x-fromX)*t, yy = fromY+(y-fromY)*t - (star ? 31 : 95)*Math.sin(t*Math.PI)
    p.globalAlpha = 1 - k/11
    if (k) {
      p.fillStyle = ink
      p.beginPath()
      p.arc(xx,yy,17-k*1.35,0,tau)
      p.fill()
      spark(p,xx,yy+22*Math.sin(k*7.3),9,'#fff')
    } else {
      p.translate(xx,yy)
      if (star) {
        p.rotate(progress*tau)
        spark(p,0,0,52,ink)
        spark(p,0,0,36,'#fff')
      } else {
        slash(p,0,0,61,1.9,ink)
        spark(p,0,0,22,'#fff')
      }
    }
  }
  p.restore()
}

function ward(p: Pen, body: Body, power: number, ink: string) {
  p.save()
  p.translate(body.x-body.width*.23, body.y-body.height*.48)
  p.scale(.63,1)
  const radius = body.height*.59
  p.globalAlpha = power
  p.shadowColor = ink
  p.shadowBlur = 10
  p.fillStyle = ink + '30'
  p.strokeStyle = ink
  p.lineWidth = 6
  p.beginPath()
  p.arc(0,0,radius,0,tau)
  p.fill()
  p.stroke()
  p.lineWidth = 2
  p.strokeStyle = '#fff'
  p.beginPath()
  p.arc(0,0,radius*.92,0,tau)
  p.stroke()
  for (let k=0;k<8;k++) {
    p.rotate(tau/8)
    spark(p,0,radius,k%2 ? 11 : 17,'#fff')
  }
  p.restore()
}

function flame(p: Pen, boss: Body, x: number, y: number, age: number, all: boolean, ink: string) {
  if (age < -22 || age >= 22) return
  p.save()
  if (age < 0) {
    const u = 1 + age/22
    const fromX = boss.x + boss.width*.42, fromY = boss.y - boss.height*.53
    p.shadowColor = ink
    p.shadowBlur = 12
    p.lineCap = 'round'
    for (let k=14; k>=0; k--) {
      const t = Math.max(0, u-k*.03)
      const xx = fromX+(x-fromX)*t, yy = fromY+(y-fromY)*t - (all ? 157 : 48)*Math.sin(t*Math.PI)
      p.globalAlpha = 1 - k/15
      p.strokeStyle = ink
      p.lineWidth = 34 - k*2
      p.beginPath()
      p.moveTo(xx,yy)
      p.lineTo(xx+17,yy+8*Math.sin(40*t))
      p.stroke()
      spark(p,xx,yy+20*Math.sin(k*7.4),13,'#fff093')
      if (!k) flare(p,xx,yy,40,'#ffb537')
    }
  } else {
    p.globalAlpha = 1 - clamp(age/22)
    if (all) {
      for (let k=0;k<6;k++) {
        const dx = (valueAt(2,k)-.5)*153, dy = Math.sin(k*22)*119 - age*6
        spark(p,x+dx,y+dy,24,ink)
        spark(p,x+dx,y+dy,15,'#fff2ab')
      }
    } else {
      p.translate(x,y)
      p.rotate(.92)
      p.scale(1,.32)
      for (let d=-1;d<=1;d++) slash(p,0,d*95,d ? 120 : 150,0,ink)
    }
  }
  p.restore()
}

export function paint(p: Pen, g: Director, b: Body[]) {
  const { width: w, height: h } = p.canvas
  const { palette: pal } = g.rules
  const c = g.clip, s = g.battle
  const now = g.reduced ? 0 : g.frame/60
  p.clearRect(0,0,w,h)
  p.save()
  for (let j=0; j<47; j++) {
    const x = (w*valueAt(423,j) + now*(15 + 18*valueAt(43,j))) % w
    const y = h*(1 - (valueAt(81,j)+now*.067)%1)
    p.globalAlpha = .52 + .4*Math.sin(j+now*2)
    spark(p,x,y,1.8+valueAt(99,j)*5,pal.accent)
  }
  p.restore()
  if (!c && !s.result) {
    const a = b[s.actor]
    pointer(p, a.x - a.width*.07, a.y-a.height-29+4*Math.sin(now*4),pal.accent)
  }
  const boss = b[3]
  const eyeX = boss.x + boss.width*.39
  const eyeY = boss.y - boss.height*.75
  if (s.boss && c?.move !== 'dragon') {
    p.save()
    p.globalCompositeOperation = 'lighter'
    p.globalAlpha = .52 + .25*Math.sin(now*3)
    flare(p,eyeX,eyeY,22,pal.blade)
    p.restore()
  }
  if (!c || c.move === 'eclipse') return
  const { move, before } = c
  const age = g.age - c.impact
  const i = before.actor
  const hero = b[i]
  const combo = move === 'chorus', enemy = move === 'dragon'
  const ink = combo ? pal.accent : enemy ? pal.danger : pal[arts[i]]
  const charge = clamp(g.age/c.impact)
  const x = boss.x + boss.width*.22, y = boss.y - boss.height*.48
  const heal = move === 'special' && i === 2
  if (combo) chorus(p,g,b,x,y,age)
  if (move === 'guard') {
    ward(p,hero,1 - clamp(age/30),pal.mp)
    return
  }
  if (age < 0 && move !== 'attack') {
    p.save()
    p.globalCompositeOperation = 'lighter'
    const count = combo ? 3 : 1
    for (let j=0; j<count; j++) {
      const a = combo ? b[j] : hero
      const cx = a.x + a.width*(enemy ? .42 : -.28), cy = a.y - a.height*(enemy ? .53 : .74)
      const glow = combo ? pal[arts[j]] : ink
      p.globalAlpha = charge*.88
      flare(p,cx,cy,30+charge*80,glow)
      for (let k=0;k<15;k++) {
        const angle = k*2.7 + now*3
        const r = (1-(charge+valueAt(1,k))%1)*112
        spark(p,cx+Math.cos(angle)*r,cy+Math.sin(angle)*r,7,glow)
      }
    }
    p.restore()
  }

  if (heal || enemy) {
    const hit = before.intent
    for (let j=0;j<3;j++) {
      const a = b[j]
      if (enemy && (hit.target !== -1 && hit.target !== j || !before.hp[j])) continue
      const cx = a.x, cy = a.y-a.height*.46
      const guarded = enemy && before.guarding[j]
      if (enemy && !g.reduced && (age < 0 || !guarded)) flame(p,boss,cx,cy,age,hit.target < 0,pal.danger)
      if (guarded && age >= -14 && age < 28) ward(p,a,age < 0 ? 1 + age/14 : 1 - age/28,pal.mp)
      burst(p,cx,cy,age,guarded ? pal.mp : ink,guarded ? 84 : 133,g.reduced)
      const delta = s.hp[j]-before.hp[j]
      if (delta || enemy) number(p,cx,cy-66,heal ? '+'+delta : String(-delta),age,heal ? pal.bloom : guarded ? pal.mp : '#ffba97',g.reduced)
    }
    return
  }
  if (move === 'attack' && i !== 0 && !g.reduced) bolt(p,hero,i===1,x,y,age,ink)
  if (move === 'special' && i===1 && age < 0 && age >= -18 && !g.reduced) {
    const u = 1 + age/18
    const sx = x + (1-u)*390, sy = y - (1-u)*305
    slash(p,sx+90,sy-70,148,-.66,ink)
    spark(p,sx,sy,62,ink)
    spark(p,sx,sy,43,'#fff')
  }
  if ((i===0 || combo || move==='special') && age >= 0 && age < 23) {
    p.save()
    p.globalAlpha = 1 - clamp(age/23)
    slash(p,x,y,(move==='attack'?177:258)*(.7+.5*ease(age/9)), -.72, ink)
    if (combo || move==='special') slash(p,x,y,255,.72,combo?pal.star:ink)
    p.restore()
  }
  burst(p,x,y,age,ink,combo?325:move==='special'?222:151,g.reduced)
  if (age >= 0) number(p,x,y-54,String(power(g.rules,before,move,c.grade)),age,
    combo || c.grade === 'perfect' ? pal.accent : pal.text,g.reduced)
}
