import { expect, mock, test } from 'claude-code/testing'

const START = Date.UTC(2030, 0, 7, 9)
const iso = (ms: number) => new Date(ms).toISOString()
const HOUR = 3_600_000

/** The engine beneath: a clock, a store the test can read, agents and limits it can change. */
function world(on: any, kept: Record<string, unknown> = {}) {
  const clock = mock.clock(on, { now: START })
  // The kit's store answers; these watch what lands in it.
  const held = new Map<string, any>(Object.entries(kept))
  on('store.set', { key: /./ }, async (_: any, e: any, next: any) => {
    const ran = await next(e)
    if (ran?.value?.isSet !== false && ran?.isSet !== false) held.set(e.key, JSON.parse(JSON.stringify(e.value)))
    return ran
  })
  on('store.delete', { key: /./ }, async (_: any, e: any, next: any) => {
    const ran = await next(e)
    if (ran?.value?.isDeleted !== false && ran?.isDeleted !== false) held.delete(e.key)
    return ran
  })
  mock.store(on, kept)
  const w = {
    clock, agents: [] as string[], limits: [] as unknown[], turns: 0,
    get: (k: string): any => held.get(k),
    keys: () => [...held.keys()],
  }
  on('agent.list', () => ({ value: w.agents.map(id => ({ id, status: 'running' })) }))
  on('session.usage', () => ({ value: { startedAt: START, context: {}, rateLimits: w.limits } }))
  on('command.register', () => ({ value: { command: 'rubato' } }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('session.end', (_: any, e: any) => ({ sessionId: e.sessionId }))
  on('session.measure', (_: any, e: any) => ({ changed: e.changed }))
  on('session.state', (_: any, e: any) => ({ status: e.status }))
  on('turn.start', (_: any, e: any) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('prompt.submit', () => { w.turns++; return { value: undefined } })
  on('model.complete', () => { w.turns++; return { value: undefined } })
  return w
}
const limits = (five: number, reset: number, week = 30) => [
  { kind: 'five_hour', percentUsed: five, resetsAt: iso(reset) },
  { kind: 'seven_day', percentUsed: week, resetsAt: iso(START + 90 * HOUR) },
]
const START_SESSION = { cwd: '/', surface: 'desktop', isInteractive: true }
const any = (x: unknown) => x as any

test('records a window and closes it by the clock, with no model turn', async ($, on) => {
  const w = world(on)
  await any($).session.start(START_SESSION)
  await any($).turn.start({ text: '', turnId: 't1' })
  w.limits = limits(4, START + 5 * HOUR)
  w.agents = ['a', 'b']
  await any($).session.measure({ context: {}, rateLimits: w.limits, changed: ['rateLimits'] })
  await w.clock.advance(HOUR)
  w.limits = limits(33.5, START + 5 * HOUR, 34)
  await any($).session.measure({ context: {}, rateLimits: w.limits, changed: ['rateLimits'] })
  await w.clock.settle()
  expect(w.get('win').p).toBe(33.5)
  expect(Math.round(w.get('win').A * 10) / 10).toBe(2)
  expect(Math.round(w.get('win').H * 10) / 10).toBe(1)
  await w.clock.advance(5 * HOUR)
  expect(w.get('win')).toBe(undefined)
  const [row] = w.get('hist').rows
  expect(row[1]).toBe(33.5)
  expect(row[3]).toBe(4)
  expect(Math.round(row[7])).toBe(10)
  expect(w.turns).toBe(0)
})

test('an idle session writes nothing', async ($, on) => {
  const w = world(on)
  w.limits = limits(4, START + 5 * HOUR)
  await any($).session.start(START_SESSION)
  await w.clock.advance(60_000)
  const before = JSON.stringify(w.get('win').A)
  await w.clock.advance(HOUR)
  expect(JSON.stringify(w.get('win').A)).toBe(before)
  expect(w.keys().filter(k => k.startsWith('s:')).length).toBe(1)
})

test('counts other sessions while they live, and drops the silent ones', async ($, on) => {
  const now = START / 60_000
  const w = world(on, { 's:other': { t: now, m: 1, n: 3 }, 's:gone': { t: now - 13, m: 1, n: 9 }, 's:bad': 'x' })
  w.limits = limits(4, START + 5 * HOUR)
  await any($).session.start(START_SESSION)
  await w.clock.advance(2_000)
  expect(w.get('win').n).toBe(3)
  expect(w.keys().includes('s:gone')).toBe(false)
  expect(w.keys().includes('s:bad')).toBe(false)
  await w.clock.advance(20 * 60_000)
  expect(w.get('win').n).toBe(0)
})

test('workflow agents are counted until they end', async ($, on) => {
  const w = world(on)
  on('agent.spawn', () => ({ model: 'm', agentId: 'wf' }) as never)
  w.limits = limits(4, START + 5 * HOUR)
  await any($).session.start(START_SESSION)
  await any($).agent.spawn({ prompt: 'p', description: 'd', subagentType: 'x', workflow: { runId: 'wf_1', agentIndex: 1 } })
  await w.clock.advance(2_000)
  expect(w.get('win').n).toBe(1)
  await any($).turn.complete({ turnId: 't', agentId: 'wf', reason: 'answer', answer: '' })
  await w.clock.advance(2_000)
  expect(w.get('win').n).toBe(0)
})

test('broken storage is replaced, and a failing store stops nothing', async ($, on) => {
  const w = world(on, { win: { r: 'x' }, hist: [1], cfg: 5 })
  w.limits = limits(4, START + 5 * HOUR)
  await any($).session.start(START_SESSION)
  await w.clock.advance(2_000)
  expect(w.get('win').p).toBe(4)
})

test('a store that always fails lets every event through', async ($, on) => {
  const clock = mock.clock(on, { now: START })
  for (const name of ['store.get', 'store.set', 'store.keys', 'store.delete', 'agent.list', 'session.usage']) {
    any(on)(name, () => { throw new Error('down') })
  }
  on('command.register', () => ({ value: { command: 'rubato' } }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('turn.start', (_, e) => ({ turnId: e.turnId }))
  on('agent.spawn', () => ({ model: 'm', agentId: 'a1' }) as never)
  expect(await any($).session.start(START_SESSION)).toEqual({ cwd: '/' })
  expect((await any($).turn.start({ text: '', turnId: 't1' })).turnId).toBe('t1')
  expect((await any($).agent.spawn({ prompt: 'p', description: 'd', subagentType: 'x' })).agentId).toBe('a1')
  await clock.advance(HOUR)
})

test('/rubato tells the state; forget erases it and stays silent', async ($, on) => {
  const w = world(on)
  w.limits = limits(47, START + 2 * HOUR)
  await any($).session.start(START_SESSION)
  await w.clock.advance(2_000)
  const told = (await any($).command.run({ command: 'rubato', args: '' })).text
  expect(told).toContain('47% used, resets in 2 h 00 min')
  expect(told).toContain('Week: 30% used')
  await any($).command.run({ command: 'rubato', args: 'forget' })
  expect(w.keys().length).toBe(0)
  await any($).turn.start({ text: '', turnId: 't1' })
  await w.clock.advance(HOUR)
  expect(w.keys().length).toBe(0)
  await any($).command.run({ command: 'rubato', args: 'log' })
  await w.clock.advance(HOUR / 6)
  expect(w.get('win').p).toBe(47)
})
