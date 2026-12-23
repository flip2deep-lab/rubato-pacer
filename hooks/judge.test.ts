import { describe, expect, test } from 'claude-code/testing'
import { advise, judge } from './judge'
import { step } from './journal'
import type { Cal, Reading, Settings, Win } from './shape'

const T = 30_000_000
const SET: Settings = { target: 92, agents: 5, week: 98 }
const cal: Cal = { r: 0, b0: 8, s: [0, 0, 0, 0, 0] }
const open = (p: number, week: Reading | null = null): Win =>
  step(undefined, T, { m: 1, n: 2, sessions: 1 }, { five: { r: T + 300, p }, week, fresh: true }).win!
const known = (v: ReturnType<typeof judge>) => {
  if (!v.know) throw new Error(`no verdict: ${v.why}`)
  return v
}

describe('no verdict', () => {
  test('without a window, or after it', () => {
    expect(judge(undefined, cal, undefined, T, 0, SET)).toEqual({ know: false, why: 'nothing' })
    expect(judge(open(5), cal, undefined, T + 300, 0, SET)).toEqual({ know: false, why: 'nothing' })
  })
  test('while the first window has not told its price', () => {
    expect(judge(open(5), undefined, undefined, T + 1, 0, SET)).toEqual({ know: false, why: 'learning' })
  })
  test('on an old number while agents work; with none at work it still stands', () => {
    expect(judge(open(50), cal, undefined, T + 16, 2, SET)).toEqual({ know: false, why: 'old' })
    expect(judge(open(50), cal, undefined, T + 16, 0, SET).know).toBe(true)
  })
})

describe('a verdict', () => {
  test('is the arithmetic of the window', () => {
    // 92 - 0 - 8 * 5 = 52 over 8 * 5: one agent
    const v = known(judge({ ...open(0), goal: 92 }, cal, undefined, T, 0, SET))
    expect(v.can).toBe(1)
    expect(v.end).toBe(40)
    expect(v.by).toBe('goal')
    expect(Math.round(v.sure)).toBe(10)
  })
  test('a spent week lets nobody in, known price or not', () => {
    const v = known(judge(open(5, { r: T + 5000, p: 98 }), undefined, undefined, T + 1, 0, SET))
    expect([v.can, v.goal, v.by]).toEqual([0, 0, 'week'])
  })
  test('a lowered goal is told as the week', () => {
    expect(known(judge({ ...open(50), goal: 40 }, cal, undefined, T, 0, SET)).by).toBe('week')
  })
  test('the conversation alone is blamed only when seen alone', () => {
    const win: Win = { ...open(70), goal: 92 }
    expect(known(judge(win, cal, undefined, T, 0, SET)).by).toBe('goal')
    expect(known(judge({ ...win, alone: [0.5, 10] }, cal, undefined, T, 0, SET)).by).toBe('talk')
    expect(known(judge({ ...win, alone: [0.5, 1] }, cal, undefined, T, 0, SET)).by).toBe('goal')
  })
  test('advice', () => {
    const v = judge({ ...open(0), goal: 92 }, cal, undefined, T, 0, SET)
    expect([0, 1, 2].map(n => advise(v, n))).toEqual(['more', 'fine', 'fewer'])
    expect(advise({ know: false, why: 'old' }, 2)).toBe('unknown')
  })
})

describe('few agents, many conversations', () => {
  // Six conversations and two agents, later one, spend 17 points in 28 minutes: about 37 an hour.
  const crew = (n: number) => ({ m: 6, n, sessions: 6 })
  const see = (p: number) => ({ five: { r: T + 300, p }, week: null, fresh: true })
  let win = step(undefined, T, crew(2), see(9)).win!
  for (const [t, n, p] of [[7, 2, 13], [14, 2, 18], [21, 1, 22], [28, 1, 26]] as const) win = step(win, T + t, crew(n), see(p)).win!
  const at = (n: number) => known(judge({ ...win, n, goal: 92 }, undefined, undefined, T + 28, n, SET))
  const rate = (n: number) => (at(n).end - at(n).used) / at(n).left

  test('no agent fits, and the forecast is over the limit', () => {
    expect([at(1).can, at(1).end > 100]).toEqual([0, true])
  })
  test('an agent less does not halve the rate', () => {
    expect(rate(1) / rate(2) > 0.75).toBe(true)
  })
  test('the rate is what was seen, half an hour into the window', () => {
    // 17 points for 2.8 hours of talk and 0.82 of agents: 4.7 an hour each, seven at work
    expect(Math.round(rate(1) * 10) / 10).toBe(32.9)
  })
})
