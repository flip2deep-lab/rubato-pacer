// Whether this computer keeps up: commands against their own usual length, and how long agents stand in them.
// Recorded only: nothing is held back by it until the record shows it can be trusted.

/** Kinds of command remembered. */
export const KINDS = 30
/** Shorter ones tell nothing, seconds. */
const SHORT = 5
/** A kind is known after so many. */
const KNOWN = 5
/** Minutes looked back over. */
export const SPAN = 30
/** Half-hours kept: two weeks of round-the-clock work take less than 7 KB. */
const KEPT = 320

/** hash, usual seconds, times seen, share of lengths next to the usual one, minute last seen */
export type Kind = [number, number, number, number, number]
/** minute, how many times longer than usual, share of agent time spent in commands */
export type Mark = [number, number, number]
export type Load = { k: Kind[]; log: Mark[] }
/** minute it ended, seconds, kind, how many times its usual length (0: not known) and whether an agent ran it */
export type Ran = { t: number; s: number; kind: number; x: number; agent: boolean }

const nums = (x: unknown, size: number) =>
  Array.isArray(x) && x.length === size && x.every(q => typeof q === 'number' && Number.isFinite(q))
export function isLoad(x: unknown): x is Load {
  const o = x as Load
  return typeof x === 'object' && x !== null && Array.isArray(o.k) && o.k.every(q => nums(q, 5)) &&
    Array.isArray(o.log) && o.log.every(q => nums(q, 3))
}

/** Program and subcommand, no paths and no arguments, as a number: the text itself is not kept. */
export function kindOf(command: string): number | undefined {
  for (const part of command.split(/&&|\|\||[;|\n]/)) {
    const all = part.trim().split(/\s+/).filter(x => x !== '')
    while (all.length > 0 && (/^\w+=/.test(all[0]!) || ['nice', 'time', 'exec', 'env', 'sudo', 'command'].includes(all[0]!))) all.shift()
    const program = all[0]?.replace(/^.*[/\\]/, '').replace(/['"]/g, '')
    if (!program || ['cd', '.', 'source', 'export', 'set', 'echo', 'true', 'mkdir'].includes(program)) continue
    // A wait is as long as it was told to be.
    if (['sleep', 'wait', 'timeout'].includes(program)) return undefined
    const sub = all[1] !== undefined && /^[a-z][a-z:-]*$/.test(all[1]) ? all[1] : ''
    let h = 2166136261
    for (const c of `${program} ${sub}`) h = Math.imul(h ^ c.codePointAt(0)!, 16777619) >>> 0
    return h
  }
  return undefined
}

/** A command against the usual length of its kind; 0 when that is not known or tells nothing. */
export function against(kinds: readonly Kind[], kind: number, s: number): number {
  const k = kinds.find(x => x[0] === kind)
  // Half of them within 3 % of one length: a wait with a ceiling, which hides a slow computer.
  return k === undefined || k[2] < KNOWN || k[3] >= 0.5 ? 0 : s / k[1]
}

/** Moves the usual length towards the median, by less the more is known, never to a standstill. */
export function teach(kinds: readonly Kind[], kind: number, s: number, now: number): Kind[] {
  const old = kinds.find(x => x[0] === kind)
  const rest = kinds.filter(x => x !== old)
  if (old === undefined) return [...rest.sort((a, b) => b[4] - a[4]).slice(0, KINDS - 1), [kind, r1(s), 1, 0, Math.round(now)]]
  const n = Math.min(old[2] + 1, 20)
  const off = Math.log(s / old[1])
  const near = old[3] + ((Math.abs(off) < 0.03 ? 1 : 0) - old[3]) / n
  const usual = old[1] * Math.exp(Math.sign(off) * Math.min(Math.abs(off), 1 / n))
  return [...rest, [kind, r1(usual), old[2] + 1, Math.round(near * 100) / 100, Math.round(now)]]
}
const r1 = (x: number) => Math.round(x * 10) / 10

/** The last half hour in two numbers; undefined while there is too little to go by. `agents`: hours they worked in it. */
export function sum(ran: readonly Ran[], now: number, agents: number): { slow: number; stand: number } | undefined {
  const late = ran.filter(x => now - x.t < SPAN)
  const told = late.filter(x => x.x > 0).slice(-5)
  if (told.length < 3 || new Set(told.map(x => x.kind)).size < 2 || agents <= 0) return undefined
  const mid = told.map(x => x.x).sort((a, b) => a - b)
  // Only the part of a command that lies within the half hour.
  const stood = late.filter(x => x.agent).reduce((s, x) => s + Math.min(x.s / 60, x.t - (now - SPAN)), 0) / 60
  return { slow: Math.round(mid[mid.length >> 1]! * 100) / 100, stand: Math.min(1, Math.round((stood / agents) * 100) / 100) }
}

export const worth = (s: number) => s >= SHORT
/** While commands crawl, crawling is not to be learned as usual. */
export const strained = (x: { slow: number; stand: number } | undefined) => x !== undefined && x.slow >= 2 && x.stand >= 0.6
export const note = (log: readonly Mark[], now: number, x: { slow: number; stand: number }): Mark[] =>
  [...log.filter(q => q[0] < now), [Math.round(now), x.slow, x.stand] as Mark].slice(-KEPT)
