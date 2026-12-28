// What the review of 3294981 asked for: an agent's command left in the background, limits when looks fail or say
// little.
import { expect, mock } from 'claude-code/testing'

import { kindOf } from './load'
import { test } from './long'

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
    clock, agents: [] as string[], still: [] as string[], other: [] as object[], limits: [] as unknown[], turns: 0, told: [] as any[],
    get: (k: string): any => held.get(k),
    keys: () => [...held.keys()],
  }
  on('agent.list', () => ({ value: [...w.agents.map(id => ({ id, status: 'running' })), ...w.still.map(id => ({ id, status: 'waiting' })), ...w.other] }))
  on('session.usage', () => ({ value: { startedAt: START, context: {}, rateLimits: w.limits } }))
  on('command.register', () => ({ value: { command: 'rubaduck' } }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('session.end', (_: any, e: any) => ({ sessionId: e.sessionId }))
  on('session.measure', (_: any, e: any) => ({ changed: e.changed }))
  on('session.state', (_: any, e: any) => ({ status: e.status }))
  on('turn.start', (_: any, e: any) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('prompt.submit', (_: any, e: any) => { w.turns++; w.told.push(e); return { text: e.text } })
  on('model.complete', () => { w.turns++; return { value: undefined } })
  return w
}
const limits = (five: number, reset: number, week = 30) => [
  { kind: 'five_hour', percentUsed: five, resetsAt: iso(reset) },
  { kind: 'seven_day', percentUsed: week, resetsAt: iso(START + 90 * HOUR) },
]
const START_SESSION = { cwd: '/', surface: 'desktop', isInteractive: true }
const any = (x: unknown) => x as any

/** A window at 40 %, three hours left, every hour at 8: one agent fits. */
const CAL = { r: 0, b0: 8, s: [0, 0, 0, 0, 0] }
const MIN = 60_000
async function auto($: any, on: any, kept: Record<string, unknown> = {}, first = ['a'], more: { surfaces?: string[]; isInteractive?: boolean; hang?: boolean; limits?: unknown[]; bash?: (e: any) => unknown; ask?: (e: any) => Promise<unknown> } = {}) {
  const w = world(on, { cfg: { mode: 'auto' }, cal: CAL, ...kept })
  const seen = { ran: [] as any[], started: [] as any[], told: w.told, toasts: [] as string[], line: '', notes: [] as any[], answer: { result: { status: 'async_launched', agentId: 'q' } } as any }
  on('tool.call', (_: any, e: any) => { if (e.tool !== 'ListAgents') seen.ran.push(e); return { result: {} } })
  // The permission question stands between the call and the run.
  on('tool.check', async (_: any, e: any) => (await more.ask?.(e)) ?? { decision: 'allow' })
  on('tool.run', (_: any, e: any) => more.bash!(e) as never)
  on('classic.PostToolUse', () => ({}))
  on('agent.spawn', () => ({ model: 'm', agentId: 'z' }))
  on('session.surfaces', () => ({ value: more.surfaces ?? ['desktop'] }))
  on('agent.limits', () => ({ value: { concurrent: 64, depth: 3, isBackgroundEnabled: true } }))
  on('agent.call', (_: any, e: any) => { seen.started.push(e); if (more.hang) return new Promise(() => {}); w.agents.push('q'); return { value: seen.answer } })
  on('ui.toast', (_: any, e: any) => { seen.toasts.push(e.text); return { value: undefined } })
  on('ui.status', (_: any, e: any) => { seen.line = e.text; return { value: undefined } })
  on('session.append', (_: any, e: any, next: any) => { seen.notes.push(e); return next(e) })
  w.limits = more.limits ?? limits(40, START + 3 * HOUR)
  w.agents = first
  await $.session.start({ ...START_SESSION, isInteractive: more.isInteractive ?? true })
  await w.clock.advance(2_000)
  const measure = async (p = 40) => {
    w.limits = limits(p, START + 3 * HOUR)
    await $.session.measure({ context: {}, rateLimits: w.limits, changed: ['rateLimits'] })
    await w.clock.advance(2_000)
  }
  const agent = (more: object = {}) =>
    $.tool.call({ tool: 'Agent', description: 'look', prompt: 'p', subagent_type: 'scout', model: 'haiku', isolation: 'worktree', ...more })
  const say = async (args: string) => (await $.command.run({ command: 'rubaduck', args })).text as string
  return { w, seen, measure, agent, say }
}

async function live($: any, on: any, kept: Record<string, unknown> = {}, agents: string[] = [], given?: unknown[]) {
  const open: ((x: unknown) => void)[] = []
  let nth = 0
  const answer = (e: any) => e.tool === 'Agent' ? Promise.resolve({ result: {} }) : new Promise(done => open.push((out?: unknown) => done(out ?? { result: e.run_in_background ? { backgroundTaskId: `b${nth++}` } : { stdout: 'out' } })))
  const asked: ((x?: unknown) => void)[] = []
  const ask = (e: any) => (String(e.input?.command).startsWith('ask ') ? new Promise(done => asked.push(done)) : Promise.resolve(undefined))
  const x = await auto($, on, { cfg: { mode: 'manual' }, cal: { r: 0, b0: 2, s: [0, 0, 0, 0, 0] }, ...kept }, agents, { bash: answer, ask, ...(given ? { limits: given } : {}) })
  /** Begins a command; what it returns ends it. */
  const start = async (command: string, more: { bg?: boolean; agentId?: string; tool?: string } = {}) => {
    const call = $.tool.call({ tool: more.tool ?? 'Bash', command, ...(more.bg ? { run_in_background: true } : {}), ...(more.agentId ? { agentId: more.agentId } : {}) })
    await x.w.clock.settle()
    const end = open.pop()
    return (out?: unknown) => (end?.(out as never), call)
  }
  /** A command that runs for `takes` minutes; in the background it returns at once. */
  const bash = async (command: string, takes = 0, more: { bg?: boolean; agentId?: string; tool?: string } = {}) => {
    const end = await start(command, more)
    if (!more.bg) await x.w.clock.advance(takes * MIN)
    return end()
  }
  const pass = async (minutes: number) => {
    for (let t = 0; t < minutes; t += 5) {
      await x.w.clock.advance(5 * MIN)
      await x.measure()
    }
  }
  const note = (id: string, status = 'completed') =>
    $.prompt.submit({ text: `<task-id>${id}</task-id><status>${status}</status>`, origin: { kind: 'task-notification' } })
  /** Answers the permission question that stands. */
  const answerAsk = async (out?: unknown) => {
    asked.pop()!(out ?? { decision: 'allow' })
    await x.w.clock.settle()
    return open.pop()
  }
  return { ...x, start, bash, pass, note, answerAsk }
}
const leftAt = (p: number, more: object = {}) => ({
  r: START / MIN + 180, from: START / MIN - 120, p0: 4, t: START / MIN - 1, p, at: START / MIN - 1, m: 0, n: 0, H: 1, A: 6, Ha: 1, Aa: 6,
  seg: [START / MIN - 1, p, 1, 6], s: [0, 0, 0, 0, 0], alone: [0, 0], goal: 92, full: p >= 100 ? START / MIN - 1 : 0, hour: null,
  w: { r: START / MIN + 90 * 60, p: 30 }, ws: 0, top: 3, ss: 1, did: [0, 0, 0, 0], busy: START / MIN - 1, mode: 2, cap: 0, ...more,
})
function breaker(on: any) {
  const down = { name: '' }
  const wrapped: any = (name: string, ...rest: any[]) => {
    const run = rest.pop()
    return on(name, ...rest, (...args: any[]) => {
      if (down.name === name) return { deny: `${name} is down` }
      return run(...args)
    })
  }
  return { down, on: wrapped }
}

const WEEK = 7 * 24 * 60
const NOW = START / MIN

test('a long sleep left in the background is a wait', async ($, on) => {
  const { seen, start, w, measure } = await live(any($), on)
  const end = await start('sleep 300', { bg: true })
  await end()
  await w.clock.advance(4 * MIN)
  await measure()
  expect(seen.line).toContain('waiting for long commands')
})

/** An agent `x` that left `command` in the background and stands `waiting`; its task is `b0`, then `b1`. */
async function parked($: any, on: any, commands = ['npm test'], kept: Record<string, unknown> = {}) {
  const x = await live($, on, kept, ['x'])
  for (const command of commands) await (await x.start(command, { bg: true, agentId: 'x' }))()
  x.w.agents = []
  x.w.still = ['x']
  const waits = async (minutes: number) => {
    await x.w.clock.advance(minutes * MIN)
    await x.measure()
    return /waiting for (tests|long)/.exec(x.seen.line)?.[1] ?? ''
  }
  /** The notification as it joins the agent's own conversation. */
  const told = (id: string) =>
    $.session.append({
      message: { type: 'user', role: 'user', content: [{ type: 'text', text: `<task-notification><task-id>${id}</task-id><status>completed</status></task-notification>` }] },
      door: 'delivery', origin: { kind: 'task-notification' }, agentId: 'x', uuid: `u-${id}`,
    })
  return { ...x, waits, told }
}

test("an agent's wait ends when the end of its command is told to it", async ($, on) => {
  const { waits, told } = await parked(any($), on)
  expect(await waits(5)).toBe('tests')
  await told('b0')
  expect(await waits(5)).toBe('')
})

test("an agent's wait ends when the end of its command is told to the conversation", async ($, on) => {
  const { waits, note } = await parked(any($), on)
  expect(await waits(5)).toBe('tests')
  await note('b0')
  expect(await waits(5)).toBe('')
})

test('an agent with two commands in the background waits till both ended', async ($, on) => {
  const { waits, told } = await parked(any($), on, ['npm test', 'npm test'])
  await told('b0')
  expect(await waits(5)).toBe('tests')
  await told('b1')
  expect(await waits(5)).toBe('')
})

test('told of no end, the wait for a command of an unknown kind is over in half an hour', async ($, on) => {
  const { waits } = await parked(any($), on)
  expect(await waits(25)).toBe('tests')
  expect(await waits(10)).toBe('')
})

test('told of no end, the wait is over at twice what the kind took before, not under ten minutes', async ($, on) => {
  const { waits } = await parked(any($), on, ['npm test'], { cmd: { k: [[kindOf('npm test'), 1200, 3, 0, NOW]], log: [] } })
  expect(await waits(35)).toBe('tests')
  expect(await waits(10)).toBe('')
})

test('told of no end, the wait for a sleep is over a minute after it', async ($, on) => {
  const { waits } = await parked(any($), on, ['sleep 600'])
  expect(await waits(9)).toBe('long')
  expect(await waits(5)).toBe('')
})

/** A task in the queue, then five looks that fail: the store answers nothing. */
async function blind($: any, on: any, five: number, week = 30, fails = 'store.keys') {
  const { down, on: laid } = breaker(on)
  const x = await auto($, laid)
  await x.agent()
  x.w.limits = limits(five, START + 3 * HOUR, week)
  await $.session.measure({ context: {}, rateLimits: x.w.limits, changed: ['rateLimits'] })
  await x.w.clock.advance(2_000)
  expect(x.seen.started.length).toBe(0)
  down.name = fails
  return x
}
const lateWords = (seen: { notes: any[]; told: any[] }) => JSON.stringify([seen.notes, seen.told]).split('waited too long').length - 1

for (const five of [100, 92]) {
  test(`blind looks keep the queue while the five hours are known at ${five} %, till their reset`, async ($, on) => {
    const { w, seen } = await blind(any($), on, five)
    await w.clock.advance(170 * MIN)
    expect(seen.started.length).toBe(0)
    await w.clock.advance(15 * MIN)
    expect(seen.started.length).toBe(1)
    expect(lateWords(seen)).toBe(0)
  })
}

test('blind looks keep the queue by what was known when no limits are told any more', async ($, on) => {
  const { w, seen } = await blind(any($), on, 100)
  w.limits = []
  await w.clock.advance(60 * MIN)
  expect(seen.started.length).toBe(0)
})

test('blind looks let the queue go short of the goal', async ($, on) => {
  const { w, seen } = await blind(any($), on, 91)
  w.agents = ['a', 'b', 'c', 'd', 'e']
  await w.clock.advance(20 * MIN)
  expect(seen.started.length).toBe(1)
})

for (const fails of ['store.keys', 'store.get']) {
  test(`blind looks (${fails}) keep the queue on a spent week, and a task that waited its hour is named`, async ($, on) => {
    const { w, seen } = await blind(any($), on, 40, 99, fails)
    await w.clock.advance(45 * MIN)
    expect([seen.started.length, lateWords(seen)]).toEqual([0, 0])
    await w.clock.advance(30 * MIN)
    expect([seen.started.length, lateWords(seen)]).toEqual([0, 1])
  })
}

test('blind looks and a pause: what the person lets go, goes', async ($, on) => {
  const { w, seen, say } = await blind(any($), on, 97)
  await w.clock.advance(20 * MIN)
  await say('pause 30')
  await w.clock.advance(2 * MIN)
  expect(seen.started.length).toBe(1)
})

test('blind looks and a pause over a spent limit: the queue waits for its reset', async ($, on) => {
  const { w, seen, say } = await blind(any($), on, 100)
  await w.clock.advance(20 * MIN)
  expect(await say('pause 30')).toContain('one a minute')
  await w.clock.advance(2 * MIN)
  expect(seen.started.length).toBe(0)
})

const WEEK_ONLY = [{ kind: 'seven_day', percentUsed: 30, resetsAt: iso(START + 90 * HOUR) }]
/** A closed window of five hours left the weekly reset it ran in; `off`: minutes this account's week is apart. */
const trace = (off = 0) => ({ rows: [], weeks: [], resets: [[NOW + 90 * 60 - WEEK + off, 40]] })

test('with a trace of five hours in this account, their missing is a number not seen: the ceiling holds', { options: { agents: 2 } }, async ($, on) => {
  const { agent, say } = await auto(any($), on, { hist: trace(3) }, ['a', 'b'], { limits: WEEK_ONLY })
  expect((await agent()).deny).toContain('Not an error')
  const told = await say('')
  expect(told).toContain('No usage reading')
  expect(told).not.toContain('not used')
})

test('with a trace of five hours and no number, there is room under the ceiling', { options: { agents: 2 } }, async ($, on) => {
  const { agent } = await auto(any($), on, { hist: trace() }, ['a'], { limits: WEEK_ONLY })
  expect((await agent()).deny).toBe(undefined)
})

test("another account's five hours are no trace of this one's: nobody is held", { options: { agents: 2 } }, async ($, on) => {
  const { agent, say } = await auto(any($), on, { hist: trace(2 * 24 * 60) }, ['a', 'b'], { limits: WEEK_ONLY })
  expect((await agent()).deny).toBe(undefined)
  expect(await say('')).toContain('not used')
})

// A session that has heard no limits cannot tell whose window it is: of the five hours only the limit itself holds.
for (const [name, p, week] of [['the five hours at 97 %', 97, 30]] as const) {
  test(`a new session that has heard no limits holds nobody by ${name} left in the store`, { options: { agents: 3 } }, async ($, on) => {
    const { agent } = await auto(any($), on, { win: leftAt(p, { w: { r: NOW + 90 * 60, p: week } }) }, [], { limits: [] })
    expect((await agent()).deny).toBe(undefined)
  })
}

// A week at its stop costs days to whoever spends past it: it holds till a reading tells.
for (const [name, heard] of [['another week', { kind: 'seven_day', percentUsed: 30, resetsAt: iso(START + 100 * HOUR) }]] as const) {
  test(`no limits heard and the week at its stop in the store: the call is queued, a reading of ${name} lets it go`, { options: { agents: 3 } }, async ($, on) => {
    const { w, seen, agent } = await auto(any($), on, { win: leftAt(50, { w: { r: NOW + 90 * 60, p: 99 } }) }, [], { limits: [] })
    expect((await agent()).deny).toContain('Not an error')
    await w.clock.advance(3 * MIN)
    expect(seen.started.length).toBe(0)
    w.limits = [{ kind: 'five_hour', percentUsed: 10, resetsAt: iso(START + 3 * HOUR) }, heard]
    await any($).session.measure({ context: {}, rateLimits: w.limits, changed: ['rateLimits'] })
    await w.clock.advance(3 * MIN)
    expect(seen.started.length).toBe(1)
  })
}

test('the five hours fell inside their window: the 100 % still said does not hold the queue of blind looks', { options: { agents: 1 } }, async ($, on) => {
  const full = [{ kind: 'five_hour', percentUsed: 100, resetsAt: iso(START + 3 * HOUR) }]
  const { down, on: laid } = breaker(on)
  const { w, seen, agent } = await auto(any($), laid, {}, ['a'], { limits: full })
  expect((await agent()).deny).toContain('Not an error')
  // Only a number that has changed since the last one heard tells of a fall.
  await any($).session.measure({ context: {}, rateLimits: w.limits, changed: ['rateLimits'] })
  w.limits = [{ ...full[0]!, percentUsed: 40 }]
  await any($).session.measure({ context: {}, rateLimits: w.limits, changed: ['rateLimits'] })
  await w.clock.advance(2_000)
  expect([w.get('win').p, w.get('win').fell, seen.started.length]).toEqual([40, true, 0])
  // A session asleep since before the fall goes on saying 100.
  w.limits = full
  down.name = 'store.keys'
  w.agents = []
  for (let i = 0; i < 8; i++) await w.clock.advance(MIN)
  expect(seen.started.length).toBe(1)
})
