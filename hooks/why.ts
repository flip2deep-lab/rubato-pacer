// Why room for an agent is not yet a reason to start one, and why a window ended short. No `$` here.
// Every threshold in this file is chosen by the project.
import { endWith } from './judge'
import type { Known, Verdict } from './judge'
import type { Wait } from './load'
import { EARLY, QUIET, SILENT, STRETCH } from './shape'
import type { Row, Win } from './shape'

/** Minutes before the reset in which a new agent would only read its task. */
export const RAMP = 40
/** Points due before a standing percent, told in whole ones, says anything. */
const DUE = 2
/** A window this many points under its goal is one that ended short. */
const SHORT = 5

export type Hold = 'late' | 'stands' | Wait
/** What speaks against a new agent although one fits: `left` hours, `n` at work, `parked` waiting. */
export function holdBack(left: number, n: number, parked: number): Exclude<Hold, Wait> | null {
  if (left * 60 <= RAMP) return 'late'
  // One alone is no queue.
  return parked >= 2 && parked >= n ? 'stands' : null
}

/** Points over the goal a forecast may lie before an agent is one too many. */
const OVER = 3
/** What to do about agents, how many of them, and what for. `by` with the verdict names the reason: the numbers in it
 * are the verdict's own. */
export type Counsel =
  | { act: 'none'; by: Extract<Verdict, { know: false }>['why'] }
  | { act: 'hold'; by: Known['by'] | 'top' | Hold }
  | { act: 'fewer' | 'more'; count: number; by: Known['by'] }
/** `n` at work now, `top` the ceiling, `hold` what speaks against one more although it fits. */
export function counsel(v: Verdict, n: number, top: number, hold: Hold | null, reached = false): Counsel {
  // A goal reached holds, be the number old or the prices not known.
  if (!v.know) return reached ? { act: 'hold', by: 'goal' } : { act: 'none', by: v.why }
  if (v.by === 'week') return { act: 'hold', by: 'week' }
  // The last one at work is never one too many.
  const full = v.used >= v.goal
  if (n > v.can && n >= 2 && endWith(v, n) > v.goal + OVER) return { act: 'fewer', count: n - Math.max(1, v.can), by: full ? 'goal' : v.by }
  // A goal reached is named before anything else that would hold.
  if (full) return { act: 'hold', by: 'goal' }
  if (n >= v.can && v.can < top) return { act: 'hold', by: v.by }
  if (n >= top) return { act: 'hold', by: 'top' }
  if (hold !== null) return { act: 'hold', by: hold }
  return { act: 'more', count: v.can - n, by: v.by }
}

const clamp = (x: number, low: number, high: number) => Math.min(high, Math.max(low, x))
/** The percent at which to save long work and begin none, and at which to stop who will not end in time: about 50 and
 * 20 minutes before the limit at `rate` points an hour. */
export function steps(rate: number): [number, number] {
  const save = clamp(100 - (rate * 50) / 60, 75, 92)
  return [save, clamp(100 - (rate * 20) / 60, save + 3, 97)]
}
/** From here on a letter would only spend what is left. */
export const SHUT = 97
/** The step the window stands on: 0 none, 1 save, 2 stop, 3 say and start nothing. None while the limit will last. */
export function rung(v: Verdict, n: number): 0 | 1 | 2 | 3 {
  if (!v.know || endWith(v, n) < 100) return 0
  const [save, stop] = steps(v.talk + v.each * n)
  return v.used >= SHUT ? 3 : v.used >= stop ? 2 : v.used >= save ? 1 : 0
}
/** The week is within three points of its stop, or at it: work is to be saved. */
export const isWeekNear = (win: Win, now: number, stop: number) => win.w !== null && now < win.w.r && win.w.p >= stop - 3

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
  short: number
  watched: number // minutes
  cap: number // minutes of the ceiling alone
  quiet: boolean // in its last hour
  agents: number
  top: number
}
/** What the record can say of a window that ended under its goal. Whether there was work to hand out, it cannot. */
export function shortfall(row: Row): Short | undefined {
  const [, used, , , , , , A, top, , marks, goal] = row
  const [watched, , cap] = [row[19], row[20], row[21]]
  if (marks & EARLY || goal <= 0 || goal - used < SHORT) return undefined
  return {
    short: Math.round(goal - used), watched, cap, quiet: (marks & QUIET) !== 0,
    agents: watched > 0 ? Math.round((A * 600) / watched) / 10 : 0, top,
  }
}
