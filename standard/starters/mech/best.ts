import { makeSave, type HostClient } from '@pof-std/engine-host'

// The best win of each preset, on this and earlier visits. Fewer is better, and a run is never saved.
export function bests(host: HostClient, manifest: { id: string, version: string }, greeting: ReturnType<HostClient['hello']>) {
  const kept = new Map<string, number>()
  const stored = greeting.then(async reply => {
    if (!reply.ok || !reply.value.stores.includes('host')) return false
    const save = await host.saves.get('auto-1')
    const found = save.ok && save.value.v === 1 ? (save.value.payload as { best?: object } | null)?.best : undefined
    for (const [preset, value] of Object.entries(found ?? {})) {
      if (typeof value === 'number' && value > 0) kept.set(preset, Math.min(value, kept.get(preset) ?? value))
    }
    return true
  })
  async function store() {
    if (!await stored) return false
    const answer = await host.saves.put('host', makeSave({
      gameId: manifest.id, gameRev: manifest.version, slot: 'auto-1', v: 1,
      payload: { best: Object.fromEntries(kept) }, playMs: Math.round(performance.now()), at: new Date().toISOString(),
    }))
    return answer.ok
  }
  return {
    of: (preset: string) => kept.get(preset) ?? 0,
    /** What the result screen says about a finished run. `win` is 0 after a loss. `unsaved` gets the line to say instead when
     *  the store is missing, full or shut and the best will be gone on the next visit. */
    result(preset: string, win: number, say: (best: number) => string, unsaved?: (line: string) => void) {
      const before = kept.get(preset)
      if (win > 0 && (before === undefined || win < before)) {
        kept.set(preset, win)
        void store().then(saved => { if (!saved) unsaved?.('New best, not saved') })
        return 'New best'
      }
      return before === undefined ? '' : 'Best ' + say(before)
    },
  }
}
