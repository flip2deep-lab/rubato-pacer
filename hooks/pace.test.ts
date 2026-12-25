import { describe, expect, test } from 'claude-code/testing'
import { EARLY, WEEK } from './shape'
import type { Row, Sums } from './shape'
import { ZERO, add, goal, learn, pace, prices, share, spread } from './pace'

const near = (x: number, digits = 3) => Math.round(x * 10 ** digits) / 10 ** digits
const T = 30_000_000

describe('prices of an hour of talk and an hour of an agent', () => {
  // conversations, agents, hours, points spent
  const from = (...parts: [number, number, number, number][]) =>
    prices({ r: 0, b0: 8, s: parts.reduce<Sums>((s, [m, n, t, d]) => add(s, t, m * t, n * t, d), ZERO) })
  const is = (got: { b: number; c: number }, b: number, c: number) => {
    expect(near(got.b)).toBe(b)
    expect(near(got.c)).toBe(c)
  }
  test('two and more crews tell them apart', () => is(from([1, 0, 1, 10], [1, 2, 1, 24], [1, 5, 1, 45]), 8.867, 7.361))
  test('a conversation that waits counts too', () => is(from([1, 2, 0.5, 12], [0, 3, 0.5, 11]), 8.203, 7.695))
  test('no agents: their price stays as it was', () => is(from([1, 0, 2, 24]), 10.667, 8))
  test('one crew all along: the sum is right', () => is(from([1, 3, 2, 62]), 7.733, 7.8))
  test('nothing yet', () => is(from(), 8, 8))
  test('a price below zero is refused and the other found anew', () => is(from([1, 2, 5, 40], [1, 5, 5, 160]), 0, 6.121))
  test('an empty stretch adds nothing', () => expect(add(ZERO, 0, 1, 1, 5)).toEqual(ZERO))
})

describe('what a closed window teaches', () => {
  test('the first one gives the plain price; every later one halves the old in six', () => {
    let cal = learn(undefined, 1, [1, 1, 1, 1, 1], 9)!
    expect(cal.b0).toBe(9)
    for (let r = 2; r <= 7; r++) cal = learn(cal, r, ZERO, 3)!
    expect(cal.b0).toBe(9)
    expect(near(cal.s[0])).toBe(near(0.5 ** (7 / 6)))
  })
  test('one window teaches once, and nothing is learnt from nothing', () => {
    const cal = learn(undefined, 5, ZERO, 9)
    expect(learn(cal, 5, [1, 1, 1, 1, 1], 9)).toBe(undefined)
    expect(learn(undefined, 5, ZERO, null)).toBe(undefined)
  })
})

describe('how many agents fit', () => {
  const at = (used: number, p0: number, h: number, a: number, m: number, n: number, left: number, dh = 0, da = 0) =>
    pace({ used, p0, h, a, dh, da, b: 10, c: 7, m, n, left, goal: 92, top: 7 })
  const is = (x: ReturnType<typeof pace>, s: number, can: number, end: number) => {
    expect(near(x.s)).toBe(s)
    expect(x.can).toBe(can)
    expect(near(x.end, 1)).toBe(end)
  }
  test('a fresh window', () => is(at(0, 0, 0, 0, 1, 3, 5), 1, 1, 155))
  test('cheaper than expected', () => is(at(40, 0, 2, 4, 1, 3, 3), 0.862, 1, 120.2))
  test('dearer than expected', () => is(at(60, 0, 2, 4, 1, 3, 3), 1.207, 0, 172.2))
  test('installed at half the window', () => is(at(50, 50, 0, 0, 1, 2, 2), 1, 1, 98))
  test('and a little later', () => is(at(58, 50, 0.5, 1, 1, 2, 1.5), 0.818, 2, 87.5))
  test('the goal is reached', () => is(at(92, 0, 4, 8, 1, 2, 0.5), 0.962, 0, 103.5))
  test('an old number is carried to now', () => {
    const x = at(50, 0, 2.5, 4, 1, 5, 2, 0.25, 1.25)
    expect(near(x.s)).toBe(0.952)
    expect(near(x.used, 1)).toBe(60.7)
    expect(x.can).toBe(0)
  })
  test('at the reset nothing is held back', () => expect(at(50, 0, 2, 4, 1, 3, 0).can).toBe(7))
  test('never above the ceiling', () => expect(at(10, 0, 2, 4, 0, 0, 0.5).can).toBe(7))
  test('made-up readings of a day', () => {
    const can = (used: number, left: number) =>
      pace({ used, p0: used, h: 0, a: 0, dh: 0, da: 0, b: 8, c: 8, m: 1, n: 0, left, goal: 92, top: 7 }).can
    expect([can(46, 1.7), can(49, 1.5), can(54, 1.15), can(76, 0.7), can(85, 0.2), can(8, 4.7)]).toEqual([2, 2, 3, 1, 3, 1])
  })
  test('any price a plan may have gives a number', () => {
    for (const x of [0, 0.05, 1, 25]) {
      const got = pace({ used: 30, p0: 0, h: 1, a: 2, dh: 0, da: 0, b: x, c: Math.max(x, 0.05), m: 1, n: 2, left: 3, goal: 92, top: 5 })
      expect(got.can >= 0 && got.can <= 5 && Number.isFinite(got.end)).toBe(true)
    }
  })
  test('share of the time a conversation works', () => {
    expect(share(0, 0)).toBe(1)
    expect(near(share(1, 4))).toBe(0.333)
  })
})

/** a window that closed `ago` minutes ago: used, weekly points spent, goal, error, expected spending */
const row = (ago: number, used: number, spent: number, aim = 92, err = 0, f = 0, marks = 0, mode = 2): Row =>
  [T - ago, used, 40, spent, mode, 0, 5, 20, 5, 1, marks, aim, err, f, 0, 0, 0, 0, 0, 300, 2, 0]

describe('the goal of a window', () => {
  const day = 1440
  const left = (p: number, days: number) => ({ r: T + days * day, p })
  /** a week that spent `d7` points, and one window before it to show a week is known */
  const past = (d7: number): Row[] => [row(WEEK + 10, 92, 0), row(day, 92, d7)]
  const of = (rows: Row[], p: number, days: number) => near(goal(rows, left(p, days), T, 92, 98, 0, 0.13), 1)

  test('nothing spent before', () => expect(of(past(0), 40, 3)).toBe(92))
  test('more asked than the week holds', () => expect(of(past(196), 49, 3.5)).toBe(46))
  test('a quiet week', () => expect(of(past(20), 20, 7)).toBe(92))
  test('one window may not take what is left', () => {
    expect(of(past(90), 90, 0.5)).toBe(61.5)
    expect(of(past(96), 96, 0.1)).toBe(32.1)
  })
  test('the week is used up', () => expect(of(past(150), 98, 2)).toBe(0))
  test('no weekly limit', () => expect(goal(past(96), null, T, 92, 98)).toBe(92))
  test('with less than a week of history, the days not seen count as an even share of the week', () => {
    // 80 points in 1.2 days, then 14 a day for the other 5.8: 161 for seven days, 92 * 49 / (161 * 0.5)
    expect(of([row(day, 92, 80)], 49, 3.5)).toBe(56)
    // Spent no faster than the week allows: nothing is lowered.
    expect(of([row(day, 92, 10)], 10, 6)).toBe(92)
  })
  test('a first day that spent 41 % of the week lowers the next window', () => {
    // The five windows as recorded: reset minute, used, week points, mode.
    const rows: Row[] = [[29968380, 40, 1, 0], [29968680, 84, 11, 0], [29968980, 60, 8, 0], [29969280, 52, 7, 1], [29969580, 50, 7, 1]].map(
      ([r, used, spent, mode]) => [r!, used!, 40, spent!, mode!, 0, 5, 20, 5, 1, 0, 92, 0, 0, 0, 0, 0, 0, 0, 300, 2, 0])
    // 34 points in 1.04 days and 6.1 days to the reset: 92 * 58 / (117.4 * 6.125 / 7)
    expect(near(goal(rows, { r: 29978400, p: 40 }, 29969580, 92, 98), 1)).toBe(51.9)
  })
  test('a window held to a low goal is counted as what it would have asked', () => {
    const rows = [row(WEEK + 10, 92, 0), row(day, 46, 50, 46)]
    // 50 points at a goal of 46 are 100 at 92: 92 * 49 / (100 * 0.5) = 90.2
    expect(of(rows, 49, 3.5)).toBe(90.2)
  })
  test('one that was only recorded was held to nothing', () => {
    const rows = [row(WEEK + 10, 92, 12, 35.8, 0, 0, 0, 0), ...Array.from({ length: 21 }, (_, i) => row(480 * (21 - i) - 1, 92, 12, 35.8, 0, 0, 0, 0))]
    // 92 * 98 / 252
    expect(of(rows, 0, 7)).toBe(35.8)
  })
  test('what the window has taken already is not taken again', () => {
    const from = (rows: Row[], p: number, days: number, used: number) => near(goal(rows, left(p, days), T, 92, 98, used, 0.13), 1)
    expect(from([], 90, 4, 50)).toBe(92)
    // 60 + 32 * 98 / 196
    expect(from(past(196), 0, 7, 60)).toBe(76)
  })
  test('one that never came near its goal is counted as it was', () => {
    const rows = [row(WEEK + 10, 92, 0), row(day, 20, 50, 46)]
    expect(of(rows, 49, 3.5)).toBe(92)
  })
  test('the weekly price of a window comes from the record, since the last change of plan', () => {
    const rows = [row(3 * day, 90, 90, 92, 0, 0, EARLY), row(2 * day, 50, 10), row(day, 50, 10)]
    // 20 weekly points for 100: 0.2 each, 8 left
    expect(near(goal(rows, left(90, 1), T, 92, 98), 1)).toBe(40)
  })
})

describe('how sure a forecast is', () => {
  test('a quarter until eight windows are known', () => {
    expect(near(spread([], 40), 1)).toBe(10)
    expect(near(spread([], 5), 1)).toBe(1.3)
    expect(spread([], 0)).toBe(0.5)
  })
  test('then what four errors of five stayed within', () => {
    const rows = Array.from({ length: 10 }, (_, i) => row(300 * (10 - i), 90, 10, 92, (i % 2 ? -1 : 1) * (i + 1), 10))
    // errors 0.1 … 1.0 of the expected spending; the 80th percentile is 0.8
    expect(near(spread(rows, 10), 1)).toBe(8)
  })
})
