// What a window was worked with, all numbers. No `$` here.
import type { Mark } from './load'
import type { Crew } from './journal'
import type { About, By, Win } from './shape'
import { r2 } from './shape'
import { heldBy } from './why'

const NAMED = 3
const OTHER = 90000
const FAMILIES = ['opus', 'sonnet', 'haiku', 'fable']
const SYSTEMS = ['macos', 'windows', 'wsl', 'linux']

/** Family * 10000 + major * 100 + minor; 0: not recorded. An unknown name is not kept. */
export function codeOf(model: string | undefined): number {
  if (!model) return 0
  const m = /(opus|sonnet|haiku|fable)(?:-(\d{1,2})(?!\d))?(?:-(\d{1,2})(?!\d))?/.exec(model)
  return m === null ? OTHER : (FAMILIES.indexOf(m[1]!) + 1) * 10000 + Number(m[2] ?? 0) * 100 + Number(m[3] ?? 0)
}
export function versionOf(version: string | undefined): number {
  const m = /^(\d+)\.(\d+)\.(\d+)/.exec(version ?? '')
  return m === null ? 0 : Number(m[1]) * 1e6 + Number(m[2]) * 1e3 + Number(m[3])
}
export const systemOf = (platform: string | undefined) => SYSTEMS.indexOf(platform ?? '') + 1

/** One entry a model. */
export function tally(all: readonly (readonly [number, number, number])[]): [number, number, number][] {
  const sums = new Map<number, [number, number, number]>()
  for (const [code, m, n] of all) {
    const x = sums.get(code) ?? [code, 0, 0]
    sums.set(code, [code, x[1] + m, x[2] + n])
  }
  return [...sums.values()]
}

export function seen(old: About | undefined, crew: Crew): About {
  const by: By[] = (old?.by ?? []).map(x => [x[0], 0, 0, x[3], x[4]])
  for (const [code, m, n] of crew.by ?? []) {
    const x = by.find(q => q[0] === code)
    if (x === undefined) by.push([code, m, n, 0, 0])
    else [x[1], x[2]] = [m, n]
  }
  // -1: mixed.
  const stamp = (crew.stamp ?? []).map((x, i) => {
    const was = old?.stamp[i] ?? 0
    return was === 0 || was === x ? x : x === 0 ? was : -1
  })
  let [plans, changed] = [old?.plans ?? [], old?.changed ?? 0]
  const p = crew.plan
  if (p?.changed) changed = 1
  else if (p !== undefined) {
    const x = plans.find(q => q[0] === p.hash) ?? [p.hash, p.open, p.open]
    plans = [...plans.filter(q => q[0] !== p.hash), [p.hash, x[1], Math.min(x[2], p.open)]]
  }
  return { by, stamp: stamp.length > 0 ? stamp : (old?.stamp ?? []), plans, changed, tests: crew.wait === 'tests', waited: old?.waited }
}

/** Hours by those at work since the last look. */
export const counted = (x: About, h: number): About => ({
  ...x, by: x.by.map(q => [q[0], q[1], q[2], q[3] + q[1] * h, q[4] + q[2] * h]),
  waited: x.tests ? (x.waited ?? 0) + h * 60 : x.waited,
})

/** `Opus 5.6` from 10506; empty for no model, or one with an unknown name. */
export function nameOf(code: number): string {
  const family = FAMILIES[Math.floor(code / 10000) - 1]
  const [major, minor] = [Math.floor(code / 100) % 100, code % 100]
  const version = major === 0 ? '' : minor === 0 ? ` ${major}` : ` ${major}.${minor}`
  return family === undefined ? '' : family[0]!.toUpperCase() + family.slice(1) + version
}

/** A row's tail: versions of Rubato and Claude Code, system, open tasks (1/0), tasks closed, minutes the computer
 * held, minutes there is to tell by (-1: not known), then model, conversation-hours, agent-hours, and, where tests held all
 * the work, those minutes. */
export function more(win: Win, log: readonly Mark[] | undefined): number[] {
  const x = win.x
  if (x === undefined) return []
  const hours = tally(x.by.map(q => [q[0], q[3], q[4]]))
  // What sessions of an older version counted has no model.
  const [h, a] = [win.H, win.A].map((all, i) => Math.max(0, all - hours.reduce((s, q) => s + q[i + 1]!, 0)))
  let all = tally([...hours, [0, h!, a!]]).filter(q => r2(q[1] + q[2]) > 0).sort((p, q) => q[1] + q[2] - p[1] - p[2])
  // Hours of no recorded model stay so; the named ones over the number join the rest.
  const known = all.filter(q => q[0] !== 0)
  if (known.length > NAMED + 1) {
    const named = known.filter(q => q[0] !== OTHER).slice(0, NAMED)
    const rest = tally(known.filter(q => !named.includes(q)).map(q => [OTHER, q[1], q[2]]))
    all = [...named, ...rest, ...all.filter(q => q[0] === 0)]
  }
  const [open, closed] = x.plans.length === 0 ? [-1, -1] : [x.plans.some(p => p[1] > 0) ? 1 : 0, x.plans.reduce((s, p) => s + p[1] - p[2], 0)]
  return [
    x.stamp[0] ?? 0, x.stamp[1] ?? 0, x.stamp[2] ?? 0, open, x.changed ? -1 : closed, ...heldBy(log, win.r),
    ...all.flatMap(q => [q[0], r2(q[1]), r2(q[2])]),
    // Last and alone, so that rows with triples only still read.
    ...(Math.round(x.waited ?? 0) > 0 ? [Math.round(x.waited!)] : []),
  ]
}
