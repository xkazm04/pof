import { makeSave, type HostClient } from '@pof-std/engine-host'
import type { Settings } from './theme.ts'

// The sandbox can have an opaque origin. Use the host's per-game store
// and keep a session best even if no host answers.
export function records(host: HostClient, manifest: {id:string, version:string}, theme: Settings) {
  const {shake, ...rules} = theme.tuning
  const {rearView, ...twist} = theme.twist
  const category = JSON.stringify([rules,twist])
  let available = false
  let best = 0
  let status = 'session'
  return {
    get best() { return best },
    get status() { return status },
    async load() {
      const welcome = await host.hello()
      if (!welcome.ok) return
      host.ready()
      available = welcome.value.stores.includes('host')
      if (!available) return
      const result = await host.saves.get('auto-1')
      if (!result.ok || result.value.v !== 1) return
      const payload = result.value.payload as {category?:string, best?:number}
      if (payload?.category === category && typeof payload.best === 'number' && payload.best > 0) {
        best = payload.best
        status = 'loaded'
      }
    },
    finish(seconds: number) {
      if (!seconds || (best && seconds >= best)) return false
      best = seconds
      if (available) {
        const save = makeSave({ gameId:manifest.id, gameRev:manifest.version, v:1, slot:'auto-1',
          playMs: Math.round(seconds*1000), at: new Date().toISOString(), payload: {category,best} })
        status = 'saving'
        void host.saves.put('host',save).then(r => { status = r.ok ? 'saved' : 'session' })
      }
      return true
    }
  }
}
