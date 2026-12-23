import { describe, expect, test } from 'claude-code/testing'
import {
  EARLY, KEEP, MAX_POINTS, QUIET, STALE, WEEK, WINDOW, advance, isHist, isWin, reading, record, recordWeek, rowOf, step,
} from './journal'
import type { Hist, Reading, Row, Win } from './journal'

const T = 30_000_000
const near = (x: number) => Math.round(x * 1000) / 1000
const NONE = { m: 0, n: 0, sessions: 0 }
const at = (p: number, r = T + WINDOW): Reading => ({ r, p })
const see = (five: Reading | null, fresh = true, week: Reading | null = null) => ({ five, week, fresh })
const open = (p = 5, crew = { m: 1, n: 2, sessions: 1 }) => step(undefined, T, crew, see(at(p))).win!
const row = (r: number, used = 90): Row => [r, used, 40, 12, 0, 0, 5.12, 21.34, 5, 3, 0]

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
  test('points stay within the limit and keep the last one', () => {
    let win = open(0)
    for (let i = 1; i <= 1000; i++) win = step(win, T + i / 4, NONE, see(at(i / 10))).win!
    expect(win.pts.length).toBeLessThanOrEqual(MAX_POINTS)
    expect(win.pts.at(-1)![1]).toBe(100)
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
    const quiet: Win = { ...open(60), m: 0, n: 0, hour: [T + 240, 60, 3, 4], H: 3, A: 4, at: T + 290 }
    expect(rowOf({ win: quiet, early: false }, 'log').at(-1)).toBe(QUIET)
    expect(rowOf({ win: { ...quiet, H: 3.5 }, early: true }, 'log').at(-1)).toBe(EARLY)
    expect(rowOf({ win: { ...quiet, H: 3.5, at: T + 100 }, early: false }, 'log').at(-1)).toBe(STALE)
  })
  test('weekly points spent', () => {
    const a = step(undefined, T, NONE, see(at(1), true, { r: T + 5000, p: 30 })).win!
    const b = step(a, T + 100, NONE, see(at(50), true, { r: T + 5000, p: 36 })).win!
    expect(rowOf({ win: b, early: false }, 'log').slice(2, 4)).toEqual([36, 6])
  })
})

describe('history', () => {
  test('two sessions closing one window leave one row', () => {
    const one = record(undefined, row(T), T)!
    expect(record(one, row(T), T)).toBe(undefined)
    expect(one.rows.length).toBe(1)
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
      h = record(h, [now, 91.5, 100, 12.5, 2, 137, 14.87, 34.99, 7, 12, 7], now) ?? h
      h = recordWeek(h, { r: Math.ceil(now / WEEK) * WEEK, p: 97.5 }) ?? h
    }
    const win = open(0)
    win.pts = Array.from({ length: MAX_POINTS }, (_, i) => [T + i + 0.25, 50.5, 12.25, 31.75])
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
  }
  expect(isWin(JSON.parse(JSON.stringify(open())))).toBe(true)
  expect(isHist(JSON.parse(JSON.stringify(record(undefined, row(T), T))))).toBe(true)
})
