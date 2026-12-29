import { expect, test } from 'vitest'

test('Lark keeps walking when the player switches from D to Right Arrow without stopping', async () => {
  const { Adventure } = await import('../../../../standard/starters/crpg/adventure')
  const { bindControls } = await import('../../../../standard/starters/crpg/controls')
  const { Courtyard } = await import('../../../../standard/starters/crpg/courtyard')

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
