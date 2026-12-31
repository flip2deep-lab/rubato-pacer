import { describe, expect, mock } from 'claude-code/testing'

import { SPENT, offer, reason, trust, accept, refuse, lose } from './trust'
import type { Trust } from './trust'
import type { Aux } from './aux'
import type { Hist, Row } from './shape'
import { test } from './long'

const any = (x: unknown) => x as any
const R = (i: number) => 1_000_000 + i * 300
const NONE: Trust = { since: 0, no: 0, back: 0, done: 0, lost: 0 }
/** A window: what it ended at, what was forecast 2 and 1 h before, and the rest by name. */
type W = { used?: number; a2?: number; a1?: number; why?: number; stood?: number; started?: number; turns?: number; mode?: number; full?: number; fact?: number; from?: number }
function record(list: W[]): { hist: Hist; aux: Aux[] } {
  const rows: Row[] = []
  const aux: Aux[] = []
  list.forEach((w, i) => {
    const used = w.used ?? 80
    rows.push([R(i), used, 40, 5, w.mode ?? 2, w.full ?? 0, 3, 9, 5, 1, 0, 92, 0, 0, w.from ?? 0, 0, w.started ?? 0, w.turns ?? 0, 0, 300, 2, 0] as any)
    aux.push([R(i), -1, -1, w.a2 ?? used, w.a1 ?? used, 0, 0, w.stood ?? 0, 0, w.turns ?? 0, 0, 0, 0, 0, 0, w.why ?? 0, R(i) - 300, ...(w.fact === undefined ? [] : [w.fact])] as any)
  })
  return { hist: { rows, weeks: [], resets: [] }, aux }
}
const offered = (list: W[], t: Partial<Trust> = {}) => {
  const { hist, aux } = record(list)
  return offer(hist, aux, { ...NONE, ...t })
}
const back = (list: W[], t: Partial<Trust> = {}, open?: Parameters<typeof reason>[2]) => {
  const { hist, aux } = record(list)
  return reason(hist, aux, open, { ...NONE, since: 1, ...t })
}
const LOG = { mode: 0, why: 2 }

describe('when auto is offered', () => {
  test('after three counted windows with both forecasts within ten points', () => {
    expect(offered([LOG, LOG])).toEqual({ yes: false, left: 1, quiet: 0 })
    expect(offered([LOG, LOG, LOG]).yes).toBe(true)
    expect(offered([LOG, LOG, { ...LOG, a2: 91 }]).yes).toBe(false)
    expect(offered([LOG, LOG, { ...LOG, a1: 69 }]).left).toBe(3)
    expect(offered([{ ...LOG, a1: 30 }, LOG, LOG, { ...LOG, a2: 90, a1: 70 }]).yes).toBe(true)
  })
  test('a forecast over the full limit is read as the full limit', () => {
    expect(offered([LOG, LOG, { ...LOG, used: 100, a2: 140, a1: 115 }]).yes).toBe(true)
  })
  test('windows that are not counted are neither good nor bad', () => {
    // Closed early, watched too little, an old number, no forecast; the mode and room nobody asked for do count.
    const odd: W[] = [1, 4, 16].map(why => ({ why, a1: 10 }))
    expect(offered([LOG, LOG, ...odd, { a1: -1 }, LOG]).yes).toBe(true)
    expect(offered([...odd, LOG, LOG]).left).toBe(1)
    expect(offered([LOG, LOG, { why: 2 | 8 }]).yes).toBe(true)
  })
  test('a no keeps silence for ten windows', () => {
    const three = [LOG, LOG, LOG]
    expect(offered(three, { no: R(2) + 1 })).toEqual({ yes: false, left: 0, quiet: 10 })
    expect(offered([...three, ...Array(9).fill(LOG)], { no: R(2) + 1 }).quiet).toBe(1)
    expect(offered([...three, ...Array(10).fill(LOG)], { no: R(2) + 1 }).yes).toBe(true)
  })
  test('after a return three good windows are wanted anew, and the window of the return is not one', () => {
    // The return came inside the second window: its reset is past the minute of it.
    expect(offered([LOG, LOG, LOG], { back: R(1) - 30, done: R(1) })).toEqual({ yes: false, left: 2, quiet: 0 })
    expect(offered([LOG, LOG, LOG, LOG], { back: R(1) - 30, done: R(1) }).left).toBe(1)
  })
  test('a window with little spent had nothing to foretell: neither good nor bad', () => {
    const idle = { used: 3, a2: 12, a1: 11 }
    expect(offered([idle, { used: 2, a2: 13, a1: 13 }, { used: 4, a2: 11, a1: 11 }])).toEqual({ yes: false, left: 3, quiet: 0, skip: 'little' })
    expect(offered([LOG, LOG, idle, LOG]).yes).toBe(true)
    expect(offered([LOG, LOG, { used: SPENT, a2: SPENT, a1: SPENT }]).yes).toBe(true)
    expect(offered([LOG, LOG, { used: SPENT - 1, a2: SPENT - 1, a1: SPENT - 1 }]).left).toBe(1)
    expect(back([{ used: 3, a1: 30 }, { used: 3, a1: 30 }])).toBe(null)
  })
  test('what a window spent is what it gained while watched, and the last one not counted says why', () => {
    const late = { from: 40, used: 41, a2: 45, a1: 43 }
    expect(offered([late, late, late])).toEqual({ yes: false, left: 3, quiet: 0, skip: 'little' })
    expect(offered([{ ...late, used: 40 + SPENT, a2: 55, a1: 55 }]).left).toBe(2)
    expect(offered([LOG, { why: 1 }]).skip).toBe('early')
    expect(offered([LOG, { why: 4 }]).skip).toBe('short')
    expect(offered([LOG, { why: 16 }]).skip).toBe('stale')
    expect(offered([LOG, { a1: -1 }]).skip).toBe('blind')
    expect(offered([LOG, LOG], { done: R(1) }).skip).toBe('back')
    expect(offered([LOG]).skip).toBe(undefined)
    expect(back([{ from: 40, used: 41, a1: 70 }, { from: 40, used: 41, a1: 70 }])).toBe(null)
  })
  test('the fact of a window is what it is reckoned to have spent by its close, where that is told', () => {
    expect(offered([LOG, LOG, { ...LOG, used: 75, fact: 90, a2: 90, a1: 90 }]).yes).toBe(true)
    expect(offered([LOG, LOG, { ...LOG, used: 75, a2: 90, a1: 90 }]).left).toBe(3)
    expect(back([{ used: 75, fact: 90, a1: 90 }, { used: 75, fact: 90, a1: 90 }])).toBe(null)
  })
})

describe('when auto goes back to log', () => {
  test('nothing wrong, nothing said', () => expect(back([{}, {}, {}])).toBe(null))
  test('the full limit in a window where agents were started from the queue', () => {
    expect(back([{ used: 100, full: 20, started: 1 }])).toBe('full')
    expect(back([{ used: 100, full: 20 }])).toBe(null)
    expect(back([], {}, { r: R(1), full: true, started: 2, turns: 0, stood: 0 })).toBe('full')
    expect(back([], {}, { r: R(1), full: true, started: 0, turns: 0, stood: 0 })).toBe(null)
    // Another account's end is no full limit of ours.
    expect(back([{ used: 100, started: 1, why: 1 }])).toBe(null)
  })
  test('the forecast of one hour off by more than ten in two counted windows of three', () => {
    expect(back([{ a1: 95 }, {}, {}])).toBe(null)
    expect(back([{ a1: 95 }, {}, { a1: 60 }])).toBe('miss')
    expect(back([{ a1: 95 }, {}, {}, { a1: 60 }])).toBe(null)
    expect(back([{ a1: 95 }, { a1: 95, why: 4 }, {}])).toBe(null)
    expect(back([{ a1: 95 }, { a1: 95 }], { since: R(1) - 1 })).toBe(null)
  })
  test('more than three turns of its own, a queue that stood over ten minutes, a task lost', () => {
    expect([back([{ turns: 3 }]), back([{ turns: 4 }])]).toEqual([null, 'turns'])
    expect([back([{ stood: 10 }]), back([{ stood: 11 }])]).toEqual([null, 'stood'])
    expect(back([], { lost: 1 })).toBe('lost')
    expect(back([], {}, { r: R(1), full: false, started: 0, turns: 4, stood: 0 })).toBe('turns')
    expect(back([], {}, { r: R(1), full: false, started: 0, turns: 0, stood: 12 })).toBe('stood')
  })
  test('what was before auto was turned on, and the window already answered for, do not count', () => {
    expect(back([{ turns: 4 }], { since: R(0) + 1 })).toBe(null)
    expect(back([], { done: R(1) }, { r: R(1), full: false, started: 0, turns: 4, stood: 0 })).toBe(null)
    expect(back([{ turns: 4 }], { done: R(0) })).toBe(null)
    expect(back([{ mode: 0, turns: 4 }])).toBe(null)
  })
})

/** The store of a session, as the look reads and writes it. */
function store(kept: Record<string, unknown>) {
  const held = new Map(Object.entries(kept))
  const $ = any({ clock: { after: () => ({ cancel: () => {} }) }, store: {
    get: async (k: string, o?: object) => (o ? { value: held.get(k), version: 1 } : held.get(k)),
    set: async (k: string, v: unknown) => { held.set(k, v); return { isSet: true } },
  } })
  return { $, get: (k: string): any => held.get(k) }
}

describe('the look', () => {
  const { hist, aux } = record([{ turns: 4 }])
  test('in auto: the return is told once, with the reset to wait for at the full limit', async () => {
    const s = store({ hist, aux, trust: { ...NONE, since: 1 } })
    expect((await trust(s.$, R(1), 'auto')).back).toEqual({ why: 'turns', after: null })
    expect(s.get('trust').back).toBe(R(1))
    const full = store({ win: { r: R(2), p: 100, did: [1, 1, 0, 0] }, trust: { ...NONE, since: 1 } })
    expect((await trust(full.$, R(1), 'auto')).back).toBe(null)
  })
  test('the first look in auto counts from itself', async () => {
    const s = store({ hist, aux })
    expect((await trust(s.$, R(5), 'auto')).back).toBe(null)
    expect(s.get('trust').since).toBe(R(5))
  })
  test('in log: the offer and what is left; yes, no and a lost task are kept', async () => {
    const good = record([LOG, LOG, LOG])
    const s = store({ ...good })
    expect(await trust(s.$, R(3), 'log')).toEqual({ back: null, offer: true, left: 0, quiet: 0 })
    await refuse(s.$, R(3))
    expect((await trust(s.$, R(3), 'log')).quiet).toBe(10)
    await accept(s.$, R(4))
    await lose(s.$, 2)
    expect(s.get('trust')).toEqual({ ...NONE, since: R(4), lost: 2 })
    expect((await trust(s.$, R(5), 'auto')).back).toEqual({ why: 'lost', after: null })
    expect(s.get('trust').lost).toBe(0)
  })
})

const MIN = 60_000
const START = Date.UTC(2030, 0, 7, 9)
const CAL = { r: 0, b0: 8, s: [0, 0, 0, 0, 0] }

/** A session with the plugin in it, the store watched. */
async function session($: any, on: any, kept: Record<string, unknown>) {
  const clock = mock.clock(on, { now: START })
  const held = new Map<string, any>(Object.entries(kept))
  on('store.set', { key: /./ }, async (_: any, e: any, next: any) => {
    const ran = await next(e)
    if (ran?.value?.isSet !== false && ran?.isSet !== false) held.set(e.key, JSON.parse(JSON.stringify(e.value)))
    return ran
  })
  mock.store(on, kept)
  const w = { clock, agents: [] as string[], limits: [] as unknown[], toasts: [] as string[], started: [] as any[], join: undefined as undefined | (() => void), get: (k: string): any => held.get(k) }
  on('agent.list', () => ({ value: w.agents.map(id => ({ id, status: 'running' })) }))
  on('session.usage', () => ({ value: { startedAt: START, context: {}, rateLimits: w.limits } }))
  on('session.surfaces', () => ({ value: ['desktop'] }))
  on('agent.limits', () => ({ value: { concurrent: 64, depth: 3, isBackgroundEnabled: true } }))
  on('agent.call', (_: any, e: any) => { w.started.push(e); w.join?.(); return { value: { result: { status: 'async_launched', agentId: 'q' } } } })
  on('tool.call', () => ({ result: {} }))
  on('tool.check', () => ({ decision: 'allow' }))
  on('command.register', () => ({ value: { command: 'rubaduck' } }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('session.end', (_: any, e: any) => ({ sessionId: e.sessionId }))
  on('session.measure', (_: any, e: any) => ({ changed: e.changed }))
  on('session.append', (_: any, e: any, next: any) => next(e))
  on('prompt.submit', (_: any, e: any) => ({ text: e.text }))
  on('ui.toast', (_: any, e: any) => { w.toasts.push(e.text); return { value: undefined } })
  on('ui.status', () => ({ value: undefined }))
  on('ui.render', () => ({ type: 'Box', props: {} }) as never)
  const limits = (p: number) => [
    { kind: 'five_hour', percentUsed: p, resetsAt: new Date(START + 180 * MIN).toISOString() },
    { kind: 'seven_day', percentUsed: 30, resetsAt: new Date(START + 90 * 60 * MIN).toISOString() },
  ]
  w.limits = limits(20)
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(2_000)
  const measure = async (p: number) => {
    w.limits = limits(p)
    await $.session.measure({ context: {}, rateLimits: w.limits, changed: ['rateLimits'] })
    await clock.advance(2_000)
  }
  const agent = (name: string) =>
    $.tool.call({ tool: 'Agent', description: name, prompt: name, subagent_type: 'scout', model: 'haiku' })
  return { w, measure, agent, now: () => clock.now(), say: async (args: string) => (await $.command.run({ command: 'rubaduck', args })).text as string }
}

const BAND = {
  plugin: 'rubaduck', component: 'AbovePrompt', surface: 'terminal',
  props: { hasSurvey: false, isCollapsed: false, isWorking: false, maxRows: 10, columns: 80, scroll: { offset: 0, bodyRows: 10 } },
} as const

describe('wired in', () => {
  // Three good windows of a time long past.
  const good = record([LOG, LOG, LOG])

  test('the offer stands above the prompt; yes turns auto on', async ($, on) => {
    const s = await session(any($), on, { ...good })
    const ui = await any($).ui.mount(BAND)
    expect(await ui.find({ type: 'Text', text: /start agents itself/ })).toBeDefined()
    await ui.press({ key: 'trust-yes' })
    await s.w.clock.advance(2_000)
    expect(s.w.get('cfg')).toEqual({ mode: 'auto' })
    expect(s.w.get('trust').since).toBeGreaterThan(0)
    expect(await ui.find({ key: 'trust-yes' })).toBe(undefined)
    await ui.unmount()
  })

  test('no keeps the mode and brings silence, which /rubaduck counts', async ($, on) => {
    const s = await session(any($), on, { ...good })
    const ui = await any($).ui.mount(BAND)
    await ui.press({ key: 'trust-no' })
    await s.w.clock.advance(2_000)
    expect(s.w.get('cfg')).toBe(undefined)
    expect(await ui.find({ key: 'trust-yes' })).toBe(undefined)
    expect(await s.say('')).toContain('not offered for 10 more windows')
    await ui.unmount()
  })

  test('/rubaduck says how many good windows are wanted', async ($, on) => {
    const s = await session(any($), on, { ...record([LOG]) })
    expect(await s.say('')).toContain('after 2 more windows')
  })

  test('/rubaduck says why the last window was not counted', async ($, on) => {
    const s = await session(any($), on, { ...record([LOG, { used: 3 }]) })
    expect(await s.say('')).toContain(`under ${SPENT}%`)
  })

  test('the full limit sends auto back to log; the queue waits for the reset, then goes one a minute', { timeoutMs: 30_000 }, async ($, on) => {
    const s = await session(any($), on, { cfg: { mode: 'auto' }, cal: CAL })
    s.w.agents = ['a', 'b', 'c', 'd', 'e']
    await s.agent('first')
    s.w.agents = []
    await s.measure(21)
    expect(s.w.started.length).toBe(1)
    s.w.agents = ['a', 'b', 'c', 'd', 'e']
    for (const name of ['second', 'third', 'fourth']) await s.agent(name)
    await s.measure(100)
    expect(s.w.get('cfg').mode).toBe('log')
    expect(s.w.toasts.filter(x => x.includes('Back to log')).length).toBe(1)
    await s.w.clock.advance(60 * MIN)
    expect(s.w.started.length).toBe(1)
    await s.w.clock.advance(120 * MIN)
    const at = s.w.started.length
    await s.w.clock.advance(MIN)
    expect(s.w.started.length - at).toBeLessThanOrEqual(1)
    await s.w.clock.advance(4 * MIN)
    expect(s.w.started.length).toBe(4)
  })

  test('a person who chooses log lets the whole queue go at once', async ($, on) => {
    const s = await session(any($), on, { cfg: { mode: 'auto' }, cal: CAL })
    s.w.agents = ['a', 'b', 'c', 'd', 'e']
    for (const name of ['first', 'second']) await s.agent(name)
    await s.say('log')
    await s.w.clock.advance(2_000)
    expect(s.w.started.length).toBe(2)
  })

  test('a queue lost with its session counts against auto', async ($, on) => {
    const s = await session(any($), on, { cfg: { mode: 'auto' }, cal: CAL })
    s.w.agents = ['a', 'b', 'c', 'd', 'e']
    await s.agent('first')
    await any($).session.end({ reason: 'other', sessionId: 'x' })
    expect(s.w.get('trust').lost).toBe(1)
  })

  test('the close of a window writes beside the measured number the one reckoned for that minute', async ($, on) => {
    const s = await session(any($), on, { cal: CAL })
    s.w.agents = ['a', 'b', 'c', 'd', 'e']
    for (let p = 22; p <= 40; p += 2) {
      await s.measure(p)
      await s.w.clock.advance(17 * MIN)
    }
    // The last reading 10 minutes before the reset.
    await s.w.clock.advance(Math.max(0, START + 170 * MIN - (await s.now())))
    await s.measure(60)
    await s.w.clock.advance(20 * MIN)
    const row = s.w.get('hist').rows.at(-1)
    const kept = s.w.get('aux').at(-1)
    expect(row[1]).toBe(60)
    expect(kept[17]).toBeGreaterThan(60)
    expect(kept[17]).toBeLessThanOrEqual(100)
  })

  test('no events of agents: a queue that stood with room is seen, and auto goes back to log', async ($, on) => {
    const s = await session(any($), on, { cfg: { mode: 'auto' }, cal: { r: 0, b0: 0.3, s: [1000, 0, 1000, 300, 300] } })
    s.w.agents = ['a', 'b', 'c', 'd', 'e']
    for (let i = 0; i < 60; i++) await s.agent(`t${i}`)
    const ends = new Map<string, number>()
    let t = 0
    s.w.join = () => {
      const id = `q${s.w.started.length}`
      s.w.agents.push(id)
      ends.set(id, t + 3)
    }
    s.w.agents = []
    for (let k = 0; k < 60 * 6 && s.w.get('cfg').mode === 'auto'; k++) {
      await s.w.clock.advance(MIN / 6)
      t += 1 / 6
      for (const [id, at] of ends) if (t >= at) { ends.delete(id); s.w.agents = s.w.agents.filter(x => x !== id) }
    }
    expect(s.w.get('win').aux.stood).toBeGreaterThan(10)
    expect(s.w.get('cfg').mode).toBe('log')
  })
})
