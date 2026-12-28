// The arithmetic: how much an hour costs, how many agents fit. No `$` here.
// Percent of the five-hour limit, hours; `b` is an hour of a working conversation, `c` an hour of an agent.
import { EARLY, FELL, WINDOW } from './shape'
import type { Cal, Reading, Row, Sums, Win } from './shape'

export const ZERO: Sums = [0, 0, 0, 0, 0]
/** Half the weight is gone after six windows with work in them. */
const FADE = 0.5 ** (1 / 6)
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
  used: number
  p0: number // percent when hours began
  h: number // hours to the last reading
  a: number
  dh: number
  da: number
  b: number
  c: number
  m: number // share of the time a conversation works
  n: number
  left: number // hours
  goal: number
  top: number
}
export type Pace = {
  s: number // how much dearer this window is than the prices say
  used: number
  talk: number // per hour, the conversations
  each: number // per hour, one agent
  rate: number // per hour, all
  fits: number // agents, were there no ceiling
  can: number
  end: number
}
export function pace(x: Sight): Pace {
  const s = (x.used - x.p0 + 10) / (x.b * x.h + x.c * x.a + 10)
  const used = Math.min(100, x.used + s * (x.b * x.dh + x.c * x.da))
  const [talk, each] = [s * x.b * x.m, s * x.c]
  const rate = talk + each * x.n
  const fits = x.left <= 0 ? Infinity : used >= x.goal ? 0 : Math.max(0, Math.floor((x.goal - used - talk * x.left) / (each * x.left)))
  return { s, used, talk, each, rate, fits, can: Math.min(x.top, fits), end: used + rate * Math.max(0, x.left) }
}

/** Since the account or plan last changed. */
const since = (rows: readonly Row[]) => rows.slice(rows.findLastIndex(x => (x[10] & (EARLY | FELL)) === EARLY) + 1)

/** Plus or minus how much, for a forecast that expects `f` points more to be spent. */
export function spread(all: readonly Row[], f: number): number {
  const off = since(all).filter(x => x[13] >= 1).map(x => Math.abs(x[12]) / x[13]).sort((a, b) => a - b)
  const q = off.length < 8 ? 0.25 : off[Math.ceil(off.length * 0.8) - 1]!
  return Math.sqrt(0.25 + (q * f) ** 2)
}

/** Hours of the calendar the pace of the week is taken from, and how few watched say nothing. */
const DAY = 24
const LITTLE = 5
/** Points of the week an hour of the calendar, over the last 24 hours of the record with this window's own: the
 * nights are in it. Null while little was watched. */
export function weekPace(all: readonly Row[], win: Win): number | null {
  const parts = [
    ...since(all).map(x => [x[0] - WINDOW, Math.min(x[0], win.t), x[19] / 60, x[3]] as const),
    [win.from, win.t, (win.t - win.from) / 60, win.ws] as const,
  ]
  const start = win.t - DAY * 60
  let [hours, points, first] = [0, 0, win.t]
  for (const [from, to, watched, spent] of parts) {
    first = Math.min(first, from)
    if (to <= start) continue
    const share = to > from ? Math.min(1, (to - Math.max(from, start)) / (to - from)) : 1
    hours += watched * share
    points += spent * share
  }
  return hours < LITTLE ? null : points / Math.min(DAY, (win.t - first) / 60)
}
/** The minute the week comes to its stop at this pace, or null: not before its reset, there already, or not known. */
export function weekEnd(rate: number | null, week: Reading | null, now: number, stop: number): number | null {
  if (rate === null || rate <= 0 || week === null || now >= week.r || week.p >= stop) return null
  const end = now + ((stop - week.p) / rate) * 60
  return end < week.r ? end : null
}
