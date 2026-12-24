import { describe, expect, test } from 'claude-code/testing'
import { crawling, flat, holdBack, hung, shortfall } from './why'
import { step } from './journal'
import { EARLY, QUIET } from './shape'
import type { Row, Win } from './shape'

const T = 30_000_000

describe('room, and still no new agent', () => {
  test('near the reset a new one would only read its task', () => {
    expect(holdBack(41 / 60, 1, 0, false)).toBe(null)
    expect(holdBack(40 / 60, 1, 0, false)).toBe('late')
    expect(holdBack(10 / 60, 0, 0, false)).toBe('late')
  })
  test('commands that crawl, or agents that wait for their own work', () => {
    expect(holdBack(3, 1, 0, true)).toBe('slow')
    expect(holdBack(3, 2, 2, false)).toBe('stands')
    expect(holdBack(3, 0, 2, false)).toBe('stands')
    // One alone is no queue either.
    expect(holdBack(3, 0, 1, false)).toBe(null)
    expect(holdBack(3, 1, 1, false)).toBe(null)
    // One waiting among many at work is no queue.
    expect(holdBack(3, 4, 1, false)).toBe(null)
    expect(holdBack(3, 0, 0, false)).toBe(null)
  })
  test('crawling is the last half hour marked so, and not an old one', () => {
    expect(crawling([[T - 30, 2, 0.6, 5]], T)).toBe(true)
    expect(crawling([[T - 90, 2, 0.6, 5]], T)).toBe(false)
    expect(crawling([[T - 60, 3, 0.9, 5], [T - 30, 1.2, 0.9, 5]], T)).toBe(false)
    expect(crawling([[T - 30, 3, 0.2, 5]], T)).toBe(false)
    expect(crawling(undefined, T)).toBe(false)
  })
  test('and lasts until it falls clearly: under 1.5 times, or under half of the agents standing', () => {
    const after = (slow: number, stand: number, gap = 30) => crawling([[T - 30 - gap, 2, 0.6, 5], [T - 30, slow, stand, 5]], T)
    expect(after(1.5, 0.5)).toBe(true)
    expect(after(1.4, 0.9)).toBe(false)
    expect(after(3, 0.4)).toBe(false)
    // Hours apart, one half hour says nothing of the other.
    expect(after(1.7, 0.55, 600)).toBe(false)
    // Without a start there is nothing to last.
    expect(crawling([[T - 30, 1.7, 0.55, 5]], T)).toBe(false)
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
    expect(shortfall(row(64), undefined)).toEqual({ short: 28, watched: 300, cap: 0, crawled: 0, quiet: false, agents: 2, top: 3 })
    const log: [number, number, number, number][] = [[r - 330, 3, 0.9, 4], [r - 90, 3, 0.9, 4], [r - 60, 3, 0.9, 4], [r - 30, 1, 0.9, 4], [r, 3, 0.9, 4]]
    expect(shortfall(row(64, { 10: QUIET, 21: 45, 19: 200 }), log)).toEqual({ short: 28, watched: 200, cap: 45, crawled: 2, quiet: true, agents: 3, top: 3 })
  })
  test('nothing for a window near its goal, closed early, or without a goal', () => {
    expect(shortfall(row(88), undefined)).toBe(undefined)
    expect(shortfall(row(10, { 10: EARLY }), undefined)).toBe(undefined)
    expect(shortfall(row(10, { 11: 0 }), undefined)).toBe(undefined)
    expect(shortfall(row(100), undefined)).toBe(undefined)
  })
})
