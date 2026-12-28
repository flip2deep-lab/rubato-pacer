// What is kept, and how to tell it from something broken. Times are minutes since the epoch.
import type { Open } from './aux'

export const WINDOW = 300
export const WEEK = 7 * 24 * 60
export const HEARTBEAT = 5
export const SILENT = 12
/** A mark not renewed for this long is of a session no longer there: an hour of not being seen. */
export const GONE = SILENT + 60
/** Minutes a mark may be ahead of the clock and still be of now. */
export const AHEAD = 2
/** Minutes another session's queue is believed: a session with one marks every minute. */
export const FRESH = 2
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
  r: number
  from: number // hours are counted from here
  p0: number // percent then
  t: number // hours counted up to
  p: number // highest percent
  at: number // last reading
  m: number
  n: number
  H: number
  A: number
  Ha: number // the hours at the last reading below 100 %
  Aa: number
  seg: Point // where the current stretch began
  s: Sums // the stretches before it
  alone: [number, number] // hours without agents, points spent in them
  goal: number // percent it may take, less for the time on a spent week; below zero: not said yet
  spent?: number // minutes the week was at its stop
  full: number // when it reached 100 %, or 0
  hour: [...Point, number, number] | null // where it stood an hour before the reset, and the prices then
  w: Reading | null
  ws: number
  top: number
  ss: number
  did: [number, number, number, number] // queued, started, turns started, never started
  busy: number // the last minute somebody was at work, or 0
  mode: number // as MODES counts them if it was one all along, or MIXED
  cap: number // minutes at the ceiling alone
  fell?: boolean // opened by a percent that fell inside its window
  wfell?: boolean // the weekly percent fell inside its week
  x?: About
  aux?: Open // what aux.ts gathers
}
/** A model's code, conversations and agents of it at work now, and their hours. */
export type By = [number, number, number, number, number]
/** `plans`: number standing for a list of tasks, open when first seen, fewest since. */
export type About = { by: By[]; stamp: number[]; plans: [number, number, number][]; changed: number; tests?: boolean; waited?: number }
/** The mode changed inside the window, or there was a pause. */
export const MIXED = 3
export const EARLY = 1 // closed before its reset: another account or plan
export const QUIET = 2 // nobody worked in the last hour
export const STALE = 4 // the last reading came over 15 minutes before the reset
export const FELL = 8 // closed early by a percent that fell inside its window: the account is the same
/** reset, used, week %, week points, mode, minutes from 100 % to reset, H, A, most agents, most sessions, marks,
 * goal, forecast error, expected, first percent, queued, started, own turns, never started, minutes watched,
 * age of last reading, minutes at ceiling; then `more` of about.ts */
export type Row = [
  number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number,
  number, number, number, number,
  ...number[],
]
/** week number, windows, sum of used, sum of idle minutes */
export type Week = [number, number, number, number]
export type Hist = { rows: Row[]; weeks: Week[]; resets: [number, number][] }
/** `n` agents running, `still` those waiting or not yet started: the two are its live ones. `e`: the minutes till it
 * is renewed. `c`: agents of the queue asked for and not answered yet. 0.2.0 marks no `still`. */
export type Beat = { t: number; m: number; n: number; still?: number; by?: [number, number, number][]; wait?: number; q?: number; e?: number; c?: number }

export const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
export const nums = (x: unknown, size: number): boolean => Array.isArray(x) && x.length === size && x.every(num)
export const r2 = (x: number) => Math.round(x * 100) / 100
/** A short number standing for a text. */
export function fnv(text: string, h = 2166136261): number {
  for (const c of text) h = Math.imul(h ^ c.codePointAt(0)!, 16777619) >>> 0
  return h
}
const obj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)

export function isWin(x: unknown): x is Win {
  return (
    obj(x) &&
    ['r', 'from', 'p0', 't', 'p', 'at', 'm', 'n', 'H', 'A', 'Ha', 'Aa', 'goal', 'full', 'ws', 'top', 'ss', 'busy', 'mode', 'cap'].every(k => num(x[k])) &&
    nums(x.seg, 4) && nums(x.s, 5) && nums(x.alone, 2) && nums(x.did, 4) &&
    (x.hour === null || nums(x.hour, 6)) &&
    (x.x === undefined || (obj(x.x) && Array.isArray(x.x.by) && x.x.by.every(q => nums(q, 5)) && Array.isArray(x.x.plans) && Array.isArray(x.x.stamp))) &&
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
