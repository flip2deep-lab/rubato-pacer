import { describe, expect, test } from 'claude-code/testing'
import { codeOf, systemOf, versionOf } from './about'
import { record, recordWeek, rowOf, step } from './journal'
import type { Crew } from './journal'
import { KEEP, MAX_WEEKS, WEEK, WINDOW, isHist, isWin } from './shape'
import type { Hist, Row } from './shape'

const T = 30_000_000
const see = (p: number) => ({ five: { r: T + 300, p }, week: null, fresh: true })
const crew = (more: Partial<Crew> = {}): Crew => ({ m: 1, n: 2, sessions: 1, by: [[10405, 1, 0], [30405, 0, 2]], stamp: [2000, 2001355, 4], ...more })
/** The window after an hour of the given crews, closed. */
function row(first: Crew, then: Crew = first, log?: [number, number, number, number][]): Row {
  let win = step(undefined, T, first, see(1)).win!
  for (let t = 5; t <= 60; t += 5) win = step(win, T + t, t < 30 ? first : then, see(1 + t / 5)).win!
  expect(isWin(JSON.parse(JSON.stringify(win)))).toBe(true)
  return rowOf({ win, early: false }, 'log', log)
}

describe('what a window was worked with', () => {
  test('a model, a version and a system are short numbers', () => {
    expect(codeOf('claude-opus-4-5-20251101[1m]')).toBe(10405)
    expect(codeOf('us.anthropic.claude-sonnet-5-v1:0')).toBe(20500)
    expect(codeOf('haiku')).toBe(30000)
    expect(codeOf('claude-fable-5-1')).toBe(40501)
    expect(codeOf('some-gateway/private-name')).toBe(90000)
    expect([codeOf(''), codeOf(undefined)]).toEqual([0, 0])
    expect([versionOf('2.1.355-dev.20260920'), versionOf(undefined)]).toEqual([2001355, 0])
    expect([systemOf('windows'), systemOf('unknown')]).toEqual([2, 0])
  })
  test('the row holds hours by model, versions and the system', () => {
    const x = row(crew())
    expect(x.slice(22, 25)).toEqual([2000, 2001355, 4])
    expect(x.slice(29)).toEqual([30405, 0, 2, 10405, 1, 0])
  })
  test('hours nobody said the model of are told as not recorded', () => {
    expect(row(crew(), crew({ by: undefined })).slice(29)).toEqual([0, 0.5, 1, 30405, 0, 1, 10405, 0.5, 0])
    // A session of an older version counts hours and no models.
    let win = step(undefined, T, crew(), see(1)).win!
    win = { ...win, H: win.H + 1, A: win.A + 2 }
    expect(rowOf({ win, early: false }, 'log').slice(29)).toEqual([0, 1, 2])
  })
  test('more than three models are folded into the rest', () => {
    const by: [number, number, number][] = [[10405, 1, 0], [20405, 0, 4], [30405, 0, 3], [40500, 0, 2], [10400, 0, 1]]
    const x = row(crew({ m: 1, n: 10, by }))
    expect(x.length).toBe(29 + 4 * 3)
    expect(x.slice(38)).toEqual([90000, 1, 1])
  })
  test('hours of no recorded model keep their name, and the rest is told once', () => {
    const by: [number, number, number][] = [[10405, 0, 5], [20405, 0, 4], [30405, 0, 3], [90000, 0, 2], [40500, 0, 1], [0, 0, 0.5]]
    const codes = row(crew({ m: 0, n: 16, by })).slice(29).filter((_, i) => i % 3 === 0)
    expect(codes).toEqual([10405, 20405, 30405, 90000, 0])
  })
  test('versions that differ within a window say so', () => {
    expect(row(crew(), crew({ stamp: [2001, 2001355, 0] })).slice(22, 25)).toEqual([-1, 2001355, 4])
  })
  test('open tasks and tasks closed, only while the same list was seen', () => {
    const plan = (open: number, hash = 7, changed = false) => crew({ plan: { hash, open, changed } })
    expect(row(crew()).slice(25, 27)).toEqual([-1, -1])
    expect(row(plan(5), plan(3)).slice(25, 27)).toEqual([1, 2])
    expect(row(plan(0)).slice(25, 27)).toEqual([0, 0])
    expect(row(plan(5), plan(3, 8, true)).slice(25, 27)).toEqual([1, -1])
    expect(row(plan(5, 8, true)).slice(25, 27)).toEqual([-1, -1])
    // Two lists are two counts; two sessions with one list are one.
    expect(row(plan(5), plan(2, 9)).slice(25, 27)).toEqual([1, 0])
    let win = step(undefined, T, plan(5), see(1)).win!
    for (const open of [4, 5, 4]) win = step(win, T + 5, plan(open), see(2)).win!
    expect(rowOf({ win, early: false }, 'log')[26]).toBe(1)
    // The fewest open, not the last.
    win = step(win, T + 5, plan(3), see(2)).win!
    win = step(win, T + 5, plan(6), see(2)).win!
    expect(rowOf({ win, early: false }, 'log')[26]).toBe(2)
  })
  test('minutes the computer held the work, out of those with commands to tell by', () => {
    const at = T + 300 - WINDOW
    expect(row(crew()).slice(27, 29)).toEqual([-1, -1])
    expect(row(crew(), crew(), [[at - 30, 3, 0.9, 5], [at, 3, 0.9, 5], [at + 30, 1.1, 0.9, 5]]).slice(27, 29)).toEqual([30, 60])
  })
  test('old rows are read beside new ones, and two years of them stay small', () => {
    const old = [T, 91, 100, 12.5, 2, 137, 14.87, 34.99, 7, 12, 7, 45.25, 0, 31.25, 12, 14, 14, 2, 1, 300, 14, 120] as Row
    const long = [...old, 2000, 2001355, 4, 1, 12, 150, 270, 10405, 4.87, 14.99, 20405, 4.87, 14.99, 30405, 4.87, 14.99, 90000, 1.5, 4.99] as Row
    let h: Hist | undefined = record(undefined, old, T)
    // Two years of them: the weeks and the weekly resets are at their most too.
    for (let i = 1; i <= (MAX_WEEKS * WEEK) / WINDOW; i++) {
      h = record(h, [T + i * WINDOW, ...long.slice(1)] as Row, T + i * WINDOW)!
      if (i % (WEEK / WINDOW | 0) === 0) h = recordWeek(h, { r: T + i * WINDOW, p: 87.5 })!
    }
    expect(isHist(h)).toBe(true)
    expect(h!.rows.length).toBeGreaterThan(8 * WEEK / WINDOW - 2)
    expect(h!.weeks.length).toBeGreaterThan(MAX_WEEKS - 10)
    expect(h!.resets.length).toBe(MAX_WEEKS)
    // With the record of commands (14 KB) the file stays under 80 KB.
    expect(JSON.stringify(h).length).toBeLessThan(64 * 1024)
  })
})
