import { describe, expect, test } from 'claude-code/testing'
import { advance, factOf, reading, record, recordWeek, rowOf, step } from './journal'
import { EARLY, KEEP, QUIET, STALE, WEEK, WINDOW, isCal, isHist, isWin } from './shape'
import type { Cal, Hist, Reading, Row, Win } from './shape'

const T = 30_000_000
const near = (x: number) => Math.round(x * 1000) / 1000
const NONE = { m: 0, n: 0, sessions: 0 }
const at = (p: number, r = T + WINDOW): Reading => ({ r, p })
const see = (five: Reading | null, fresh = true, week: Reading | null = null) => ({ five, week, fresh })
const open = (p = 5, crew = { m: 1, n: 2, sessions: 1 }) => step(undefined, T, crew, see(at(p))).win!
const row = (r: number, used = 90): Row => [r, used, 40, 12, 0, 0, 5.12, 21.34, 5, 3, 0, 92, 0, 0, 0, 0, 0, 0, 0, 300, 2, 0]

describe('hours', () => {
  test('are counted by who was at work before the look', () => {
    const win = step(open(), T + 6, NONE, see(null)).win!
    expect(near(win.H)).toBe(near(0.1))
    expect(near(win.A)).toBe(near(0.2))
    expect(near(step(win, T + 12, NONE, see(null)).win!.A)).toBe(near(0.2))
  })
  test('a sleeping computer adds one heartbeat, not the night', () => {
    expect(near(advance(open(), T + 200).A)).toBe(near((2 * 5) / 60))
  })
  test('stop at the reset', () => {
    const win = { ...open(), t: T + WINDOW - 6 }
    expect(near(advance(win, T + WINDOW + 5).H)).toBe(near(0.1))
  })
})

describe('readings', () => {
  test('a window that is over, a missing one and a broken date are no reading', () => {
    const iso = (min: number) => new Date(min * 60_000).toISOString()
    const five = (resetsAt?: string) => [{ kind: 'five_hour', percentUsed: 7.5, resetsAt }]
    expect(reading(five(iso(T + 9)), 'five_hour', T)).toEqual({ r: T + 9, p: 7.5 })
    expect(reading(five(iso(T - 1)), 'five_hour', T)).toBe(null)
    expect(reading(five('soon'), 'five_hour', T)).toBe(null)
    expect(reading(five(undefined), 'five_hour', T)).toBe(null)
    expect(reading([], 'five_hour', T)).toBe(null)
  })
  test('the highest percent stands against a late lower one', () => {
    const win = step(open(40), T + 1, NONE, see(at(38), false)).win!
    expect(win.p).toBe(40)
  })
})

describe('stretches of work', () => {
  const go = (win: Win, min: number, p: number, crew = { m: 1, n: 2, sessions: 1 }, fresh = true) =>
    [...Array(min / 5).keys()].reduce((w, i) => step(w, w.t + 5, crew, see(i === min / 5 - 1 ? at(p) : null, fresh)).win!, win)
  test('close at a reading, a quarter of an hour or more apart', () => {
    const a = go(open(5), 10, 8)
    expect(a.s).toEqual([0, 0, 0, 0, 0])
    const b = go(a, 5, 11)
    // 15 min, one conversation, two agents, 6 points: hours 0.25 and 0.5 over 0.25
    expect(b.s.map(near)).toEqual([0.25, 0.5, 1, 6, 12])
    expect(b.seg).toEqual([T + 15, 11, b.H, b.A])
  })
  test('the same number said again closes one too', () => {
    expect(near(go(open(5), 15, 5).s[0])).toBe(0.25)
    expect(go(open(5), 15, 5, undefined, false).s[0]).toBe(0)
  })
  test('none is kept once the limit is reached, and hours stop being paid for', () => {
    const a = go(open(90), 15, 100)
    const b = go(a, 30, 100)
    expect(b.s).toEqual([0, 0, 0, 0, 0])
    expect(near(b.Aa)).toBe(0.5)
    expect(near(b.A)).toBe(1.5)
    expect(b.full).toBe(T + 15)
  })
  test('time without agents is kept apart', () => {
    const a = go(step(undefined, T, { m: 1, n: 0, sessions: 1 }, see(at(5))).win!, 30, 14, { m: 1, n: 0, sessions: 1 })
    expect(a.alone.map(near)).toEqual([0.5, 9])
    expect(go(open(5), 30, 14).alone).toEqual([0, 0])
  })
})

describe('the forecast an hour before the reset', () => {
  const cal: Cal = { r: 0, b0: 8, s: [0, 0, 0, 0, 0] }
  const start = (p: number): Win => ({ ...open(0), t: T + 241, p, H: 4, Ha: 4, A: 6, Aa: 6 })
  const hour = (p: number, end: number) => {
    let win = step(start(p), T + 241, { m: 1, n: 2, sessions: 1 }, see(at(p)), cal).win!
    for (let i = 246; i <= 296; i += 5) win = step(win, T + i, { m: 1, n: 2, sessions: 1 }, see(at(i === 296 ? end : p)), cal).win!
    return rowOf({ win: advance(win, T + 300), early: false }, 'log')
  }
  test('its error is told by the hours that were worked', () => {
    // 80 in 4 + 6 hours at 8: right on the price; 55 min of 24 an hour are 22
    const [off, f] = hour(80, 95).slice(12, 14)
    expect(near(f!)).toBe(22)
    expect(near(off!)).toBe(-7)
  })
  test('running into the limit as foretold says nothing of the error', () => {
    expect(hour(80, 100).slice(12, 14)).toEqual([0, 0])
  })
  test('running into it unforetold does', () => {
    const [off, f] = hour(70, 100).slice(12, 14)
    expect(f! > 1 && off! > 0).toBe(true)
  })
})

describe('a window ends', () => {
  test('by the clock, with no new number', () => {
    const { win, ended } = step(open(60), T + WINDOW + 3, NONE, see(null))
    expect(win).toBe(undefined)
    expect(ended!.early).toBe(false)
    expect(ended!.win.p).toBe(60)
  })
  test('and the next opens on the next number', () => {
    const { win, ended } = step(open(60), T + WINDOW + 3, NONE, see(at(2, T + 2 * WINDOW)))
    expect(ended!.win.p).toBe(60)
    expect(win!.p).toBe(2)
    expect(win!.H).toBe(0)
  })
  test('early when a fresh number fell or names another reset', () => {
    expect(step(open(60), T + 60, NONE, see(at(3))).ended!.early).toBe(true)
    expect(step(open(60), T + 60, NONE, see(at(3, T + WINDOW + 40))).ended!.early).toBe(true)
  })
  test('in time when the next window is told of a moment before the reset', () => {
    // The reset is rounded to a minute, and the service may answer for the next window first.
    const next = see(at(0, T + 2 * WINDOW), true, { r: T + 5000, p: 31 })
    const mine = step(undefined, T, NONE, see(at(60), true, { r: T + 5000, p: 30 })).win!
    const { win, ended } = step(mine, T + WINDOW - 0.25, NONE, next)
    expect([ended!.early, ended!.win.p, win!.p]).toEqual([false, 60, 0])
    // Another account's window began before this one ended, or its week is another.
    // Another session's answer, sent before the reset, comes after it: the new window stands.
    const late = step(win, T + WINDOW - 0.2, NONE, see(at(61), true, { r: T + 5000, p: 30 }))
    expect([late.ended, late.win!.r, late.win!.p]).toEqual([undefined, win!.r, win!.p])
    // The same when a new week began with the window: the late answer still tells of the old one.
    const fresh = { ...win!, w: { r: T + 15000, p: 1 } }
    expect(step(fresh, T + WINDOW - 0.2, NONE, see(at(61), true, { r: T + 5000, p: 30 })).ended).toBe(undefined)
    expect(step(mine, T + WINDOW - 0.25, NONE, see(at(3, T + 2 * WINDOW - 60))).ended!.early).toBe(true)
    expect(step(mine, T + WINDOW - 0.25, NONE, see(at(0, T + 2 * WINDOW), true, { r: T + 7000, p: 9 })).ended!.early).toBe(true)
  })
  test('not on an old number from a session that slept', () => {
    const { win, ended } = step(open(60), T + 60, NONE, see(at(3, T + 90), false))
    expect(ended).toBe(undefined)
    expect(win!.p).toBe(60)
  })
  test('not on a small step back', () => {
    expect(step(open(60), T + 60, NONE, see(at(57))).ended).toBe(undefined)
  })
})

describe('the row of a window', () => {
  const full = step({ ...open(60), t: T + 200 }, T + 260, NONE, see(at(100))).win!
  test('idle minutes run from 100 % to the reset', () => {
    expect(rowOf({ win: full, early: false }, 'log')[5]).toBe(40)
  })
  test('marks', () => {
    const quiet: Win = { ...open(60), m: 0, n: 0, hour: [T + 240, 60, 3, 4, 0, 0], H: 3, A: 4, at: T + 290 }
    expect(rowOf({ win: quiet, early: false }, 'log')[10]).toBe(QUIET)
    expect(rowOf({ win: { ...quiet, H: 3.5 }, early: true }, 'log')[10]).toBe(EARLY)
    expect(rowOf({ win: { ...quiet, H: 3.5, busy: T + 280, at: T + 100 }, early: false }, 'log')[10]).toBe(STALE)
  })
  test('weekly points spent', () => {
    const a = step(undefined, T, NONE, see(at(1), true, { r: T + 150, p: 30 })).win!
    const b = step(a, T + 100, NONE, see(at(50), true, { r: T + 150, p: 36 })).win!
    expect(rowOf({ win: b, early: false }, 'log').slice(2, 4)).toEqual([36, 6])
    const c = step(b, T + 200, NONE, see(at(60), true, { r: T + 150 + WEEK, p: 2 })).win!
    expect(rowOf({ win: c, early: false }, 'log').slice(2, 4)).toEqual([2, 8])
  })
  test('another week while this one still runs is another account: its numbers are not taken in', () => {
    const a = step(undefined, T, NONE, see(at(50), true, { r: T + 5000, p: 30 })).win!
    const other = { r: T + 7000, p: 99 }
    const [slept, only] = [step(a, T + 5, NONE, { ...see(at(97), true, other), moved: false }), step(a, T + 5, NONE, see(null, true, other))]
    for (const x of [slept, only]) {
      expect([x.win!.p, x.win!.w!.p, x.ended]).toEqual([50, 30, undefined])
    }
    const told = step(a, T + 5, NONE, see(at(97), true, other))
    expect([told.ended!.early, told.win!.p, told.win!.w!.p]).toEqual([true, 97, 99])
  })
})

describe('history', () => {
  test('two sessions closing one window leave one row', () => {
    const one = record(undefined, row(T), T)!
    expect(record(one, row(T), T)).toBe(undefined)
    expect(one.rows.length).toBe(1)
  })
  test('two windows with one reset are both kept, the first of them marked early', () => {
    const first = [...row(T)] as Row
    first[10] = EARLY
    const both = record(record(undefined, first, T - 60), row(T), T)!
    expect(both.rows.map(x => x[10])).toEqual([EARLY, 0])
    expect(record(both, row(T), T)).toBe(undefined)
  })
  test('the weekly percent keeps the last value before each reset', () => {
    let h = recordWeek(undefined, { r: T + 100, p: 40 })
    h = recordWeek(h, { r: T + 101, p: 45 })
    expect(recordWeek(h, { r: T + 100, p: 44 })).toBe(undefined)
    h = recordWeek(h, { r: T + 100 + WEEK, p: 3 })
    expect(h!.resets).toEqual([[T + 100, 45], [T + 100 + WEEK, 3]])
  })
  test('a year of round-the-clock windows with the open one stays within 32 KB', () => {
    let h: Hist | undefined
    let now = T
    for (let i = 0; i < 3 * 1752; i++) {
      now = T + i * WINDOW
      h = record(h, [now, 91.5, 100, 12.5, 2, 137, 14.87, 34.99, 7, 12, 7, 45.25, -10.25, 31.25, 12, 14, 14, 2, 1, 300, 14, 120], now) ?? h
      h = recordWeek(h, { r: Math.ceil(now / WEEK) * WEEK, p: 97.5 }) ?? h
    }
    const win = open(0)
    expect(h!.rows.every(x => x[0] >= now - KEEP)).toBe(true)
    const windows = h!.rows.length + h!.weeks.reduce((s, x) => s + x[1], 0)
    expect(h!.weeks.length).toBeLessThanOrEqual(104)
    expect(windows).toBeGreaterThan(2000)
    expect(JSON.stringify({ hist: h, win }).length).toBeLessThan(32 * 1024)
  })
})

test('broken storage is not taken for a journal', () => {
  for (const bad of [undefined, null, 7, 'x', [], {}, { rows: [[1]], weeks: [], resets: [] }]) {
    expect(isWin(bad)).toBe(false)
    expect(isHist(bad)).toBe(false)
    expect(isCal(bad)).toBe(false)
  }
  expect(isWin(JSON.parse(JSON.stringify(open())))).toBe(true)
  expect(isHist(JSON.parse(JSON.stringify(record(undefined, row(T), T))))).toBe(true)
})

describe('the fact of a window for the self-check', () => {
  const CAL2: Cal = { r: 0, b0: 2, s: [0, 0, 0, 0, 0] }
  const worked = () => advance({ ...open(50), r: T + 12 }, T + 12)
  test('what was read and what was surely spent since, up to the full limit', () => {
    expect(factOf(worked(), CAL2)!).toBeGreaterThan(50)
    expect(factOf({ ...worked(), p: 99.9 }, CAL2)).toBe(100)
  })
  test('not told of an old reading, or with no price', () => {
    const win = worked()
    expect(factOf({ ...win, r: win.at + 16 }, CAL2)).toBe(undefined)
    expect(factOf(win, undefined)).toBe(undefined)
  })
})

describe('a week that falls inside its own reset', () => {
  const week = (p: number) => ({ r: T + 5000, p })
  const told = (old: Win | undefined, p: number, moved: boolean, t = T + 5) => step(old, t, NONE, { ...see(at(40), true, week(p)), moved }).win!
  const full = () => told(undefined, 98, true, T)
  test('a new number more than 5 points lower is taken; an old one said again is not', () => {
    expect(told(full(), 2, true).w!.p).toBe(2)
    expect(told(full(), 2, false).w!.p).toBe(98)
    expect(told(full(), 94, true).w!.p).toBe(98)
  })
  test('after a fall only a new number raises it', () => {
    const fell = told(full(), 2, true)
    expect(told(fell, 98, false, T + 6).w!.p).toBe(2)
    expect(told(fell, 99, true, T + 6).w!.p).toBe(99)
  })
})
