import { describe, expect, test } from 'claude-code/testing'
import type { Known, Verdict } from './judge'
import { counsel, flat, holdBack, hung, isWeekNear, rung, shortfall, steps } from './why'
import { step } from './journal'
import { EARLY, QUIET } from './shape'
import type { Row, Win } from './shape'

const T = 30_000_000

describe('room, and still no new agent', () => {
  test('near the reset a new one would only read its task', () => {
    expect(holdBack(41 / 60, 1, 0)).toBe(null)
    expect(holdBack(40 / 60, 1, 0)).toBe('late')
    expect(holdBack(10 / 60, 0, 0)).toBe('late')
  })
  test('while agents wait for their own work', () => {
    expect(holdBack(3, 2, 2)).toBe('stands')
    expect(holdBack(3, 0, 2)).toBe('stands')
    // One alone is no queue either.
    expect(holdBack(3, 0, 1)).toBe(null)
    expect(holdBack(3, 1, 1)).toBe(null)
    // One waiting among many at work is no queue.
    expect(holdBack(3, 4, 1)).toBe(null)
    expect(holdBack(3, 0, 0)).toBe(null)
  })
})

describe('an agent at work and a limit that does not move', () => {
  const win = step(undefined, T, { m: 1, n: 2, sessions: 1 }, { five: { r: T + 300, p: 40 }, week: null, fresh: true }).win!
  const watch = (to: number, n = 1, at: (t: number) => Win = () => win) => {
    let f = flat(undefined, at(0), n, T)
    for (let t = 5; t <= to; t += 5) f = flat(f, at(t), n, T + t)
    return f
  }
  test('is told after a quarter of an hour, once two points should have come', () => {
    expect(hung(watch(10, 3), 8, T + 10)).toBe(0)
    expect(hung(watch(15, 1), 8, T + 15)).toBe(15)
    expect(hung(watch(15, 3), 8, T + 15)).toBe(15)
    // A cheap agent may well not have shown in the percent yet.
    expect(hung(watch(30), 1, T + 30)).toBe(0)
    expect(hung(watch(30), null, T + 30)).toBe(0)
  })
  test('is reckoned by the fewest at work, not by those at work now', () => {
    let f = flat(undefined, win, 1, T)
    for (const [t, n] of [[5, 1], [10, 1], [15, 5]] as const) f = flat(f, win, n, T + t)
    expect(hung(f, 4, T + 15)).toBe(0)
  })
  test('counts anew when the percent moves, nobody works, or nobody looked for long', () => {
    expect(hung(watch(20, 1, t => ({ ...win, p: t < 20 ? 40 : 41 })), 8, T + 20)).toBe(0)
    expect(watch(20, 0)).toBe(undefined)
    expect(flat(watch(10), undefined, 1, T + 15)).toBe(undefined)
    expect(flat(watch(10), { ...win, p: 100 }, 1, T + 15)).toBe(undefined)
    expect(flat(watch(10), win, 1, T + 40)!.since).toBe(T + 40)
    expect(flat(watch(10), { ...win, r: win.r + 300 }, 1, T + 15)!.since).toBe(T + 15)
  })
})

describe('why a window ended short', () => {
  const r = T + 300
  // used, goal, H, A, most agents, marks, minutes watched, minutes at the ceiling
  const row = (used: number, over: Partial<Record<number, number>> = {}): Row => {
    const x: Row = [r, used, 30, 4, 1, 0, 5, 10, 3, 1, 0, 92, 0, 0, 0, 0, 0, 0, 0, 300, 0, 0]
    for (const [i, v] of Object.entries(over)) x[Number(i)] = v!
    return x
  }
  test('only what was recorded is told', () => {
    expect(shortfall(row(64))).toEqual({ short: 28, watched: 300, cap: 0, quiet: false, agents: 2, top: 3 })
    expect(shortfall(row(64, { 10: QUIET, 21: 45, 19: 200 }))).toEqual({ short: 28, watched: 200, cap: 45, quiet: true, agents: 3, top: 3 })
  })
  test('nothing for a window near its goal, closed early, or without a goal', () => {
    expect(shortfall(row(88))).toBe(undefined)
    expect(shortfall(row(10, { 10: EARLY }))).toBe(undefined)
    expect(shortfall(row(10, { 11: 0 }))).toBe(undefined)
    expect(shortfall(row(100))).toBe(undefined)
  })
})

/** Two hours before the reset at 40 %: 5 an hour of talk, 5 an agent; what fits is given. */
const says = (can: number, more: Partial<Known> = {}): Known =>
  ({ know: true, can, fits: can, goal: 92, used: 40, talk: 5, each: 5, end: 0, sure: 1, left: 2, full: 1, by: 'goal', ...more })

describe('what to do about agents, line by line of the plan', () => {
  test('nothing to go by: no advice', () => {
    for (const why of ['nothing', 'learning', 'old'] as const) expect(counsel({ know: false, why }, 3, 5, 'tests')).toEqual({ act: 'none', by: why })
  })
  test('a goal reached holds, and is named, with no prices or an old number', () => {
    for (const why of ['learning', 'old'] as const) expect(counsel({ know: false, why }, 0, 5, null, true)).toEqual({ act: 'hold', by: 'goal' })
    expect(counsel(says(0, { by: 'week', goal: 0 }), 0, 5, null, true)).toEqual({ act: 'hold', by: 'week' })
  })
  test('the week at its stop', () => {
    expect(counsel(says(0, { by: 'week', goal: 0 }), 4, 5, null)).toEqual({ act: 'hold', by: 'week' })
  })
  test('one too many, when the forecast is over the goal by more than three', () => {
    // 40 + 2 * (5 + 5 n) is 100 with five agents and 90 with four
    expect(counsel(says(2), 5, 5, null)).toEqual({ act: 'fewer', count: 3, by: 'goal' })
    expect(counsel(says(2), 4, 5, null)).toEqual({ act: 'hold', by: 'goal' })
    expect(counsel(says(0, { by: 'talk', talk: 25 }), 2, 5, 'tests')).toEqual({ act: 'fewer', count: 1, by: 'talk' })
  })
  test('as many as fit', () => {
    expect(counsel(says(3), 3, 5, 'late')).toEqual({ act: 'hold', by: 'goal' })
    expect(counsel(says(0), 0, 5, null)).toEqual({ act: 'hold', by: 'goal' })
    expect(counsel(says(0), 1, 5, null)).toEqual({ act: 'hold', by: 'goal' })
  })
  test('the ceiling', () => {
    expect(counsel(says(5, { fits: 8 }), 5, 5, 'tests')).toEqual({ act: 'hold', by: 'top' })
    expect(counsel(says(0, { fits: 8 }), 0, 0, null)).toEqual({ act: 'hold', by: 'top' })
  })
  test('tests, and what else speaks against one more', () => {
    for (const hold of ['tests', 'long', 'late', 'stands'] as const) expect(counsel(says(4), 2, 5, hold)).toEqual({ act: 'hold', by: hold })
  })
  test('room', () => expect(counsel(says(4), 1, 5, null)).toEqual({ act: 'more', count: 3, by: 'goal' }))
  test('never the last agent, never below what fits, never over the ceiling', () => {
    for (let top = 0; top <= 8; top += 1) for (let can = 0; can <= top; can += 1) for (let n = 0; n <= 12; n += 1) for (const used of [0, 60, 100]) {
      const x = counsel(says(can, { used }), n, top, null)
      if (x.act === 'fewer') expect(n - x.count >= 1 && n - x.count >= can).toBe(true)
      if (x.act === 'more') expect(n + x.count === can && x.count > 0).toBe(true)
    }
  })
})

describe('the steps before the limit', () => {
  test('50 and 20 minutes ahead, within their bounds', () => {
    // 13.2 an hour: 100 - 11 and 100 - 4.4
    expect(steps(13.2).map(x => Math.round(x * 100) / 100)).toEqual([89, 95.6])
    expect([steps(0), steps(60), steps(24)]).toEqual([[92, 97], [75, 80], [80, 92]])
    for (let rate = 0; rate <= 80; rate += 0.5) {
      const [save, stop] = steps(rate)
      expect(save >= 75 && save <= 92 && stop >= save + 3 && stop <= 97).toBe(true)
    }
  })
  test('one after another as the percent rises, and none while the limit will last', () => {
    // Two hours at 5 + 5 * 2 an hour: the limit is met from 70 on; save at 87.5, stop at 95.
    const on = (used: number, left = 2, n = 2) => rung(says(0, { used, left }), n)
    expect([60, 87.4, 87.5, 94.9, 95, 96.9, 97, 100].map(x => on(x))).toEqual([0, 0, 1, 1, 2, 2, 3, 3])
    // 90 + 0.5 * 15 stays under 100
    expect([on(90, 0.5), on(97, 0.1), on(100, 0)]).toEqual([0, 0, 3])
    expect(rung({ know: false, why: 'old' } as Verdict, 4)).toBe(0)
  })
  test('no agents and no hours', () => expect(rung(says(0, { used: 95, talk: 0, left: 5 }), 0)).toBe(0))
  test('the week within three points of its stop', () => {
    const win = (p: number, r = T + 100) => ({ w: { r, p } }) as Win
    expect([isWeekNear(win(94.9), T, 98), isWeekNear(win(95), T, 98), isWeekNear(win(98), T, 98), isWeekNear(win(97, T), T, 98)]).toEqual([false, true, true, false])
    expect(isWeekNear({ w: null } as Win, T, 98)).toBe(false)
  })
})
