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
      can: number // agents that fit, in all sessions together
      goal: number
      used: number // percent, carried to now
      end: number // percent at the reset, going on like this
      sure: number // plus or minus
      left: number // hours to the reset
      full: number // hours until the limit is reached at this rate
      by: 'goal' | 'week' | 'talk' // what sets the number: the goal, a weekly limit, or the conversations alone
    }

export function judge(win: Win | undefined, cal: Cal | undefined, hist: Hist | undefined, now: number, n: number, set: Settings): Verdict {
  if (win === undefined || now >= win.r) return { know: false, why: 'nothing' }
  const spent = win.w !== null && now < win.w.r && win.w.p >= set.week
  const cost = priceOf(cal, win)
  if (cost === null && !spent) return { know: false, why: 'learning' }
  if (now - win.at > OLD && n > 0 && !spent) return { know: false, why: 'old' }
  const goal = spent ? 0 : win.goal < 0 ? set.target : win.goal
  const left = (win.r - now) / 60
  const x = pace({
    ...sight(win), b: cost?.b ?? 0, c: cost?.c ?? 1, m: share(win.H, (now - win.from) / 60, win.m), n, left, goal, top: set.agents,
  })
  const [quiet, points] = win.alone
  const talk = x.can === 0 && !spent && quiet >= 0.5 && x.used + (points / quiet) * left >= goal
  return {
    know: true, can: x.can, goal, used: x.used, end: x.end, sure: spread(hist?.rows ?? [], x.rate * left), left,
    full: x.rate > 0 ? (100 - x.used) / x.rate : Infinity,
    by: talk ? 'talk' : spent || goal < set.target - 0.5 ? 'week' : 'goal',
  }
}

export type Advice = 'more' | 'fewer' | 'fine' | 'unknown'
export const advise = (v: Verdict, n: number): Advice =>
  !v.know ? 'unknown' : n > v.can ? 'fewer' : n < v.can ? 'more' : 'fine'
