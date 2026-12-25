// Whether commands hold the work: waiting for them to end, or all of them crawling. Holds nobody.

import { fnv, nums, r2 } from './shape'

export const KINDS = 30
/** Shorter ones tell nothing, seconds. */
const SHORT = 5
/** A kind is known after so many. */
const KNOWN = 5
/** Minutes looked back over. */
export const SPAN = 30
/** Half-hours kept: ten days round the clock, under 14 KB. */
const KEPT = 480

/** hash, usual seconds, times seen, share of lengths next to the usual one, minute last seen */
export type Kind = [number, number, number, number, number]
/** minute, times longer than usual, share of agent time in commands, commands; all sessions, by half hour */
export type Mark = [number, number, number, number]
export type Load = { k: Kind[]; log: Mark[] }
/** A command not yet back. `who`: the agent, '' the conversation. */
export type Away = { t: number; kind: number; test: boolean; bg: boolean; who: string }
export type Ran = { t: number; s: number; kind: number; x: number; test: boolean; who: string; bg?: boolean }

export function isLoad(x: unknown): x is Load {
  const o = x as Load
  return typeof x === 'object' && x !== null && Array.isArray(o.k) && o.k.every(q => nums(q, 5)) &&
    Array.isArray(o.log) && o.log.every(q => nums(q, 4))
}

const SHELLS = /^(bash|sh|zsh|python[\d.]*|node|pwsh|powershell)$/
const TEST = /(^|[-_:.])(tests?|spec)($|[-_:.])|^(pytest|unittest|jest|vitest|rspec|ctest|tox|phpunit|playwright|cypress|nextest)$/
const base = (x: string) => x.replace(/^.*[/\\]/, '').replace(/['"]|\.exe$/g, '')
/** Programs that only look at or move files: what they are told of is not what they run. */
const VIEW = /^(ls|cat|grep|rg|find|git|rm|cp|mv|head|tail|sed|awk|wc|diff|less|vim|code|chmod|touch)$/
const ENDLESS = /^(dev|serve|server|start|watch|up|preview|runserver|http\.server)($|[-_:.])/

/** Each command of a line: the program, then its script or subcommands, without paths, options or arguments. */
function names(command: string): string[][] {
  // A here-document is data: its body goes, the rest of its first line and what follows it stay.
  return command.replace(/<<-?[ \t]*(['"]?)([A-Za-z_]\w*)\1([^\n]*)(?:\n[\s\S]*?\n[ \t]*\2(?=\n|$)|[\s\S]*$)/g, '$3').split(/&&|\|\||[;|\n]/).flatMap(part => {
    const all = part.trim().split(/\s+/).filter(x => x !== '')
    while (all.length > 0 && (/^(\w+=|\d+$)/.test(all[0]!) || ['nice', 'time', 'exec', 'env', 'sudo', 'command', 'setsid', 'nohup', 'timeout'].includes(all[0]!))) all.shift()
    const program = base(all[0] ?? '')
    if (program === '' || ['cd', '.', 'source', 'export', 'set', 'echo', 'true', 'mkdir'].includes(program)) return []
    const out = [program]
    for (const word of all.slice(1)) {
      const shell = out.length === 1 && SHELLS.test(program)
      if (word === '-m' || (shell && word.startsWith('-') && word !== '-c')) continue
      if (shell && !word.startsWith('-')) out.push(base(word))
      else if (out.length < 3 && /^[a-z][a-z:-]*$/.test(word)) out.push(word)
      else break
    }
    return [out]
  })
}

/** Program and subcommand or script as a number: the text is not kept. */
export function kindOf(command: string): number | undefined {
  const x = names(command)[0]
  // A wait is as long as it was told to be.
  return x === undefined || ['sleep', 'wait'].includes(x[0]!) || /^\s*timeout\s/.test(command) ? undefined : fnv(x.slice(0, SHELLS.test(x[0]!) ? 2 : 3).join(' '))
}

/** Whether it is named as tests are; `test -f` is not. */
export const isTest = (command: string) => acts(command).some(x => x.some((w, i) => (i > 0 || w !== 'test') && TEST.test(w)))
const acts = (command: string) => names(command).filter(x => !VIEW.test(x[0]!))
/** A server or a watcher: it ends when told to, so nobody waits for it. What is named a test is none, unless it
 * watches; `node server.test.js` is a test. */
export function endless(command: string): boolean {
  if (/(^|\s)--(watch|serve)($|[\s=])|\btail\s+(-\w*f|--follow)/.test(command)) return true
  const all = acts(command)
  return all.some(x => x.some(w => /(^|[-_:])watch($|[-_:.])/.test(w))) ||
    (!isTest(command) && all.some(x => x.slice(1).some(w => ENDLESS.test(w))))
}

/** A command this long is waited for, seconds. */
const LONG = 60
/** Minutes one command runs before it is waited for, and minutes after which a wait is over. */
const NOW = 3
const OVER = 6
export type Wait = 'long' | 'tests'

/** Minutes of the last half hour covered by these `[from, to]`; what overlaps counts once. */
function covered(spans: readonly [number, number][], now: number): number {
  let end = now - SPAN
  let all = 0
  for (const [from, to] of [...spans].sort((a, b) => a[0] - b[0])) {
    all += Math.max(0, to - Math.max(from, end))
    end = Math.max(end, to)
  }
  return all
}
const span = (x: Ran): [number, number] => [x.t - x.s / 60, x.t]

/** Whether one at work waits for commands: one has run a few minutes, or half of the last half hour went in long
 * ones. Of those in the background, only tests and kinds that have ended before: a server never ends. */
export function waits(ran: readonly Ran[], away: Iterable<Away>, kinds: readonly Kind[], now: number): Wait | null {
  const running = [...away].filter(a => (!a.bg || a.test || kinds.some(k => k[0] === a.kind)) && now - a.t >= 1)
  const all = [
    ...ran.filter(x => x.s >= LONG).map(x => ({ at: span(x), test: x.test })),
    ...running.map(a => ({ at: [a.t, now] as [number, number], test: a.test })),
  ]
  const long = running.some(a => now - a.t >= NOW)
  const share = covered(all.map(x => x.at), now)
  if (!long && (share < SPAN / 2 || !all.some(x => now - x.at[1] < OVER))) return null
  return covered(all.filter(x => x.test).map(x => x.at), now) * 2 >= share ? 'tests' : 'long'
}

/** A command against the usual length of its kind; 0 when that is not known or tells nothing. */
export function against(kinds: readonly Kind[], kind: number, s: number): number {
  const k = kinds.find(x => x[0] === kind)
  // Half of them within 3 % of one length: a wait with a ceiling, which hides a slow computer.
  return k === undefined || k[2] < KNOWN || k[3] >= 0.5 ? 0 : s / k[1]
}

/** Moves the usual length towards the median. */
export function teach(kinds: readonly Kind[], kind: number, s: number, now: number): Kind[] {
  const old = kinds.find(x => x[0] === kind)
  const rest = kinds.filter(x => x !== old)
  if (old === undefined) return [...rest.sort((a, b) => b[4] - a[4]).slice(0, KINDS - 1), [kind, r1(s), 1, 0, Math.round(now)]]
  const n = Math.min(old[2] + 1, 20)
  const off = Math.log(s / old[1])
  const near = old[3] + ((Math.abs(off) < 0.03 ? 1 : 0) - old[3]) / n
  const usual = old[1] * Math.exp(Math.sign(off) * Math.min(Math.abs(off), 1 / n))
  return [...rest, [kind, r1(usual), old[2] + 1, r2(near), Math.round(now)]]
}
const r1 = (x: number) => Math.round(x * 10) / 10

type Told = { slow: number; stand: number; of: number }
/** The last half hour; undefined with too little to go by. `stand`: the share of it that commands took. */
export function sum(ran: readonly Ran[], now: number): Told | undefined {
  const late = ran.filter(x => now - x.t < SPAN)
  const told = late.filter(x => x.x > 0).slice(-5)
  if (told.length < 3 || new Set(told.map(x => x.kind)).size < 2) return undefined
  const mid = told.map(x => x.x).sort((a, b) => a - b)
  return { slow: r2(mid[mid.length >> 1]!), stand: r2(covered(late.map(span), now) / SPAN), of: told.length }
}

export const worth = (s: number) => s >= SHORT
/** While commands crawl, crawling is not to be learned as usual. */
export const strained = (x: Told | undefined) => x !== undefined && x.slow >= 2 && x.stand >= 0.6
/** Adds a half hour, averaged with another session's of the same one. */
export function note(log: readonly Mark[], now: number, x: Told): Mark[] {
  const at = Math.floor(now / SPAN) * SPAN
  const old = log.find(q => q[0] === at)
  const of = x.of + (old?.[3] ?? 0)
  const mean = (a: number, b: number) => r2((a * x.of + b * (of - x.of)) / of)
  return [...log.filter(q => q !== old), [at, mean(x.slow, old?.[1] ?? 0), mean(x.stand, old?.[2] ?? 0), of] as Mark]
    .sort((a, b) => a[0] - b[0]).slice(-KEPT)
}
/** Still away at twice the usual length. */
export const stuck = (away: Iterable<Away>, kinds: readonly Kind[], now: number): Ran[] =>
  [...away].map(a => ({ t: now, s: (now - a.t) * 60, kind: a.kind, x: against(kinds, a.kind, (now - a.t) * 60), test: a.test, who: a.who }))
    .filter(x => x.x >= 2)
/** Which background task a notification speaks of, and whether it went well. */
export function ended(text: string): { id: string; ok: boolean } | undefined {
  const id = /<task-id>([\w-]+)<\/task-id>/.exec(text)?.[1]
  return id === undefined ? undefined : { id, ok: /<status>completed<\/status>/.test(text) }
}
