// From what is recorded to a verdict: how many agents fit now, and why. No `$` here.
import { pace, priceOf, share, spread } from './pace'
import type { Cal, Hist, Settings, Win } from './shape'
import { sight } from './journal'

/** A reading older than this, with agents at work, is no ground to hold anybody back. */
const OLD = 15

export type Verdict =
  | { know: false; why: 'nothing' | 'learning' | 'old' }
  | {
      know: true
      can: number // agents that fit, all sessions
      fits: number // the same without the ceiling
      goal: number
      used: number
      talk: number // percent an hour, the conversations
      each: number // and one agent
      end: number // percent at the reset, going on like this
      sure: number
      left: number // hours
      full: number // hours to the limit
      by: 'goal' | 'week' | 'talk' // what sets the number: the goal, the spent week, or the conversations alone
      unpriced?: true // on a spent week with no prices yet: `talk`, `each` and `end` are made up, and are not recorded
    }

/** The weekly limit is at its stop. */
const isSpent = (win: Win, now: number, set: Settings) => win.w !== null && now < win.w.r && win.w.p >= set.week
/** The percent a window may take: the setting. The week lowers nothing; at its stop nobody new begins. */
export const goalOf = (win: Win, now: number, set: Settings) => (isSpent(win, now, set) ? 0 : set.target)

/** The goal a closed window is held against: the setting, for the share of its time the week was below its stop.
 * `old` is the same window at the look before, or nothing at the first. A reset of the week cuts the stretch between
 * two looks to the minute; if else one look was below the stop and the other at it, half the stretch counts, for the
 * moment is not known. A sleeping computer is no exception, for the window goes on; what was before the first look
 * is not counted. */
export function aim(win: Win, old: Win | undefined, set: Settings): Win {
  if (old === undefined || win.t <= win.from) return { ...win, spent: 0, goal: goalOf(win, win.t, set) }
  const [was, is] = [isSpent(old, old.t, set), isSpent(win, win.t, set)]
  const cut = old.w !== null && old.w.r > old.t && old.w.r <= win.t ? old.w.r : null
  const at = cut === null ? ((+was + +is) / 2) * (win.t - old.t) : +was * (cut - old.t) + (+is / 2) * (win.t - cut)
  // 0.2.0 kept no such minutes: until now it was as it was last seen.
  const spent = (old.spent ?? (was ? old.t - old.from : 0)) + at
  return { ...win, spent, goal: set.target * Math.max(0, 1 - spent / (win.t - win.from)) }
}

export function judge(win: Win | undefined, cal: Cal | undefined, hist: Hist | undefined, now: number, n: number, set: Settings): Verdict {
  if (win === undefined || now >= win.r) return { know: false, why: 'nothing' }
  const spent = isSpent(win, now, set)
  const cost = priceOf(cal, win)
  if (cost === null && !spent) return { know: false, why: 'learning' }
  if (now - win.at > OLD && n > 0 && !spent) return { know: false, why: 'old' }
  const goal = goalOf(win, now, set)
  const left = (win.r - now) / 60
  const x = pace({
    ...sight(win), b: cost?.b ?? 0, c: cost?.c ?? 1, m: share(win.H, (now - win.from) / 60, win.m), n, left, goal, top: set.agents,
  })
  const [quiet, points] = win.alone
  const talk = x.can === 0 && !spent && quiet >= 0.5 && x.used + (points / quiet) * left >= goal &&
    // And only if the forecast says the same: it is by the price of talk, not by these hours.
    x.used + x.talk * left >= goal
  return {
    know: true, can: x.can, fits: x.fits, goal, used: x.used, talk: x.talk, each: x.each, end: x.end, sure: spread(hist?.rows ?? [], x.rate * left), left,
    full: x.rate > 0 ? (100 - x.used) / x.rate : Infinity,
    by: talk ? 'talk' : spent ? 'week' : 'goal',
    ...(cost === null && { unpriced: true as const }),
  }
}

export type Known = Extract<Verdict, { know: true }>
/** The forecast with `n` agents, which may be an average. */
export const endWith = (v: Known, n: number) => v.used + (v.talk + v.each * n) * v.left

/** Places for new agents beyond the `n` at work, those that `wait` and those `coming`. A percent only rises until its
 * reset: once at the goal there is no place, be the number old or the prices not known. Else, not knowing, only the
 * ceiling and the week hold. */
export function room(v: Verdict, win: Win | undefined, now: number, n: number, wait: number, coming: number, set: Settings): number {
  const full = win !== undefined && now < win.r && win.p >= goalOf(win, now, set)
  const can = v.know ? v.can : full ? 0 : Infinity
  return Math.min(can - n, set.agents - n - wait) - coming
}

/** Minutes a task may wait from the minute it was `queued`: to the reset and an hour beyond, for the room may come with
 * it. Not from the current minute: the reset comes nearer as the task waits, and it would be gone before it. A spent
 * week frees nothing at that reset. `reset` is null while no window is known. */
export const patience = (reset: number | null, queued: number, isWeekSpent: boolean) =>
  isWeekSpent ? 60 : Math.min(360, reset === null ? Infinity : Math.max(0, reset - queued) + 60)
