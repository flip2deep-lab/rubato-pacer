// What is kept, and how to tell it from something broken. Times are minutes since the epoch.

export const WINDOW = 300
export const WEEK = 7 * 24 * 60
export const HEARTBEAT = 5
export const SILENT = 12
/** A stretch of work long enough to tell its price. */
export const STRETCH = 15
export const KEEP = 8 * WEEK
export const MAX_WEEKS = 104
export const TARGET = 92
/** What the person may set. */
export type Settings = { target: number; agents: number; week: number }

export type Limit = { kind: string; percentUsed: number; resetsAt?: string }
export type Reading = { r: number; p: number }
export type Mode = 'log' | 'manual' | 'auto'
export const MODES: readonly Mode[] = ['log', 'manual', 'auto']

/** Sums over stretches of work that the prices are found from: hh, ha, aa, hd, ad, each over the stretch's hours. */
export type Sums = [number, number, number, number, number]
/** The record of prices: the last window in it, the price it began with, the sums. */
export type Cal = { r: number; b0: number; s: Sums }
/** minute, percent used, conversation-hours and agent-hours so far */
export type Point = [number, number, number, number]
export type Win = {
  r: number // when it resets
  from: number // hours are counted from here
  p0: number // and the percent was this
  t: number // hours are counted up to here
  p: number // the highest percent seen
  at: number // when a reading last came
  m: number // conversations working
  n: number // agents running
  H: number
  A: number
  Ha: number // the hours at the last reading below 100 %
  Aa: number
  seg: Point // where the current stretch began
  s: Sums // the stretches before it
  alone: [number, number] // hours without agents, points spent in them
  goal: number // the percent it may take; below zero: to be found
  full: number // when it reached 100 %, or 0
  hour: [...Point, number, number] | null // where it stood an hour before the reset, and the prices then
  w: Reading | null // the weekly window
  ws: number // weekly points spent
  top: number // most agents at once
  ss: number // most sessions at once
  did: [number, number, number, number] // agents queued, started from the queue, turns Rubato started, agents queued and never started
  busy: number // the last minute somebody was at work, or 0
  mode: number // as MODES counts them if it was one all along, or MIXED
  cap: number // minutes in which only the ceiling kept more agents from fitting
}
/** The mode changed inside the window, or there was a pause. */
export const MIXED = 3
export const EARLY = 1 // closed before its reset: another account or plan
export const QUIET = 2 // nobody worked in the last hour
export const STALE = 4 // the last reading came over 15 minutes before the reset
/** reset, used, weekly %, weekly points spent, mode, idle minutes, H, A, most agents, most sessions, marks,
 * goal, error of the forecast an hour before, points it expected, percent when first seen,
 * agents queued, started from the queue, turns Rubato started, agents queued and never started,
 * minutes of the window that were watched, age of the last reading at the reset, minutes at the ceiling */
export type Row = [
  number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number,
  number, number, number, number,
]
/** week number, windows, sum of used, sum of idle minutes */
export type Week = [number, number, number, number]
export type Hist = { rows: Row[]; weeks: Week[]; resets: [number, number][] }
export type Beat = { t: number; m: number; n: number }

const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const nums = (x: unknown, size: number): boolean => Array.isArray(x) && x.length === size && x.every(num)
const obj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

export function isWin(x: unknown): x is Win {
  return (
    obj(x) &&
    ['r', 'from', 'p0', 't', 'p', 'at', 'm', 'n', 'H', 'A', 'Ha', 'Aa', 'goal', 'full', 'ws', 'top', 'ss', 'busy', 'mode', 'cap'].every(k => num(x[k])) &&
    nums(x.seg, 4) && nums(x.s, 5) && nums(x.alone, 2) && nums(x.did, 4) &&
    (x.hour === null || nums(x.hour, 6)) &&
    (x.w === null || (obj(x.w) && num(x.w.r) && num(x.w.p)))
  )
}
export function isHist(x: unknown): x is Hist {
  return (
    obj(x) &&
    Array.isArray(x.rows) && x.rows.every(q => Array.isArray(q) && q.length >= 22 && q.every(num)) &&
    Array.isArray(x.weeks) && x.weeks.every(q => nums(q, 4)) &&
    Array.isArray(x.resets) && x.resets.every(q => nums(q, 2))
  )
}
export const isCal = (x: unknown): x is Cal => obj(x) && num(x.r) && num(x.b0) && nums(x.s, 5)
export const isBeat = (x: unknown): x is Beat => obj(x) && num(x.t) && num(x.m) && num(x.n)
