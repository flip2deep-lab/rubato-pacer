// What the files of the stress tests (stress-*.test.ts) share. The world they run in is stress.ts.
//
// The kit ends a file after ten minutes and loses all its results, so the full set is in several files, each well
// under that. A new long test goes where there is room, or into a file of its own.
//
// The quick set runs with all the other tests. The full one: copy the plugin into a folder with `stress-full` in its
// name and run the tests there. A variable of the environment would be plainer, but does not reach the tests.
import { register } from './register'
import { S } from './state'
import { HOUR, windows } from './stress'
import type { Outcome, Plugin, Window, Work } from './stress'

declare const console: { log: (...x: unknown[]) => void }

export const isFull = ((import.meta as unknown as { dir?: string }).dir ?? '').includes('stress-full')
/** The first seed of a run; the others are its multiples. */
export const SEED = 7919
export const LONG = { timeoutMs: 600_000 }

export const plugin = { register, S } as unknown as Plugin
/** One copy of the plugin serves all worlds of a file, so its clock only goes on: each world begins 200 days after the last. */
let clock = Date.UTC(2030, 0, 7, 9)
export const later = () => (clock += 200 * 24 * HOUR)

export const share = (all: readonly Window[], f: (x: Window) => boolean) => all.filter(f).length / all.length
export const percent = (x: number) => `${(100 * x).toFixed(1)}%`

export async function many(runs: number, work: Omit<Work, 'seed'>): Promise<{ all: Window[]; seeds: number[]; outs: Outcome[] }> {
  const seeds = Array.from({ length: runs }, (_, i) => (i + 1) * SEED)
  const outs: Outcome[] = []
  for (const seed of seeds) outs.push(await windows(plugin, { ...work, seed, start: later() }))
  return { all: outs.flatMap(x => x.windows), seeds, outs }
}
/** What the windows came to, said in the full set. */
export function say(name: string, { all, outs }: { all: Window[]; outs: Outcome[] }): void {
  if (!isFull) return
  const ends = all.map(x => x.used).sort((a, b) => a - b)
  const at = (x: number) => ends[Math.min(ends.length - 1, Math.floor(ends.length * x))]!.toFixed(1)
  console.log(`${name}: ${all.length} windows, ${all.filter(x => x.full !== null).length} reached 100 %; ended at ${at(0.05)} / ${at(0.5)} / ${at(0.95)} (5, 50, 95 %); ` +
    `longest wait of a task ${Math.max(...outs.flatMap(x => x.waits)).toFixed(0)} min`)
}

// Every call of the engine the plugin makes, so a new one must be added here.
export const NAMES = ['agent.call', 'agent.limits', 'agent.list', 'clock.now', 'command.register', 'fs.read', 'prompt.submit', 'session.append', 'session.info',
  'session.model', 'session.usage', 'session.version', 'state.get', 'state.set', 'store.delete', 'store.get', 'store.keys', 'store.set', 'tool.call',
  'ui.status', 'ui.toast']
