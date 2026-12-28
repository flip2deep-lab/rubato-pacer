// Whether those at work wait for commands to end. Holds nobody.

import { fnv, nums } from './shape'

export const KINDS = 30
/** Shorter ones tell nothing, seconds. */
const SHORT = 5
/** Minutes looked back over. */
export const SPAN = 30

/** Hash of a kind that has ended, what 0.2.0 reads (seconds, times seen, share), minute last seen. */
export type Kind = [number, number, number, number, number]
/** `log` is empty: 0.2.0 kept its half hours there and refuses a record without it. */
export type Load = { k: Kind[]; log: unknown }
/** A command not yet back. `who`: the agent, '' the conversation. */
/** `told`: seconds, of a command that is only sleeps. */
export type Away = { t: number; kind: number; test: boolean; bg: boolean; who: string; told?: number }
export type Ran = { t: number; s: number; kind: number; test: boolean; who: string; bg?: boolean }

export function isLoad(x: unknown): x is Load {
  const o = x as Load
  return typeof x === 'object' && x !== null && Array.isArray(o.k) && o.k.every(q => nums(q, 5))
}

const SHELLS = /^(bash|sh|zsh|python[\d.]*|node|pwsh|powershell)$/
const TEST = /(^|[-_:.])(tests?|spec)($|[-_:.])|^(pytest|unittest|jest|vitest|rspec|ctest|tox|phpunit|playwright|cypress|nextest)$/
const base = (x: string) => x.replace(/^.*[/\\]/, '').replace(/['"]|\.exe$/g, '')
/** Programs that only look at or move files: what they are told of is not what they run. */
const VIEW = /^(ls|cat|grep|rg|find|git|rm|cp|mv|head|tail|sed|awk|wc|diff|less|vim|code|chmod|touch)$/
const ENDLESS = /^(dev|serve|server|start|watch|up|preview|runserver|http\.server)($|[-_:.])/
/** Runners whose flags may stand before what they run; a flag listed here takes the next word as its value. */
const MVN = /^(-f|-pl|-P|-s|-T|--file|--projects|--activate-profiles|--settings|--threads)$/
const RUNNERS = new Map([
  ['npm', /^(-w|-C|--workspace|--prefix)$/], ['yarn', /^--cwd$/], ['pnpm', /^(-F|-C|--filter|--dir)$/], ['bun', /^(--cwd|--filter)$/],
  ['make', /^(-C|-f|-I|-o|-W|--directory|--file)$/], ['mvn', MVN], ['mvnw', MVN],
])
/** The goal by which these run tests, though it is no name of a test. */
const CHECK = new Map([['make', 'check'], ['mvn', 'verify'], ['mvnw', 'verify']])
const WRAPPERS = ['nice', 'time', 'exec', 'env', 'sudo', 'command', 'setsid', 'nohup', 'timeout']

/** The words of each command of a line, from the program on. */
function parts(command: string): string[][] {
  // A here-document is data: its body goes, the rest of its first line and what follows it stay. `<<<` is none.
  return command.replace(/(?<!<)<<(?!<)-?[ \t]*(['"]?)([A-Za-z_]\w*)\1([^\n]*)(?:\n[\s\S]*?\n[ \t]*\2(?=\n|$)|[\s\S]*$)/g, '$3').split(/&&|\|\||[;|\n]/).map(part => {
    const all = part.trim().split(/\s+/).filter(x => x !== '')
    while (all.length > 0 && (/^(\w+=|\d+$)/.test(all[0]!) || WRAPPERS.includes(all[0]!))) all.shift()
    return all
  })
}

/** Each command of a line: the program, then its script or subcommands, without paths, options or arguments. */
function names(command: string): string[][] {
  return parts(command).flatMap(all => {
    const program = base(all[0] ?? '')
    if (program === '' || ['cd', '.', 'source', 'export', 'set', 'echo', 'true', 'mkdir'].includes(program)) return []
    const out = [program]
    const flags = RUNNERS.get(program)
    let value = false
    for (const word of all.slice(1)) {
      if (flags) {
        if (value || /^\d+$|^\w+=/.test(word)) { value = false; continue }
        if (word === '--') break
        if (word.startsWith('-')) { value = flags.test(word); continue }
      }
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
export const isTest = (command: string) =>
  acts(command).some(x => x.some((w, i) => ((i > 0 || w !== 'test') && TEST.test(w)) || (i > 0 && CHECK.get(x[0]!) === w)))
const acts = (command: string) => names(command).filter(x => !VIEW.test(x[0]!))
/** A server or a watcher: it ends when told to, so nobody waits for it. What is named a test is none, unless it
 * watches; `node server.test.js` is a test. */
export function endless(command: string): boolean {
  if (/(^|\s)--(watch|serve)($|[\s=])|\btsc\s(.*\s)?-w($|\s)|\btail\s+(-\w*f|--follow)/.test(command)) return true
  const all = acts(command)
  // A script file named as a test of watching is a test.
  return all.some(x => x.some(w => /(^|[-_:])watch($|[-_:.])/.test(w) && !/(watch[-_.](tests?|spec)|(tests?|spec)[-_.]watch)\.\w+$/.test(w))) ||
    (!isTest(command) && all.some(x => x.slice(1).some(w => ENDLESS.test(w))))
}

/** A command this long is waited for, seconds. */
const LONG = 60
const UNIT: Record<string, number> = { s: 1, m: 60, h: 3600, d: 86400 }
/** Seconds a line was told to sleep, if nothing but sleeping and looking is in it, else 0. */
export function slept(command: string): number {
  if (acts(command).some(x => x[0] !== 'sleep')) return 0
  let all = 0
  for (const [program, ...args] of parts(command)) {
    if (base(program ?? '') !== 'sleep') continue
    for (const arg of args) {
      const [, n, unit = 's'] = /^(\d+(?:\.\d+)?)([smhd])?$/.exec(arg) ?? []
      if (n === undefined) break
      all += Number(n) * UNIT[unit]!
    }
  }
  return all
}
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
 * ones. Of those in the background, only tests, long sleeps and kinds that have ended before: a server never ends. */
export function waits(ran: readonly Ran[], away: Iterable<Away>, kinds: readonly Kind[], now: number): Wait | null {
  const running = [...away].filter(a => (!a.bg || a.test || (a.told ?? 0) >= LONG || kinds.some(k => k[0] === a.kind)) && now - a.t >= 1)
  const all = [
    ...ran.filter(x => x.s >= LONG).map(x => ({ at: span(x), test: x.test })),
    ...running.map(a => ({ at: [a.t, now] as [number, number], test: a.test })),
  ]
  const long = running.some(a => now - a.t >= NOW)
  const share = covered(all.map(x => x.at), now)
  if (!long && (share < SPAN / 2 || !all.some(x => now - x.at[1] < OVER))) return null
  return covered(all.filter(x => x.test).map(x => x.at), now) * 2 >= share ? 'tests' : 'long'
}

/** Minutes an agent's command left in the background is waited for when no end of it is told: a minute over what it
 * was told to sleep; else twice what its kind took before, not under ten minutes; else half an hour. Chosen by the
 * project. */
export function life(told: number, kind: number, kinds: readonly Kind[]): number {
  const usual = kinds.find(x => x[0] === kind)?.[1]
  return told > 0 ? told / 60 + 1 : usual === undefined ? SPAN : Math.min(360, Math.max(10, usual / 30))
}

export const worth = (s: number) => s >= SHORT
/** Remembers that this kind ends; the kinds seen last are kept. */
export function met(kinds: readonly Kind[], kind: number, s: number, now: number): Kind[] {
  const old = kinds.find(x => x[0] === kind)
  const rest = kinds.filter(x => x !== old).sort((a, b) => b[4] - a[4]).slice(0, KINDS - 1)
  const [, usual, times, near] = old ?? [kind, Math.round(s * 10) / 10, 1, 0]
  return [...rest, [kind, usual, times, near, Math.round(now)]]
}
/** Which background task a notification speaks of, and whether it went well. */
export function ended(text: string): { id: string; ok: boolean } | undefined {
  const id = /<task-id>([\w-]+)<\/task-id>/.exec(text)?.[1]
  return id === undefined ? undefined : { id, ok: /<status>completed<\/status>/.test(text) }
}
