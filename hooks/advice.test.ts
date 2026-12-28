import { describe, expect, mock, test } from 'claude-code/testing'

import { entry, isAux, note, tick } from './aux'
import type { Aux, Open } from './aux'
import { record, rowOf, step } from './journal'
import type { Seen } from './journal'
import { judge } from './judge'
import type { Known } from './judge'
import { pace, spread, weekPace } from './pace'
import { EARLY, STALE } from './shape'
import type { Cal, Hist, Row, Win } from './shape'
import { sentences, status } from './text'
import type { Why } from './text'
import { counsel } from './why'
import { LANGS, words } from './words'

/** `left` hours to the reset, the conversations `talk` an hour; an agent costs what makes `can` of them fit. */
function says(can: number, used: number, goal: number, n: number, talk: number, left = 2): Known {
  const room = goal - used - talk * left
  const each = room > 0 ? room / ((can + 0.5) * left) : 5
  const x = pace({ used, p0: used, h: 0, a: 0, dh: 0, da: 0, b: talk, c: each, m: 1, n, left, goal, top: 5 })
  return { know: true, can: x.can, fits: x.fits, goal, used: x.used, talk: x.talk, each: x.each, end: x.end, sure: 1, left, full: (100 - x.used) / x.rate, by: 'goal' }
}
const whyOf = (v: Known, n: number): Why =>
  ({ c: counsel(v, n, 5, null, v.used >= v.goal), v, parked: 0, top: 5, wait: null, goal: v.goal, used: v.used, week: null })
const rubaduck = (v: Known, y: Why) =>
  status({ now: 0, none: false, mode: 'manual', until: 0, win: { p: v.used, r: 180, at: 0, w: null, did: [0, 0, 0, 0] } as never, spent: false, last: undefined, verdict: v, mine: 0, total: 0, top: 5, sessions: 1, unseen: 0, waiting: [], why: y, ready: false, stuck: 0 }, words('en'))

describe('the advice and its reason go by the same number of agents', () => {
  for (const goal of [50, 92]) {
    test(`every state at a goal of ${goal} %`, () => {
      const wrong: string[] = []
      for (let n = 0; n <= 7; n++) for (let can = 0; can <= 5; can++) for (let used = 0; used <= 100; used++) for (const talk of [0, 3]) {
        const v = says(can, used, goal, n, talk)
        const y = whyOf(v, n)
        const [short, full] = [sentences(y, words('en'), true).join(' '), sentences(y, words('en')).join(' ')]
        const end = v.used + (v.talk + v.each * n) * v.left
        const at = `n ${n} can ${v.can} used ${used} talk ${talk}: ${full}`
        if (/NaN|undefined/.test(full)) wrong.push(`number ${at}`)
        if (Math.abs(v.end - end) > 1e-6) wrong.push(`end ${at}`)
        if (y.c.act === 'more' && end > goal + 3) wrong.push(`more ${at}`)
        // A forecast below the goal is no reason by itself to add none.
        if (y.c.act === 'hold' && Math.round(end) < goal && /at the reset/.test(full) && !/one more/.test(full)) wrong.push(`hold ${at}`)
        // The line and `/rubaduck` say the same.
        if (y.c.act !== 'fewer' && short !== full) wrong.push(`line ${at}`)
        if (!rubaduck(v, y).includes(full)) wrong.push(`/rubaduck ${at}`)
        const printed = /≈(\d+)% at the reset|(>100)% at the reset/.exec(full)
        if (printed !== null && (printed[2] !== undefined ? end <= 100 : Number(printed[1]) !== Math.round(end))) wrong.push(`printed ${at}`)
      }
      expect(wrong.slice(0, 5)).toEqual([])
    })
  }
  test('what aux records ahead is the forecast of those at work now, and what was saved with an average is still read', () => {
    const old = { t: 1000, n: 6, was: 0, avg: 6, ahead: [-1, -1, -1, -1], demand: 7, free: 3, stood: 1, rung: 0, kinds: [1, 0, 0, 0, 0] }
    const v = says(2, 40, 92, 1, 0, 1)
    const next = tick(old, 1001, { n: 1, queued: 0, place: 0, left: 59, under: false, v, kinds: [0, 0, 0, 0, 0] })
    expect([next.demand, next.free, next.stood, next.kinds[0]]).toEqual([7, 3, 1, 1])
    expect(next.ahead[3]).toBe(Math.round(40 + v.each))
  })
})

describe('a goal reached is named first', () => {
  test('before the conversations alone and the ceiling', () => {
    const v = says(0, 95, 92, 0, 3)
    for (const [by, top] of [['talk', 5], ['goal', 0]] as const) {
      const c = counsel({ ...v, by }, 0, top, null, true)
      expect(c).toEqual({ act: 'hold', by: 'goal' })
      expect(sentences({ ...whyOf(v, 0), c }, words('en'))).toEqual(['Add no agents: 95% used, the goal of 92% is reached'])
    }
  })
})

// The plugin itself, on a made up engine.
const START = Date.UTC(2030, 0, 7, 9)
const MIN = 60_000
const HOUR = 60 * MIN
const iso = (ms: number) => new Date(ms).toISOString()
async function manual($: any, on: any, agents: string[], kept: Record<string, unknown> = {}) {
  const clock = mock.clock(on, { now: START })
  const held = new Map<string, any>()
  on('store.set', { key: /./ }, async (_: any, e: any, next: any) => {
    const ran = await next(e)
    if (ran?.value?.isSet !== false && ran?.isSet !== false) held.set(e.key, JSON.parse(JSON.stringify(e.value)))
    return ran
  })
  mock.store(on, { cfg: { mode: 'manual' }, cal: { r: 0, b0: 8, s: [0, 0, 0, 0, 0] }, ...kept })
  const seen = { toasts: [] as string[], line: '' }
  let limits: unknown[] = []
  on('agent.list', () => ({ value: agents.map(id => ({ id, status: 'running' })) }))
  on('session.usage', () => ({ value: { startedAt: START, context: {}, rateLimits: limits } }))
  on('command.register', () => ({ value: { command: 'rubaduck' } }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('session.measure', (_: any, e: any) => ({ changed: e.changed }))
  on('ui.toast', (_: any, e: any) => { seen.toasts.push(e.text); return { value: undefined } })
  on('ui.status', (_: any, e: any) => { seen.line = e.text; return { value: undefined } })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const measure = async (p: number) => {
    limits = [
      { kind: 'five_hour', percentUsed: p, resetsAt: iso(START + 3 * HOUR) },
      { kind: 'seven_day', percentUsed: 30, resetsAt: iso(START + 90 * HOUR) },
    ]
    await $.session.measure({ context: {}, rateLimits: limits, changed: ['rateLimits'] })
    await clock.advance(2_000)
  }
  const pass = async (minutes: number, p: number) => {
    for (let t = 0; t < minutes; t++) {
      await clock.advance(MIN - 2_000)
      await measure(p)
    }
  }
  return { seen, pass, say: () => held.get('say'), kept: (k: string) => held.get(k) }
}

for (const agents of [[], ['a']]) {
  test(`what a script reads never asks for fewer with ${agents.length} at work`, async ($: any, on: any) => {
    const { pass, say } = await manual($, on, agents)
    for (const p of [40, 85, 93, 100]) {
      await pass(3, p)
      expect(say().advice).not.toBe('fewer')
      expect(say().advice).not.toBe('fine')
    }
  })
}

for (const [was, now] of [[4, 0], [0, 4]] as const) {
  test(`just after ${was} agents became ${now} the advice, its reason and the forecast are of ${now}`, async ($: any, on: any) => {
    const agents = Array.from({ length: was }, (_, i) => `a${i}`)
    const { seen, pass, say } = await manual($, on, agents)
    await pass(30, 40)
    agents.splice(0, agents.length, ...Array.from({ length: now }, (_, i) => `b${i}`))
    await pass(1, 40)
    const told = say()
    // Three hours left less half an hour, 8 an hour an agent: four of them run over, none stays well under.
    expect(told.end > 95).toBe(now === 4)
    expect(told.advice === 'more').toBe(now === 0)
    expect(seen.line).toContain(told.end > 100 ? '>100% at reset' : `${told.end}% at reset`)
    if (now === 4) expect(told.why).toContain('>100% at the reset')
  })
}

test('add no agents is advice of its own, with a toast, said again by the same rules as others', async ($: any, on: any) => {
  const { seen, pass, say } = await manual($, on, [])
  const none = () => seen.toasts.filter(x => x.startsWith('Add no agents'))
  await pass(20, 95)
  expect(say().advice).toBe('hold')
  expect(say().why).toBe('Add no agents: 95% used, the goal of 92% is reached')
  expect(none()).toEqual(['Add no agents: 95% used, the goal of 92% is reached'])
  // The same advice is not said twice.
  await pass(30, 96)
  expect(none().length).toBe(1)
})

test('the Chinese says about once', () => {
  expect(LANGS.includes('zh')).toBe(true)
  const said = Object.values(words('zh')).map(x => (typeof x === 'function' ? (x as (...a: string[]) => string)('8', '9', '7', '6') : x))
  expect(said.filter(x => /约[为]? ?≈/.test(x))).toEqual([])
})

const T = 30_000_000
const OPEN: Open = { t: T, n: 0, was: 0, ahead: [-1, -1, -1, -1], demand: 0, free: 0, stood: 0, rung: 0, kinds: [0, 0, 0, 0, 0] }
/** A closed row: `marks`, and the age of its last number. */
const row = (marks: number, age = 0, r = T): Row => [r, 100, 30, 0, 2, 0, 5, 0, 0, 1, marks, 92, 0, 0, 0, 0, 0, 0, 0, 300, age, 0]

describe('what aux keeps of a window', () => {
  test('an old last number is what the row marks, not its age: a window that ran out has none', () => {
    expect(entry(OPEN, row(0, 29), T - 300)[15] & 16).toBe(0)
    expect(entry(OPEN, row(STALE, 29), T - 300)[15] & 16).toBe(16)
  })
  test('a second early close of the same window is kept, the same one heard twice is not', () => {
    const [one, two] = [entry(OPEN, row(EARLY), T - 300), entry(OPEN, row(EARLY), T - 200)]
    const first = note(undefined, one)!
    expect(note(first, one)).toBe(undefined)
    const both = note(first, two)!
    expect(both.length).toBe(2)
    expect(isAux(both)).toBe(true)
    // What was saved without the minute the window began at is still read, and not taken twice.
    const old = [one.slice(0, 16) as unknown as Aux]
    expect(isAux(old)).toBe(true)
    expect(note(old, two)).toBe(undefined)
  })
})

describe('a percent that fell inside its window is no other account', () => {
  const five = { r: T + 200, p: 50 }
  const week = { r: T + 5000, p: 30 }
  const open = step(undefined, T, { m: 1, n: 1, sessions: 1 }, { five, week, fresh: true }).win!
  const closed = (next: typeof five, w = week) => {
    const x = step(open, T + 5, { m: 1, n: 1, sessions: 1 }, { five: next, week: w, fresh: true }).ended!
    return rowOf(x, 'auto')
  }
  /** Rows that teach how sure a forecast is, and ten days of the week watched. */
  const past = Array.from({ length: 10 }, (_, i) => {
    const x = row(0, 0, T - 300 * (20 - i))
    x[3] = 5
    x[13] = 10
    x[12] = 8
    return x
  })
  const now = { from: T - 120, t: T, ws: 4 } as Win
  test('the history goes on after a fall, and begins anew after another account', () => {
    const fell = closed({ r: five.r, p: 30 })
    const other = closed({ r: T + 260, p: 3 }, { r: T + 900, p: 1 })
    expect([fell[10] & EARLY, other[10] & EARLY]).toEqual([EARLY, EARLY])
    const [all, after, anew] = [spread(past, 10), spread([...past, fell], 10), spread([...past, other], 10)]
    expect(after).toBe(all)
    expect(anew === all).toBe(false)
    expect(weekPace([...past, fell], now) === null).toBe(false)
    expect(weekPace([...past, other], now)).toBe(null)
    expect(fell.length).toBe(other.length)
  })
})

test('two falls in one window leave two entries in aux', async ($: any, on: any) => {
  const { pass, kept } = await manual($, on, ['a'])
  for (const p of [60, 40, 20]) await pass(2, p)
  expect(kept('aux').filter((x: number[]) => x[15]! & 1).length).toBe(2)
  expect(kept('hist').rows.filter((x: number[]) => x[10]! & EARLY).length).toBe(2)
  expect(isHist020(kept('hist'))).toBe(true)
})

/** The checks of 0.2.0 on `hist` (branch r-0-2, shape.ts), as they are: what they refuse, it would put aside. */
const isHist020 = (x: any) => {
  const num = (q: unknown) => typeof q === 'number' && Number.isFinite(q)
  const nums = (q: any, size: number) => Array.isArray(q) && q.length === size && q.every(num)
  return (
    typeof x === 'object' && x !== null && !Array.isArray(x) &&
    Array.isArray(x.rows) && x.rows.every((q: any) => Array.isArray(q) && q.length >= 22 && q.every(num)) &&
    Array.isArray(x.weeks) && x.weeks.every((q: any) => nums(q, 4)) &&
    Array.isArray(x.resets) && x.resets.every((q: any) => nums(q, 2))
  )
}

describe('two windows of one reset', () => {
  const R = 10300
  const closed = (marks: number, more: Partial<Record<number, number>> = {}, r = R): Row => {
    const x = row(marks, 0, r)
    for (const [i, v] of Object.entries(more)) x[Number(i)] = v!
    return x
  }
  const all = (rows: Row[]) => rows.reduce<Hist | undefined>((h, x) => record(h, x, R) ?? h, undefined)!
  const past = Array.from({ length: 9 }, (_, i) => closed(0, { 3: 4, 12: 6, 13: 10, 19: 300 }, 7000 + i * 300))
  const now = { from: 10200, t: 10250, ws: 0 } as Win
  test('another account after a fall is still seen', () => {
    const h = all([...past, closed(EARLY | 8, { 3: 1 }), closed(EARLY, { 3: 1 })])
    expect(h.rows.length).toBe(11)
    expect(spread(h.rows, 20)).toBe(spread([], 20))
    expect(weekPace(h.rows, now)).toBe(null)
  })
  test('each early close is kept, one heard twice is not, and 0.2.0 reads the result', () => {
    const [one, two] = [closed(EARLY | 8, { 1: 60, 14: 0, 19: 300 }), closed(EARLY | 8, { 1: 30, 14: 5, 19: 240 })]
    const h = all([one, two])
    expect(h.rows.length).toBe(2)
    expect(record(h, [...one] as Row, R)).toBe(undefined)
    expect(record(h, [...two] as Row, R)).toBe(undefined)
    // The end at the reset itself is one, whoever tells of it.
    const ended = all([one, closed(0, { 1: 80 })])
    expect(record(ended, closed(0, { 1: 81, 19: 299 }), R)).toBe(undefined)
    expect(isHist020(JSON.parse(JSON.stringify(all([one, two, closed(EARLY), closed(0)]))))).toBe(true)
  })
})

/** Prices of `b` an hour of talk and `c` an hour of an agent, as sure as can be. */
const calOf = (b: number, c: number): Cal => ({ r: -1, b0: 0, s: [1e6, 0, 1e6, b * 1e6, c * 1e6] })
const SET = { target: 92, agents: 5, week: 98 }
const winAt = (now: number, more: Partial<Win> = {}) =>
  ({ r: 300, from: 0, p0: 0, t: now, p: 50, at: now, m: 1, n: 0, H: now / 60, A: 0, Ha: now / 60, Aa: 0, seg: [0, 0, 0, 0], s: [0, 0, 0, 0, 0], alone: [0, 0], goal: 92, full: 0, hour: null, w: { r: 9000, p: 50 }, ws: 0, top: 0, ss: 1, did: [0, 0, 0, 0], busy: 0, mode: 2, cap: 0, ...more }) as Win
const toldOf = (win: Win, cal: Cal, now: number, n: number, set = SET) => {
  const v = judge(win, cal, undefined, now, n, set) as Known
  const c = counsel(v, n, set.agents, null, win.p >= set.target)
  return { v, txt: sentences({ c, v, parked: 0, wait: null, goal: set.target, top: set.agents, used: win.p, week: null }, words('en')).join(' ') }
}

describe('the conversation alone is a reason only when the numbers say so', () => {
  test('not beside a forecast of 64 % at a goal of 92 %', () => {
    const { v, txt } = toldOf(winAt(180, { H: 3, Ha: 3, A: 1, Aa: 1, alone: [0.5, 11] }), calOf(5, 17), 180, 0)
    expect(Math.round(v.end)).toBe(64)
    expect(v.by).toBe('goal')
    expect(txt).toBe('Add no agents: ≈64% at the reset, one more would pass the goal of 92%')
  })
  test('on random states', () => {
    let seed = 1
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    const wrong: string[] = []
    let said = 0
    for (let i = 0; i < 40000; i++) {
      const now = 5 + rnd() * 294
      const n = Math.floor(rnd() * 6)
      const set = { target: 50 + Math.floor(rnd() * 50), agents: 1 + Math.floor(rnd() * 8), week: 98 }
      const A = rnd() * 20
      const win = winAt(now, { p: Math.floor(rnd() * 101), A, Aa: A, n, alone: [rnd() * 3, rnd() * 60] })
      const { v, txt } = toldOf(win, calOf(rnd() * 15, 0.05 + rnd() * 20), now, n, set)
      if (!/conversation alone/.test(txt)) continue
      said += 1
      if (v.used + v.talk * v.left < set.target - 1e-9) wrong.push(txt)
    }
    expect(said > 0).toBe(true)
    expect(wrong.slice(0, 3)).toEqual([])
  })
})

describe('a session asleep says the number from before the fall', () => {
  const R = 10120
  const crew = { m: 1, n: 3, sessions: 1 }
  const week = { r: 19000, p: 50 }
  test('it raises nothing, closes nothing and leaves no records', () => {
    const closes: Row[] = []
    let win = step(undefined, 10000 - 180, crew, { five: { r: R, p: 0 }, week, fresh: true }).win!
    const tell = (t: number, p: number, more: Partial<Seen> = {}) => {
      const x = step(win, t, crew, { five: { r: R, p }, week, fresh: true, moved: true, ...more })
      if (x.ended) closes.push(rowOf(x.ended, 'auto'))
      win = x.win!
    }
    const T0 = 10000 - 180
    for (let k = 1; k <= 60; k++) tell(T0 + k, k)
    for (let k = 61; k <= 290; k++) {
      tell(T0 + k, Math.round(5 + (k - 61) / 5))
      // From the timer, or said again with no request of its own.
      if (k % 5 === 0) tell(T0 + k + 0.5, 60, k % 10 === 0 ? { fresh: false, moved: false } : { moved: false })
    }
    expect(closes.length).toBe(1)
    expect(win.p).toBe(51)
    // A fresh answer still raises it, and a fresh lower one still closes it.
    tell(T0 + 295, 60)
    expect(win.p).toBe(60)
    tell(T0 + 296, 20)
    expect([closes.length, win.p]).toEqual([2, 20])
  })
  test('without a fall a number heard again is taken as before', () => {
    const first = step(undefined, 10000, crew, { five: { r: R, p: 10 }, week, fresh: true }).win!
    expect(step(first, 10001, crew, { five: { r: R, p: 30 }, week, fresh: false }).win!.p).toBe(30)
  })
})

test('the percent used is never over 100', () => {
  const win = winAt(200, { p: 97, at: 186, n: 5, H: 3.33, A: 10, Ha: 3.1, Aa: 8.83 })
  const v = judge(win, calOf(2, 10), undefined, 200, 5, SET) as Known
  expect(v.used).toBe(100)
  expect(v.full).toBe(0)
})

test('with no prices aux records no forecast and no step, though the week is spent', () => {
  const win = winAt(130, { p: 4, H: 2.1, Ha: 2.1, w: { r: 9000, p: 98 }, n: 3 })
  const v = judge(win, undefined, undefined, 130, 3, SET)
  expect(v.know).toBe(true)
  const seen = tick(undefined, 130, { n: 3, queued: 0, place: 0, left: 170, under: true, v, kinds: [0, 0, 0, 0, 0] })
  expect([seen.ahead, seen.rung]).toEqual([[-1, -1, -1, -1], 0])
})
