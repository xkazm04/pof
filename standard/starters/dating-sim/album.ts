import { connectHost, makeSave } from '@pof-std/engine-host'
import manifest from './game.poof.json'

// A copy gets a new manifest id. Only remember ending IDs, never a walk or story text.
const host = connectHost(window.parent, { gameId: manifest.id, engineVersion: '0.1.0' })
const slot = 'manual-1'
const found = new Set<string>()
const opened = performance.now()
const connected = host.hello()

const available = connected.then(async hello => {
  if (!hello.ok || !hello.value.stores.includes('host')) return false
  const list = await host.saves.list('host')
  if (!list.ok) return false
  if (list.value.some(save => save.slot === slot)) {
    const read = await host.saves.get(slot)
    if (!read.ok) return false
    const saved = read.value.payload as { endings?: unknown }
    if (!Array.isArray(saved?.endings)) return false
    for (const id of saved.endings) if (typeof id === 'string') found.add(id)
  }
  return true
})

export function ready() {
  void connected.then(reply => { if (reply.ok) host.ready() })
}

export const discovered = (id: string) => found.has(id)

export async function collect(id: string) {
  if (discovered(id)) return
  found.add(id)
  if (await available) {
    await host.saves.put('host', makeSave({
      gameId: manifest.id, gameRev: manifest.version, slot, v: 1,
      payload: { endings: Array.from(found) },
      playMs: Math.round(performance.now() - opened), at: new Date().toISOString(),
    }))
  }
}
