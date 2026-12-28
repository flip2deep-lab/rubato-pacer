import { describe, expect, test } from 'claude-code/testing'
import type { Row, Sums, Win } from './shape'
import { ZERO, add, learn, pace, prices, share, spread, weekEnd, weekPace } from './pace'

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
  test('the parts of the rate, and what would fit with no ceiling', () => {
    // By hand: s = 50 / 58; 8.621 an hour of talk, 6.034 an agent; (92 - 40 - 25.862) / 18.103 = 1.44
    const x = at(40, 0, 2, 4, 1, 3, 3)
    expect([near(x.talk), near(x.each), near(x.rate), x.fits]).toEqual([8.621, 6.034, 26.724, 1])
    const cheap = at(10, 0, 2, 4, 0, 0, 0.5)
    // s = 20 / 58: (92 - 10) / (2.414 * 0.5) = 67.9
    expect([cheap.fits, cheap.can]).toEqual([67, 7])
    expect([at(100, 0, 4, 8, 1, 0, 1).fits, at(100, 0, 0, 0, 0, 0, 1).can]).toEqual([0, 0])
  })
  test('share of the time a conversation works', () => {
    expect(share(0, 0)).toBe(1)
    expect(near(share(1, 4))).toBe(0.333)
  })
})

/** a window that closed `ago` minutes ago: used, weekly points spent, goal, error, expected spending */
const row = (ago: number, used: number, spent: number, aim = 92, err = 0, f = 0, marks = 0, mode = 2): Row =>
  [T - ago, used, 40, spent, mode, 0, 5, 20, 5, 1, marks, aim, err, f, 0, 0, 0, 0, 0, 300, 2, 0]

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

describe('the end of the week', () => {
  const now = (minutes: number, spent: number) => ({ from: T - minutes, t: T, ws: spent }) as Win
  const five = Array.from({ length: 6 }, (_, i) => row(300 * (6 - i), 90, 5))
  test('its pace is that of the last 24 hours of the calendar', () => {
    // Three whole windows, four fifths of a fourth and this one: 23 points in a day, the rest is out of it.
    expect(weekPace(five, now(120, 4))).toBe(23 / 24)
    expect(weekPace([], now(300, 6))).toBe(1.2)
  })
  test('nights are in it: fifteen hours of work a day end in 96 hours, not 60', () => {
    const day = (d: number) => [0, 300, 600].map(x => row(d * 1440 + x, 50, 6))
    const rows = [...day(2), ...day(1), ...day(0)].sort((a, b) => a[0] - b[0])
    const rate = weekPace(rows, now(0, 0))!
    expect(rate).toBe(0.75)
    expect(weekEnd(rate, { r: T + 10_000, p: 26 }, T, 98)).toBe(T + 96 * 60)
  })
  test('under five hours say nothing, and what was before another account does not count', () => {
    expect(weekPace([], now(299, 9))).toBe(null)
    expect(weekPace([], now(0, 0))).toBe(null)
    const other = [...five.slice(0, 5), row(300, 90, 5, 92, 0, 0, 1)]
    expect(weekPace(other, now(120, 4))).toBe(null)
    expect(weekPace(other, now(300, 10))).toBe(2)
  })
  test('is told only when it comes before the reset', () => {
    const week = (p: number, left = 5000) => ({ r: T + left, p })
    expect(weekEnd(1, week(90), T, 98)).toBe(T + 480)
    expect(weekEnd(1, week(90, 480), T, 98)).toBe(null)
    expect([weekEnd(null, week(90), T, 98), weekEnd(0, week(90), T, 98), weekEnd(1, null, T, 98), weekEnd(1, week(98), T, 98), weekEnd(1, week(90, 0), T, 98)])
      .toEqual([null, null, null, null, null])
  })
})
