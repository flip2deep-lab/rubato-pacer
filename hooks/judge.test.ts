import { describe, expect, test } from 'claude-code/testing'
import { aim, endWith, goalOf, judge, patience, room } from './judge'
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
    const v = known(judge(open(0), cal, undefined, T, 0, SET))
    expect(v.can).toBe(1)
    expect(v.end).toBe(40)
    expect(v.by).toBe('goal')
    expect(Math.round(v.sure)).toBe(10)
  })
  test('a spent week lets nobody in, known price or not', () => {
    const v = known(judge(open(5, { r: T + 5000, p: 98 }), undefined, undefined, T + 1, 0, SET))
    expect([v.can, v.goal, v.by]).toEqual([0, 0, 'week'])
  })
  test('the goal is the setting at every percent of the week below the stop, whatever an older version wrote', () => {
    for (const target of [50, 92]) for (let p = 0; p <= 100; p += 1) for (const goal of [-1, 0, 7.8, 92]) {
      const win = { ...open(12, { r: T + 5400, p }), goal }
      const v = known(judge(win, { ...cal, b0: 3 }, undefined, T, 0, { ...SET, target }))
      expect([p, goal, v.goal, v.can > 0, v.by]).toEqual([p, goal, p < 98 ? target : 0, p < 98, p < 98 ? 'goal' : 'week'])
    }
  })
  test('a week that is over binds nothing', () => {
    const win = open(12, { r: T + 60, p: 99 })
    expect([goalOf(win, T + 59, SET), goalOf(win, T + 60, SET), goalOf(open(12), T, SET)]).toEqual([0, 92, 92])
  })
  test('the conversation alone is blamed only when seen alone', () => {
    const win: Win = open(70)
    expect(known(judge(win, cal, undefined, T, 0, SET)).by).toBe('goal')
    expect(known(judge({ ...win, alone: [0.5, 10] }, cal, undefined, T, 0, SET)).by).toBe('talk')
    expect(known(judge({ ...win, alone: [0.5, 1] }, cal, undefined, T, 0, SET)).by).toBe('goal')
  })
})

describe('places for new agents', () => {
  const at = (p: number, week: number, age: number) => ({ ...open(0, { r: T + 5000, p: week }), p, t: T + age })
  test('age of the number, percent, week, crew: at the goal nobody, else no more than ceiling and week allow', () => {
    for (const target of [50, 92, 99]) for (const known of [cal, undefined]) for (const n of [0, 1, 4, 5, 9]) for (const wait of [0, 2]) {
      const set = { ...SET, target }
      for (const age of [0, 5, 15, 15.1, 16, 60, 299]) for (const week of [0, 97.9, 98, 100]) {
        let before = Infinity
        for (let p = 0; p <= 100; p += 1) {
          const win = at(p, week, age)
          const v = judge(win, known, undefined, T + age, n, set)
          const got = room(v, win, T + age, n, wait, 1, set)
          const most = SET.agents - n - wait - 1
          const id = { target, priced: known !== undefined, n, wait, age, week, p, got }
          if (got > most || (got > 0 && (p >= target || week >= 98))) throw new Error(JSON.stringify(id))
          // Not known and below the goal: the ceiling alone.
          if (!v.know && p < target && got !== most) throw new Error(JSON.stringify(id))
          // Without prices of its own the first points make the window known: only a priced one is in order.
          if (known !== undefined && got > before) throw new Error(JSON.stringify(id))
          before = got
        }
      }
    }
  })
  test('no window, or one that is over, leaves the ceiling', () => {
    const none = { know: false, why: 'nothing' } as const
    expect(room(none, undefined, T, 1, 1, 0, SET)).toBe(3)
    expect(room(none, open(100), T + 300, 1, 1, 0, SET)).toBe(3)
    expect(room(none, open(100), T + 299, 1, 1, 0, SET)).toBe(-1)
  })
  test('the forecast by an average of agents leaves what fits alone', () => {
    const v = known(judge(open(0), cal, undefined, T, 3, SET))
    // 8 an hour each for five hours
    expect([endWith(v, 3), endWith(v, 1.5), v.end, v.can, v.fits]).toEqual([160, 100, 160, 1, 1])
  })
  test('how long a task may wait', () => {
    expect([patience(T + 120, T, false), patience(T + 300, T, false), patience(T + 330, T, false)]).toEqual([180, 360, 360])
    expect([patience(T - 5, T, false), patience(null, T, false), patience(T + 200, T, true)]).toEqual([60, 360, 60])
    // Queued at any minute of a window, it is still in the queue when the reset comes.
    for (let left = 0; left <= 300; left += 1) expect(patience(T + left, T, false) >= left + 60).toBe(true)
  })
})

describe('the goal a closed window is held against', () => {
  /** The week as it was: at its stop from minute `from` to `to`, where it resets. `looks` see it; the last closes. */
  const played = (from: number, to: number, looks: number[], first = 0) => {
    const spent = (t: number) => t >= from && t < to
    const see = (t: number) => ({
      five: t < 300 ? { r: T + 300, p: 10 } : null,
      week: { r: t < to ? T + to : T + to + 10_080, p: spent(t) ? 98 : 40 }, fresh: true,
    })
    const crew = { m: 1, n: 1, sessions: 1 }
    let win = aim(step(undefined, T + first, crew, see(first)).win!, undefined, SET)
    for (const t of [...looks, 306]) {
      const next = step(win, T + t, crew, see(t))
      win = aim((next.ended?.win ?? next.win)!, win, SET)
    }
    // Minute by minute, of what was watched.
    let below = 0
    for (let t = first; t < 300; t += 1) if (!spent(t)) below += 1
    return { goal: win.goal, true: (92 * below) / (300 - first), watched: 300 - first }
  }
  const every = (step: number, from = step) => Array.from({ length: Math.ceil((300 - from) / step) }, (_, i) => from + i * step)

  test('is wrong by no more than half the stretch in which the week came to its stop', () => {
    for (const gap of [1, 5, 17, 60, 150, 299]) for (let from = 0; from <= 330; from += 7) for (const to of [from + 1, from + 40, 290, 5000]) {
      if (to <= from) continue
      for (const first of [0, 33]) {
        const x = played(from, to, every(gap, first + gap), first)
        // Come and gone between two looks, it is seen by nobody.
        // After the last look too: the window closes as that one left it.
        const last = Math.max(first, ...every(gap, first + gap))
        const slack = from > last ? Math.max(0, Math.min(300, to) - from) : to < from + gap ? Math.max(to - from, gap / 2) : gap / 2
        expect([gap, from, to, first, Math.abs(x.goal - x.true) <= (92 * slack) / x.watched + 1e-9]).toEqual([gap, from, to, first, true])
      }
    }
  })
  test('is exact below the stop, at it, and at the reset of the week, however long the computer slept', () => {
    for (const looks of [[], [150], [10, 280], every(5)]) {
      expect(played(5000, 6000, looks).goal).toBe(92)
      expect(played(0, 5000, looks).goal).toBe(0)
      for (const to of [1, 45, 150, 299]) expect(Math.abs(played(0, to, looks).goal - (92 * (300 - to)) / 300) < 1e-9).toBe(true)
    }
  })
  test('goes on from a window 0.2.0 began, as its week was last seen', () => {
    const at = (p: number) => ({ ...step(undefined, T, { m: 1, n: 1, sessions: 1 }, { five: { r: T + 300, p: 5 }, week: { r: T + 5000, p }, fresh: true }).win!, t: T + 100, goal: 7.8 })
    const on = (win: Win) => aim({ ...win, t: T + 200 }, win, SET).goal
    expect([on(at(97)), on(at(98))]).toEqual([92, 0])
  })
})

describe('few agents, many conversations', () => {
  // Six conversations and two agents, later one, spend 17 points in 28 minutes: about 37 an hour.
  const crew = (n: number) => ({ m: 6, n, sessions: 6 })
  const see = (p: number) => ({ five: { r: T + 300, p }, week: null, fresh: true })
  let win = step(undefined, T, crew(2), see(9)).win!
  for (const [t, n, p] of [[7, 2, 13], [14, 2, 18], [21, 1, 22], [28, 1, 26]] as const) win = step(win, T + t, crew(n), see(p)).win!
  const at = (n: number) => known(judge({ ...win, n }, undefined, undefined, T + 28, n, SET))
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
