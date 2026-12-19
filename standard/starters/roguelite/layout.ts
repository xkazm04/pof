import { center, clamp, constrain, height, width, type Point } from './rules.ts'

// A quarter turn of the arena preserves the length of every attack and
// keeps the simulation running across a resize. The sprites stay upright.
export const view = { tall: false, width, height, turn: 0 }

export function project(p: Point) {
  return view.tall ? { x: view.width / 2 + center.y - p.y, y: 700 + p.x - center.x } : p
}

// Keep click destinations inside the same walkable bounds as the fox.
export function destination(screen: Point) {
  const p = view.tall ? { x: center.x + screen.y - 700, y: center.y + view.width / 2 - screen.x } : { ...screen }
  constrain(p)
  return project(p)
}

export function fit() {
  const ratio = innerWidth / Math.max(1, innerHeight)
  view.tall = ratio < 1
  view.height = view.tall ? 1440 : height
  view.width = view.tall ? clamp(Math.round(ratio * view.height), 650, 780) : width
  view.turn = view.tall ? Math.PI / 2 : 0
  const scale = Math.min(innerWidth / view.width, innerHeight / view.height)
  const cover = Math.max(innerWidth / view.width, innerHeight / view.height)
  const stage = document.getElementById('stage')!
  const zoom = Math.min(cover, scale * (view.tall ? 1 : 1.06))
  stage.classList.toggle('tall', view.tall)
  stage.style.width = view.width + 'px'
  stage.style.height = view.height + 'px'
  stage.style.setProperty('--scale', String(zoom))
  stage.style.setProperty('--inset-y', Math.max(0, (view.height - innerHeight / zoom) / 2) + 'px')
  stage.style.setProperty('--inset-x', Math.max(0, (view.width - innerWidth / zoom) / 2) + 'px')
}
