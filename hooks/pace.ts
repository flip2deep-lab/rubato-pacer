// The arithmetic: how much an hour costs, how many agents fit, what a window may take. No `$` here.
// Percent of the five-hour limit, hours; `b` is an hour of a working conversation, `c` an hour of an agent.
import { EARLY, WEEK } from './shape'
import type { Cal, Reading, Row, Sums, Win } from './shape'

export const ZERO: Sums = [0, 0, 0, 0, 0]
/** Half the weight is gone after six windows with work in them. */
const FADE = 0.5 ** (1 / 6)
/** Weekly points for one five-hour point, until there is a record to take it from. */
const WEEKLY = 0.13
const LEAST = 0.05

/** Takes in a stretch of `t` hours: `h` conversation-hours, `a` agent-hours, `d` points spent. */
export function add(s: Sums, t: number, h: number, a: number, d: number): Sums {
  if (!(t > 0)) return s
  return [s[0] + (h * h) / t, s[1] + (h * a) / t, s[2] + (a * a) / t, s[3] + (h * d) / t, s[4] + (a * d) / t]
}

/** Least squares over the stretches, with a light pull toward the first window's price. */
export function prices({ b0, s }: Cal): { b: number; c: number } {
  const hh = s[0] + 1, ha = s[1], aa = s[2] + 4, hd = s[3] + b0, ad = s[4] + 4 * b0
  const D = hh * aa - ha * ha
  let b = (hd * aa - ad * ha) / D
  let c = (ad * hh - hd * ha) / D
  // One price below zero: it is zero, and the other is found without it.
  if (b < 0) [b, c] = [0, ad / aa]
  else if (c < 0) [b, c] = [hd / hh, 0]
  return { b, c: Math.max(c, LEAST) }
}

/** A window's own plain price per hour, talk and agents alike, once ten points are spent. */
export function plain(win: Win): number | null {
  const hours = win.Ha + win.Aa
  return win.p - win.p0 >= 10 && hours > 0 ? (win.p - win.p0) / hours : null
}

/** The prices to count this window by; null while there is nothing to go on. */
export function priceOf(cal: Cal | undefined, win: Win): { b: number; c: number } | null {
  if (cal !== undefined) return prices(cal)
  const x = plain(win)
  return x === null ? null : { b: x, c: Math.max(x, LEAST) }
}

/** Puts a closed window into the record of prices, once; `first` is its plain price per hour, if it has one. */
export function learn(cal: Cal | undefined, r: number, s: Sums, first: number | null): Cal | undefined {
  if (cal !== undefined && cal.r >= r) return undefined
  if (cal === undefined && first === null) return undefined
  const old = cal?.s ?? ZERO
  return { r, b0: cal?.b0 ?? first!, s: s.map((x, i) => (x + old[i]!) * FADE) as Sums }
}

/** Conversations at work on average, over `t` hours in which they worked `h`; `m` work now.
 * It begins with half an hour of those seen now: begun with one, six of them would be counted as three. */
export const share = (h: number, t: number, m = 1) => (h + 0.5 * Math.max(1, m)) / (t + 0.5)

export type Sight = {
  used: number // percent at the last reading
  p0: number // percent when the hours began to be counted
  h: number // hours up to the last reading
  a: number
  dh: number // and since
  da: number
  b: number
  c: number
  m: number // share of the time a conversation works
  n: number // agents running
  left: number // hours to the reset
  goal: number
  top: number // the ceiling
}
export type Pace = {
  s: number // how much dearer this window is than the prices say
  used: number // carried to now
  rate: number // percent an hour
  can: number // agents that fit
  end: number // percent at the reset, going on like this
}
export function pace(x: Sight): Pace {
  const s = (x.used - x.p0 + 10) / (x.b * x.h + x.c * x.a + 10)
  const used = x.used + s * (x.b * x.dh + x.c * x.da)
  const rate = s * (x.b * x.m + x.c * x.n)
  const room = Math.floor((x.goal - used - s * x.b * x.m * x.left) / (s * x.c * x.left))
  const can = x.left <= 0 ? x.top : used >= x.goal ? 0 : Math.min(x.top, Math.max(0, room))
  return { s, used, rate, can, end: used + rate * Math.max(0, x.left) }
}

/** What came after the last change of account or plan. */
const since = (rows: readonly Row[]) => rows.slice(rows.findLastIndex(x => (x[10] & EARLY) !== 0) + 1)

/** The percent this window may reach, so the weekly limit lasts; `used` is what it has taken already.
 * In `log` nothing was held to its goal, so such a window is no sign of a wish for more. */
export function goal(all: readonly Row[], week: Reading | null, now: number, target: number, stop: number, used = 0, each?: number): number {
  if (week === null || week.r <= now) return target
  if (week.p >= stop) return 0
  const rows = since(all)
  const days = (week.r - now) / 1440
  let aim = target
  if (rows.length > 0 && rows[0]![0] <= now - WEEK) {
    // What seven days would have asked for with every window free to reach the target.
    const asked = rows
      .filter(x => x[0] > now - WEEK)
      .reduce((sum, x) => sum + x[3] * (x[4] > 0 && x[1] >= 0.9 * x[11] ? Math.max(1, target / Math.max(x[11], 10)) : 1), 0)
    if (asked > 0) aim = Math.min(aim, used + (Math.max(0, target - used) * (stop - week.p)) / ((asked * days) / 7))
  }
  const five = rows.reduce((sum, x) => sum + x[1] - x[14], 0)
  const k = each ?? (five >= 50 ? rows.reduce((sum, x) => sum + x[3], 0) / five : WEEKLY)
  if (k > 0) aim = Math.min(aim, used + (stop - week.p) / (k * Math.min(1, (days * 24) / 5)))
  return aim
}

/** Plus or minus how much, for a forecast that expects `f` points more to be spent. */
export function spread(all: readonly Row[], f: number): number {
  const off = since(all).filter(x => x[13] >= 1).map(x => Math.abs(x[12]) / x[13]).sort((a, b) => a - b)
  const q = off.length < 8 ? 0.25 : off[Math.ceil(off.length * 0.8) - 1]!
  return Math.sqrt(0.25 + (q * f) ** 2)
}
