// Why room for an agent is not yet a reason to start one, and why a window ended short. No `$` here.
// Every threshold in this file is chosen by the project.
import { SPAN, strained } from './load'
import type { Mark } from './load'
import { EARLY, QUIET, SILENT, STRETCH, WINDOW } from './shape'
import type { Row, Win } from './shape'

/** Minutes before the reset in which a new agent would only read its task. */
export const RAMP = 40
/** Points that should have come before a percent that stands still says anything: it is told in whole ones. */
const DUE = 2
/** A window this many points under its goal is one that ended short. */
const SHORT = 5

export type Hold = 'late' | 'slow' | 'stands'
/** What speaks against a new agent although one fits: `left` hours, `n` at work, `parked` waiting. */
export function holdBack(left: number, n: number, parked: number, crawl: boolean): Hold | null {
  if (left * 60 <= RAMP) return 'late'
  if (crawl) return 'slow'
  // One alone is no queue.
  return parked >= 2 && parked >= n ? 'stands' : null
}

/** Whether commands crawl with agents standing in them, by the record: it begins as `strained` says, and lasts
 * until they are under 1.5 times their usual length or under half of the agents stand. */
export function crawling(log: readonly Mark[] | undefined, now: number): boolean {
  let on = false
  let at = -Infinity
  for (const [t, slow, stand, of] of log ?? []) {
    // After a gap, what went before says nothing.
    if (t - at >= 2 * SPAN) on = false
    if (strained({ slow, stand, of })) on = true
    else if (slow < 1.5 || stand < 0.5) on = false
    at = t
  }
  return on && now - at < 2 * SPAN
}

/** The percent standing still under agents at work: since when, last seen when, the fewest of them. */
export type Flat = { r: number; p: number; since: number; t: number; n: number }
export function flat(old: Flat | undefined, win: Win | undefined, n: number, now: number): Flat | undefined {
  if (win === undefined || n === 0 || win.p >= 100 || now >= win.r) return undefined
  return old !== undefined && old.r === win.r && old.p === win.p && now - old.t <= SILENT
    ? { ...old, t: now, n: Math.min(old.n, n) }
    : { r: win.r, p: win.p, since: now, t: now, n }
}

/** Minutes the percent has stood although it should have moved, or 0; `c`: percent an agent-hour costs. */
export function hung(f: Flat | undefined, c: number | null, now: number): number {
  if (f === undefined || c === null) return 0
  const still = now - f.since
  return still >= STRETCH && (c * f.n * still) / 60 >= DUE ? Math.round(still) : 0
}

export type Short = {
  short: number // points under the goal
  watched: number // minutes
  cap: number // minutes in which only the ceiling kept more agents out
  crawled: number // half hours of commands that crawled
  quiet: boolean // nobody at work in the last hour
  agents: number // at work on average, while watched
  top: number // the most at once
}
/** What the record can say of a window that ended under its goal. Whether there was work to hand out, it cannot. */
export function shortfall(row: Row, log: readonly Mark[] | undefined): Short | undefined {
  const [r, used, , , , , , A, top, , marks, goal] = row
  const [watched, , cap] = [row[19], row[20], row[21]]
  if (marks & EARLY || goal <= 0 || goal - used < SHORT) return undefined
  const crawled = (log ?? []).filter(x => x[0] >= r - WINDOW && x[0] < r && strained({ slow: x[1], stand: x[2], of: x[3] })).length
  return {
    short: Math.round(goal - used), watched, cap, crawled, quiet: (marks & QUIET) !== 0,
    agents: watched > 0 ? Math.round((A * 600) / watched) / 10 : 0, top,
  }
}
