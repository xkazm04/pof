// @vitest-environment jsdom
import { expect, test } from 'vitest'

test('Lark keeps walking when the player switches from D to Right Arrow without stopping', async () => {
  const { Adventure } = await import('../starters/crpg/adventure.ts')
  const { bindControls } = await import('../starters/crpg/controls.ts')
  const { Courtyard } = await import('../starters/crpg/courtyard.ts')

  const courtyard = new Courtyard(new Adventure())
  const controls = bindControls(document.createElement('main'), () => {}, () => {})
  let time = 0

  function key(type: 'keydown' | 'keyup', code: string) {
    const event = new KeyboardEvent(type, { code, cancelable: true })
    time += 80
    Object.defineProperty(event, 'timeStamp', { value: time })
    window.dispatchEvent(event)
    controls.read()
    courtyard.tick(controls.dx, controls.dy)
  }

  const start = courtyard.hero.x
  key('keydown', 'KeyD')
  expect(courtyard.hero.x).toBeGreaterThan(start)
  key('keydown', 'ArrowRight')
  const beforeRelease = courtyard.hero.x

  try {
    key('keyup', 'KeyD')
    expect(courtyard.hero.x).toBeGreaterThan(beforeRelease)
  } finally {
    key('keyup', 'ArrowRight')
  }
})
