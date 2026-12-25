import { expect, mock, test } from 'claude-code/testing'

import { kindOf } from './load'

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
  on('command.register', () => ({ value: { command: 'rubato' } }))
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

/** A window at 40 %, three hours left, every hour at 8: one agent fits. */
const CAL = { r: 0, b0: 8, s: [0, 0, 0, 0, 0] }
const MIN = 60_000
async function auto($: any, on: any, kept: Record<string, unknown> = {}, first = ['a'], more: { surfaces?: string[]; isInteractive?: boolean; hang?: boolean; limits?: unknown[]; bash?: (e: any) => unknown; ask?: (e: any) => Promise<unknown> } = {}) {
  const w = world(on, { cfg: { mode: 'auto' }, cal: CAL, ...kept })
  const seen = { ran: [] as any[], started: [] as any[], told: w.told, toasts: [] as string[], line: '', notes: [] as any[], answer: { result: { status: 'async_launched', agentId: 'q' } } as any }
  on('tool.call', (_: any, e: any) => { seen.ran.push(e); return { result: {} } })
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
  const say = async (args: string) => (await $.command.run({ command: 'rubato', args })).text as string
  return { w, seen, measure, agent, say }
}

test('auto: an agent beyond what fits waits, and starts with every field once there is room', async ($, on) => {
  const { w, seen, measure, agent, say } = await auto(any($), on)
  expect(String((await agent()).deny)).toContain('Not an error')
  expect(seen.ran.length).toBe(0)
  expect(await say('')).toContain('1. look')
  await w.clock.advance(3 * MIN)
  expect(seen.started.length).toBe(0)
  w.agents = []
  await measure()
  expect(seen.started).toEqual([
    { tool: 'Agent', input: { description: 'look', prompt: 'p', subagent_type: 'scout', model: 'haiku', isolation: 'worktree' } },
  ])
  expect(seen.toasts.some(x => x.includes('Started from the queue: look'))).toBe(true)
  // Counted at the next look.
  await measure()
  expect(w.get('win').did).toEqual([1, 1, 0, 0])
})

test('auto: what fits starts at once, and a place is taken once', async ($, on) => {
  const { seen, agent } = await auto(any($), on, {}, [])
  expect((await agent()).deny).toBe(undefined)
  expect((await agent()).deny !== undefined).toBe(true)
  expect(seen.ran.length).toBe(1)
})

test('auto: another session may have taken the place', async ($, on) => {
  const { agent } = await auto(any($), on, { slot: [[START / MIN, 'other']] }, [])
  expect((await agent()).deny !== undefined).toBe(true)
})

test('auto: only new background agents of the conversation wait', async ($, on) => {
  const { seen, agent } = await auto(any($), on)
  for (const more of [{ run_in_background: false }, { subagent_type: 'fork' }, { isolation: 'remote' }, { agentId: 'a7' }]) {
    expect((await agent(more)).deny).toBe(undefined)
  }
  expect(seen.ran.length).toBe(4)
})

test('auto: under the ceiling nobody waits without a fresh number; nor in a pause or another mode', async ($, on) => {
  const { w, seen, agent, say } = await auto(any($), on)
  await say('pause 30')
  expect((await agent()).deny).toBe(undefined)
  await w.clock.advance(31 * MIN)
  // The number is over a quarter of an hour old by now.
  expect((await agent()).deny).toBe(undefined)
  await say('manual')
  expect((await agent()).deny).toBe(undefined)
  expect(seen.ran.length).toBe(3)
})

test('auto: a pause lets everything that waits go', async ($, on) => {
  const { w, seen, agent, say } = await auto(any($), on)
  await agent()
  await agent({ description: 'second' })
  await say('pause')
  await w.clock.advance(2_000)
  expect(seen.started.map(x => x.input.description)).toEqual(['look', 'second'])
})

test('auto: run starts the next one over the number, drop tells Claude without a turn', async ($, on) => {
  const { w, seen, agent, say } = await auto(any($), on)
  await agent()
  await agent({ description: 'second' })
  await agent({ description: 'third' })
  expect(await say('drop 2')).toContain('second')
  expect(JSON.stringify(seen.notes)).toContain('second')
  await say('run')
  await w.clock.advance(100)
  expect(seen.started.map(x => x.input.description)).toEqual(['look'])
  expect(await say('drop 9')).toContain('Usage')
  expect(seen.told.length).toBe(0)
})

test('auto: after an hour Claude is asked once for all', async ($, on) => {
  const { w, seen, measure, agent } = await auto(any($), on)
  await agent()
  await agent({ description: 'second' })
  for (let i = 0; i < 7; i++) {
    await w.clock.advance(10 * MIN)
    await measure(45 + i * 6)
  }
  expect(seen.started.length).toBe(0)
  expect(seen.told.length).toBe(1)
  expect(seen.told[0].text).toContain('"look", "second"')
})

test('auto: a refused start is told to Claude and not tried again', async ($, on) => {
  const { w, seen, measure, agent } = await auto(any($), on)
  seen.answer = { deny: 'the user said no' }
  await agent()
  w.agents = []
  await measure()
  await w.clock.advance(5 * MIN)
  expect(seen.started.length).toBe(1)
  expect(seen.told.length).toBe(1)
  expect(seen.told[0].text).toContain('the user said no')
})

test('auto: near the limit the running turn is asked once to save the work', async ($, on) => {
  const { seen, measure } = await auto(any($), on)
  await any($).turn.start({ text: '', turnId: 't1' })
  await measure(96)
  await measure(97)
  expect(seen.told.length).toBe(1)
  expect(seen.told[0].wait).toBe(false)
  expect(seen.told[0].text).toContain('96%')
})

test('auto: a queue lost with its session is told at the next start', async ($, on) => {
  const { w, seen, agent } = await auto(any($), on)
  await agent()
  await any($).session.end({ sessionId: 's', reason: 'other' })
  expect(w.get('lost')).toBe(1)
  await any($).session.start(START_SESSION)
  expect(seen.toasts.some(x => x.includes('1 queued'))).toBe(true)
  expect(w.get('lost')).toBe(undefined)
})

test('manual: advice comes after a minute of the same, once, and starts no turn', async ($, on) => {
  const { w, seen, measure } = await auto(any($), on, { cfg: { mode: 'manual' } }, ['a', 'b', 'c'])
  await measure()
  expect(seen.toasts.length).toBe(0)
  for (let i = 0; i < 4; i++) {
    await w.clock.advance(MIN)
    await measure()
  }
  expect(seen.toasts.filter(x => x.includes('Start no new agents')).length).toBe(1)
  expect(seen.line).toContain('40% → ')
  expect(w.turns).toBe(0)
})

test('the settings are read, and the language with them', { options: { language: 'ru', agents: 0 } }, async ($, on) => {
  const { say } = await auto(any($), on, {}, [])
  expect(await say('')).toContain('Помещается сейчас: ≈0')
})

test('commands of agents are weighed every half hour, and their text is not kept', async ($, on) => {
  const kinds = ['npm test', 'make all'].map((c, i) => [kindOf(c)!, 60, 9, 0, START / MIN + i])
  const { w, bash, measure } = await live(any($), on, { cfg: { mode: 'log' }, cmd: { k: kinds, log: [] } })
  for (let i = 0; i < 7; i++) {
    await bash(i % 2 ? 'npm test -- secret' : 'cd /x && make all', 4, { agentId: 'a' })
    await w.clock.advance(MIN)
    await measure()
  }
  const { log, k } = w.get('cmd')
  expect(log.length).toBe(1)
  expect(log[0][1]).toBe(4)
  expect(log[0][2] >= 0.6).toBe(true)
  // Crawling is not learned as usual.
  expect(k.every((x: number[]) => x[1] === 60)).toBe(true)
  expect(JSON.stringify([...w.keys()].map(x => w.get(x))).includes('secret')).toBe(false)
})

test('a background command is timed to its notification, which passes unchanged', async ($, on) => {
  const kinds = ['npm test', 'make all'].map((c, i) => [kindOf(c)!, 60, 9, 0, START / MIN + i])
  const { w, bash, measure } = await live(any($), on, { cfg: { mode: 'log' }, cmd: { k: kinds, log: [] } })
  for (const command of ['npm test', 'make all', 'npm test']) await bash(command, 0, { bg: true })
  await w.clock.advance(6 * MIN)
  const text = '<task-id>b0</task-id><status>completed</status>'
  const back = await any($).prompt.submit({ text, origin: { kind: 'task-notification' } })
  expect(back.text).toBe(text)
  for (let i = 0; i < 6; i++) {
    await w.clock.advance(5 * MIN)
    await measure()
  }
  const { log } = w.get('cmd')
  expect(log.length).toBe(1)
  // One came back after 6 minutes; two are still away: a queue is seen before it ends.
  expect(log[0][3]).toBe(3)
  expect(log[0][1] > 20).toBe(true)
})

test('an old number said again by another session closes nothing', async ($, on) => {
  const { w } = await auto(any($), on, { cfg: { mode: 'log' } })
  const say = async (p: number, changed: string[]) => {
    await any($).session.measure({ context: {}, rateLimits: limits(p, START + 3 * HOUR), changed })
    await w.clock.advance(61_000)
  }
  await say(30, ['rateLimits'])
  w.limits = limits(45, START + 3 * HOUR)
  await w.clock.advance(6 * MIN)
  expect(w.get('win').p).toBe(45)
  await say(30, ['context'])
  expect([w.get('win').p, w.get('hist')?.rows.length ?? 0, w.get('cal') !== undefined || w.keys().length > 0]).toEqual([45, 0, true])
  // A number of its own that moved, and down: this is another account.
  await say(3, ['rateLimits'])
  expect(w.get('hist').rows[0][10] & 1).toBe(1)
  expect(w.get('win').p).toBe(3)
})

test('the row says how the window was watched: mode, minutes, age of the last number', async ($, on) => {
  const { w, say } = await auto(any($), on, { cfg: { mode: 'log' } }, [])
  await w.clock.advance(HOUR)
  await say('auto')
  await w.clock.advance(3 * HOUR)
  const [row] = w.get('hist').rows
  // Nobody worked: no model is named after the seven facts.
  expect(row.length).toBe(29)
  expect(row[4]).toBe(3)
  expect(Math.round(row[19] / 10)).toBe(18)
  expect(row[10] & 2).toBe(2)
})

test('time at the ceiling is told', { options: { agents: 1 } }, async ($, on) => {
  const { w, measure } = await auto(any($), on, { cfg: { mode: 'log' }, cal: { r: 0, b0: 2, s: [0, 0, 0, 0, 0] } })
  for (let i = 0; i < 4; i++) {
    await w.clock.advance(5 * MIN)
    await measure()
  }
  expect(w.get('win').cap > 15).toBe(true)
})

test('what another version wrote is put aside, not lost', async ($, on) => {
  const old = { rows: [[1, 2, 3]], weeks: [], resets: [] }
  const { w } = await auto(any($), on, { cfg: { mode: 'log' }, hist: old }, [])
  await w.clock.advance(4 * HOUR)
  expect(w.get('hist').rows.length).toBe(1)
  expect(w.get('hist.bad')).toEqual(old)
})

test('auto: a run without a screen holds nobody', async ($, on) => {
  const { agent } = await auto(any($), on, {}, ['a'], { isInteractive: false, surfaces: [] })
  expect((await agent()).deny).toBe(undefined)
})

test('auto: ten calls at once take no more than the free places', { options: { agents: 5 } }, async ($, on) => {
  const { seen, agent } = await auto(any($), on, { cal: { r: 0, b0: 2, s: [0, 0, 0, 0, 0] } }, [])
  await Promise.all(Array.from({ length: 10 }, (_, i) => agent({ description: `t${i}`, prompt: `p${i}` })))
  expect(seen.ran.length).toBe(5)
})

test('auto: with nothing to go by the queue still keeps under the ceiling', { options: { agents: 1 } }, async ($, on) => {
  const { w, seen, agent } = await auto(any($), on)
  for (const x of ['one', 'two', 'three']) await agent({ description: x, prompt: x })
  // The window ends, and no number of the next one has come.
  w.limits = []
  await w.clock.advance(3 * HOUR + 2 * MIN)
  expect(seen.started.length).toBe(0)
})

test('auto: a start that waits for an answer stops nothing else', async ($, on) => {
  const { w, seen, measure, agent, say } = await auto(any($), on, {}, ['a'], { hang: true })
  await agent()
  w.agents = []
  await measure()
  expect(seen.started.length).toBe(1)
  await measure(55)
  expect(w.get('win').p).toBe(55)
  expect(await say('')).toContain('55%')
})

test('auto: the same call twice waits once; one with a name does not wait', async ($, on) => {
  const { agent, say } = await auto(any($), on)
  await agent()
  expect(String((await agent()).deny)).toContain('Not an error')
  expect(await say('')).toContain('Waiting: 1')
  expect((await agent({ name: 'bob' })).deny).toBe(undefined)
})

test('auto: Claude is woken about late tasks once a window; later it reads of them with the next request', async ($, on) => {
  const { w, seen, measure, agent } = await auto(any($), on)
  for (let hour = 0; hour < 2; hour++) {
    await agent({ prompt: `p${hour}` })
    for (let i = 0; i < 7; i++) {
      await w.clock.advance(10 * MIN)
      await measure(45 + hour * 24 + i * 3)
    }
  }
  expect(seen.told.length).toBe(1)
  expect(seen.notes.length).toBe(1)
  expect(w.get('win').did[3]).toBe(2)
})

test('forget stays silent when an agent starts after it', async ($, on) => {
  const { w, say } = await auto(any($), on, { cfg: { mode: 'log' } })
  await say('forget')
  await any($).agent.spawn({ prompt: 'p', description: 'd', subagentType: 'x' })
  await w.clock.advance(HOUR)
  expect(w.keys()).toEqual([])
})

test('a background command of an agent is not followed: its end may never be told here', async ($, on) => {
  const kinds = ['npm test', 'make all'].map((c, i) => [kindOf(c)!, 60, 9, 0, START / MIN + i])
  const { w, bash, measure } = await live(any($), on, { cfg: { mode: 'log' }, cmd: { k: kinds, log: [] } })
  for (const command of ['npm test', 'make all', 'npm test']) await bash(command, 0, { bg: true, agentId: 'a' })
  for (let i = 0; i < 14; i++) {
    await w.clock.advance(5 * MIN)
    await measure()
  }
  expect(w.get('cmd').log).toEqual([])
})

test('auto: one task for two models is two agents; the very same call is told to be a twin', async ($, on) => {
  const { agent, say } = await auto(any($), on)
  await agent({ model: 'opus' })
  expect(String((await agent({ model: 'sonnet' })).deny)).toContain('will start it itself')
  expect(String((await agent({ model: 'opus' })).deny)).toContain('do not wait for a second report')
  expect(await say('')).toContain('Waiting: 2')
})

test('auto: agents that wait for a permission take their places', async ($, on) => {
  const { w, seen, measure, agent } = await auto(any($), on, {}, ['a'], { hang: true })
  for (let i = 0; i < 4; i++) await agent({ prompt: `p${i}` })
  w.agents = []
  for (let i = 0; i < 6; i++) {
    await measure()
    await w.clock.advance(2 * MIN)
  }
  expect(seen.started.length).toBe(1)
})

for (const [name, cfg] of [['nobody chose a mode', undefined], ['the choice is broken', { mode: 'fast' }]] as const) {
  test(`${name}: Rubato only records`, async ($, on) => {
    const { w, seen, measure, agent, say } = await auto(any($), on, { cfg }, ['a', 'b', 'c'])
    for (let i = 0; i < 20; i++) {
      await measure()
      await w.clock.advance(MIN)
    }
    expect((await agent()).deny).toBe(undefined)
    expect([seen.toasts.length, seen.line ?? '', w.turns]).toEqual([0, '', 0])
    expect(await say('')).toContain('Rubato: log (records only)')
    expect(await say('')).not.toContain('fit now')
    expect(w.get('win').mode).toBe(0)
    await say('pause 10')
    expect(w.get('cfg').mode).toBe('log')
  })
}

/** A whole window in steps of three minutes: Claude always has a task more, agents run 5 to 40 minutes. */
for (const [price, own] of [[2.5, 3], [5, 4], [12, 6]] as const) {
  test(`auto: a window at ${price}% an agent-hour lands near the goal and loses no task`, { options: { agents: 12 }, timeoutMs: 60_000 }, async ($, on) => {
    const { w, seen } = await auto(any($), on, { cal: { r: 0, b0: 5, s: [0, 0, 0, 0, 0] } }, [], { limits: limits(0, START + 5 * HOUR) })
    const reset = START + 5 * HOUR
    let dice = 7
    const roll = (n: number) => (dice = (dice * 16807) % 2147483647) % n
    let used = 0, asked = 0, most = 0, ran = 0, started = 0
    let running: number[] = []
    const queued = () => asked - seen.ran.length - seen.started.length
    // Whatever began since: it is counted, and told of as the engine does.
    const begun = async () => {
      for (; ran < seen.ran.length; ran++) running.push(5 + roll(36))
      for (; started < seen.started.length; started++) running.push(5 + roll(36))
      w.agents = running.map((_, i) => `a${i}`)
    }
    await any($).turn.start({ text: '', turnId: 't' })
    for (let t = 0; t < 298 && used < 100; t += 3) {
      if (queued() < 3) {
        for (let k = roll(3); k >= 0; k--) {
          const id = asked++
          await any($).tool.call({ tool: 'Agent', description: `t${id}`, prompt: `p${id}`, subagent_type: 'x' })
          if (seen.ran.length > ran) {
            await begun()
            await any($).agent.spawn({ prompt: `p${id}`, description: `t${id}`, subagentType: 'x' })
          }
        }
      }
      w.limits = limits(Math.floor(used), reset)
      await any($).session.measure({ context: {}, rateLimits: w.limits, changed: ['rateLimits'] })
      await w.clock.advance(3 * MIN)
      await begun()
      most = Math.max(most, running.length)
      used += (own + price * running.length) / 20
      running = running.map(x => x - 3).filter(x => x > 0)
      w.agents = running.map((_, i) => `a${i}`)
    }
    const told = [...seen.told, ...seen.notes].map(x => JSON.stringify(x)).join(' ')
    const waits = (await any($).command.run({ command: 'rubato', args: '' })).text as string
    // Read last: /rubato looks too, and may start one more.
    const ids = [...seen.ran.map(x => x.description), ...seen.started.map(x => x.input.description)]
    expect(new Set(ids).size).toBe(ids.length)
    const lost = Array.from({ length: asked }, (_, i) => `t${i}`).filter(x => !ids.includes(x) && !told.includes(`\\"${x}\\"`) && !waits.includes(`. ${x} (`))
    expect(lost).toEqual([])
    expect([used > 80, used < 97, most <= 12, asked > 10]).toEqual([true, true, true, true])
  })
}

for (const [name, kept, more] of [
  ['no prices yet', { cal: undefined }, { limits: limits(4, START + 3 * HOUR) }],
  ['no number yet', { cal: undefined }, { limits: [] }],
] as [string, Record<string, unknown>, { limits: unknown[] }][]) {
  test(`auto: the ceiling holds with ${name}`, { options: { agents: 2 } }, async ($, on) => {
    const { w, seen, agent, say } = await auto(any($), on, kept, ['a'], more)
    expect((await agent({ prompt: 'p1' })).deny).toBe(undefined)
    w.agents = ['a', 'b']
    await any($).agent.spawn({ prompt: 'p1', description: 'look', subagentType: 'x' })
    expect(String((await agent({ prompt: 'p2' })).deny)).toContain('Not an error')
    expect(await say('')).toContain('At most 2 at once')
    await w.clock.advance(3 * MIN)
    expect(seen.started.length).toBe(0)
    w.agents = ['b']
    await w.clock.advance(3 * MIN)
    expect(seen.started.map(x => x.input.prompt)).toEqual(['p2'])
  })
}

test('auto: with no prices yet ten calls at once stop at the ceiling', { options: { agents: 3 } }, async ($, on) => {
  const { seen, agent } = await auto(any($), on, { cal: undefined }, [], { limits: limits(4, START + 3 * HOUR) })
  await Promise.all(Array.from({ length: 10 }, (_, i) => agent({ prompt: `p${i}` })))
  expect(seen.ran.length).toBe(3)
})

test('auto: a spent week holds the queue between two five-hour windows too', { options: { agents: 3 } }, async ($, on) => {
  const { w, seen, agent } = await auto(any($), on, {}, [], { limits: limits(40, START + HOUR / 2, 99) })
  expect(String((await agent({ prompt: 'p1' })).deny)).toContain('Not an error')
  for (let i = 0; i < 40; i++) await w.clock.advance(MIN)
  expect(seen.started.length).toBe(0)
  expect(String((await agent({ prompt: 'p2' })).deny)).toContain('Not an error')
})

test('auto: a spent week told once holds until its reset; one that is only recorded, maybe of another account, does not', { options: { agents: 3 } }, async ($, on) => {
  const hist = { rows: [], weeks: [], resets: [[START / MIN + 9000, 99]] }
  const { w, seen, agent } = await auto(any($), on, { hist }, [], { limits: [] })
  expect((await agent({ prompt: 'p1' })).deny).toBe(undefined)
  w.limits = [{ kind: 'seven_day', percentUsed: 99, resetsAt: iso(START + 90 * MIN) }]
  expect(String((await agent({ prompt: 'p2' })).deny)).toContain('Not an error')
  w.limits = []
  await w.clock.advance(50 * MIN)
  expect(seen.started.length).toBe(0)
  await w.clock.advance(50 * MIN)
  expect((await agent({ prompt: 'p3' })).deny).toBe(undefined)
})

test('auto: agents that wait themselves count under the ceiling', { options: { agents: 2 } }, async ($, on) => {
  const { w, agent } = await auto(any($), on, { cal: undefined }, ['a'], { limits: [] })
  w.still = ['b']
  expect(String((await agent()).deny)).toContain('Not an error')
})

// Two accounts on one computer share the storage. A: a window at 97 %, a week at 99 %. B is this session.
const one = (kind: string, p: number, ms: number) => ({ kind, percentUsed: p, resetsAt: iso(ms) })
const windowOf = (week: { r: number; p: number } | null) => ({
  r: START / MIN + 240, from: START / MIN - 60, p0: 50, t: START / MIN, p: 97, at: START / MIN, m: 0, n: 0, H: 0, A: 0, Ha: 0, Aa: 0,
  seg: [START / MIN - 60, 50, 0, 0], s: [0, 0, 0, 0, 0], alone: [0, 0], goal: -1, full: 0, hour: null,
  w: week, ws: 0, top: 0, ss: 0, did: [0, 0, 0, 0], busy: 0, mode: 2, cap: 0,
})
const OWN_WEEK = one('seven_day', 30, START + 100 * HOUR)
for (const [name, own] of [
  ['a window and a week', [one('five_hour', 10, START + 3 * HOUR), OWN_WEEK]],
  ['a window with the same reset', [one('five_hour', 10, START + 4 * HOUR), OWN_WEEK]],
  ['a week only', [OWN_WEEK]],
  ['no limits', []],
] as const) {
  for (const at of [START / MIN + 9000, START / MIN + 3000, null]) {
    // Nothing tells two accounts apart where neither has a week, or where one has none and both windows end together.
    if (at === null && (own.length === 0 || name.includes('same'))) continue
    test(`auto: another account's window (week ${at === null ? 'none' : at - START / MIN}) holds nobody: ${name}`, { options: { agents: 3 } }, async ($, on) => {
      const { w, seen, agent, say } = await auto(any($), on, { win: windowOf(at === null ? null : { r: at, p: 99 }) }, [], { limits: [...own] })
      await any($).turn.start({ text: '', turnId: 't1' })
      expect((await agent({ prompt: 'p1' })).deny).toBe(undefined)
      await any($).session.measure({ context: {}, rateLimits: w.limits, changed: ['rateLimits'] })
      await w.clock.advance(3 * MIN)
      expect((await agent({ prompt: 'p2' })).deny).toBe(undefined)
      expect(await say('')).not.toContain('97%')
      expect(w.turns).toBe(0)
      expect(seen.toasts.length).toBe(0)
    })
  }
}

test("auto: the same account's window told by another session still holds", { options: { agents: 3 } }, async ($, on) => {
  const { agent } = await auto(any($), on, { win: windowOf({ r: START / MIN + 6000, p: 30 }) }, ['a'], { limits: [OWN_WEEK] })
  expect(String((await agent()).deny)).toContain('Not an error')
})

for (const [name, next] of [['a window only', [one('five_hour', 10, START + 3 * HOUR)]], ['no limits', []]] as const) {
  test(`auto: after a change of account the old week holds nobody: ${name}`, { options: { agents: 3 } }, async ($, on) => {
    const { w, seen, agent } = await auto(any($), on, {}, [], { limits: [one('seven_day', 99, START + 90 * HOUR)] })
    expect(String((await agent({ prompt: 'p1' })).deny)).toContain('Not an error')
    w.limits = [...next]
    await any($).session.measure({ context: {}, rateLimits: w.limits, changed: ['rateLimits'] })
    await w.clock.advance(3 * MIN)
    expect(seen.started.length).toBe(1)
    expect((await agent({ prompt: 'p2' })).deny).toBe(undefined)
  })
}

test('auto: a spent week heard before the first agent holds, and /rubato says so between windows', { options: { agents: 3 } }, async ($, on) => {
  const { w, agent, say } = await auto(any($), on, {}, [], { limits: [] })
  w.limits = [one('seven_day', 99, START + 90 * HOUR)]
  await any($).session.measure({ context: {}, rateLimits: w.limits, changed: ['rateLimits'] })
  w.limits = []
  await w.clock.advance(2_000)
  expect(String((await agent()).deny)).toContain('Not an error')
  expect(await say('')).toContain('The weekly limit is nearly used up')
})

for (const [name, day, holds] of [['its own account', 7, true], ['another account', 5, false]] as const) {
  test(`auto: a session that slept over its weekly reset, and the next window of ${name}`, { options: { agents: 3 } }, async ($, on) => {
    const slept = START - 30 * MIN
    const win = windowOf({ r: slept / MIN + day * 1440, p: 2 })
    const { agent } = await auto(any($), on, { win }, ['a'], { limits: [one('five_hour', 40, slept), one('seven_day', 99, slept)] })
    expect(String((await agent()).deny).includes('Not an error')).toBe(holds)
  })
}

/** `manual`, the reset `reset` minutes after the start; `at` says the percent again. */
async function manual($: any, on: any, reset: number, agents: string[], kept: Record<string, unknown> = {}, more: { hang?: boolean } = {}) {
  const end = START + reset * MIN
  const x = await auto($, on, { cfg: { mode: 'manual' }, ...kept }, agents, { ...more, limits: limits(40, end) })
  const at = async (p = 40) => {
    x.w.limits = limits(p, end)
    await $.session.measure({ context: {}, rateLimits: x.w.limits, changed: ['rateLimits'] })
    await x.w.clock.advance(2_000)
  }
  const pass = async (minutes: number, p: (t: number) => number = () => 40) => {
    for (let t = 1; t <= minutes; t++) {
      await x.w.clock.advance(MIN - 2_000)
      await at(p(t))
    }
  }
  return { ...x, pass }
}
const added = (toasts: string[]) => toasts.filter(x => x.startsWith('Room for'))

test('manual: just before the reset no agent is advised, and the reason is said', async ($, on) => {
  const { seen, pass, say, w } = await manual(any($), on, 35, ['a'])
  await pass(3)
  expect(added(seen.toasts)).toEqual([])
  expect(seen.toasts.filter(x => x.includes('to the reset')).length).toBe(1)
  expect(seen.line).toContain('Add no agents')
  expect(await say('')).toContain('Add no agents')
  expect(w.turns).toBe(0)
})

test('manual: with time left, room is still advised', async ($, on) => {
  const { seen, pass } = await manual(any($), on, 90, [])
  await pass(3)
  expect(added(seen.toasts).length).toBe(1)
})

test('manual: agents that wait for their own work are no room for more', async ($, on) => {
  const { seen, pass, w, say } = await manual(any($), on, 180, [])
  w.still = ['x', 'y']
  await pass(3)
  expect(added(seen.toasts)).toEqual([])
  expect(seen.line).toContain('of their own or an approval: 2')
  expect(await say('')).toContain('of their own or an approval: 2')
})

test('manual: crawling commands are no room for more', async ($, on) => {
  const at = Math.floor(START / MIN / 30) * 30
  const { seen, pass } = await manual(any($), on, 180, [], { cmd: { k: [], log: [[at, 3, 0.9, 5]] } })
  await pass(3)
  expect(added(seen.toasts)).toEqual([])
  expect(seen.line).toContain('much longer than usual')
})

test('manual: an agent at work while the limit stands still is to be looked at, once', async ($, on) => {
  const { seen, pass, say, w } = await manual(any($), on, 180, ['a'])
  await pass(14)
  expect(seen.toasts.filter(x => x.includes('stuck'))).toEqual([])
  await pass(30)
  expect(seen.toasts.filter(x => x.includes('stuck')).length).toBe(1)
  expect(seen.line).toContain('stuck')
  expect(await say('')).toContain('stuck')
  expect(w.turns).toBe(0)
})

test('manual: a limit that moves raises no doubt', async ($, on) => {
  const { seen, pass } = await manual(any($), on, 180, ['a'])
  await pass(30, t => 40 + Math.floor(t / 7))
  expect(seen.toasts.filter(x => x.includes('stuck'))).toEqual([])
})

test('auto: a standing limit is told too, with no turn', async ($, on) => {
  const { seen, measure, w } = await auto(any($), on)
  for (let i = 0; i < 25; i++) {
    await w.clock.advance(MIN)
    await measure()
  }
  expect(seen.toasts.filter(x => x.includes('stuck')).length).toBe(1)
  expect(w.turns).toBe(0)
})

test('/rubato names why the last window ended short, and only outside log', async ($, on) => {
  const r = START / MIN - 60
  const row = [r, 64, 30, 4, 1, 0, 5, 10, 3, 1, 0, 92, 0, 0, 0, 0, 0, 0, 0, 200, 0, 45]
  // An older window, shorter still: it is the last one that is spoken of.
  const before = [r - 300, 12, ...row.slice(2)]
  const { say, w } = await manual(any($), on, 180, [], { hist: { rows: [before, row], weeks: [], resets: [] } })
  const short = await say('')
  expect(short).toContain('Last window: 64% used at the reset')
  expect(short).toContain('/rubato report')
  expect(short).not.toContain('short of its goal')
  const told = await say('report')
  expect(told).toContain('28 points short of its goal')
  expect(told).toContain('watched 200 of 300 min')
  expect(told).toContain('ceiling alone held agents back for 45 min')
  expect(told).toContain('agents at work on average: 3, at most 3')
  expect(told).toContain('cannot tell')
  await say('log')
  expect(await say('report')).not.toContain('short of its goal')
  expect(w.turns).toBe(0)
})

test('log: none of the new words', async ($, on) => {
  const { seen, w } = await manual(any($), on, 35, ['a'], { cfg: { mode: 'log' } })
  w.still = ['x', 'y']
  for (let i = 0; i < 25; i++) await w.clock.advance(MIN)
  expect([seen.toasts.length, seen.line ?? '']).toEqual([0, ''])
})

test('auto: a resumed agent does not give back the place kept for a new one', async ($, on) => {
  const { w, agent } = await auto(any($), on, {}, [])
  await agent()
  expect(w.get('slot').length).toBe(1)
  await any($).agent.spawn({ prompt: 'go on', description: 'd', subagentType: 'x', resume: { agentId: 'old' } })
  await w.clock.settle()
  expect(w.get('slot').length).toBe(1)
  await any($).agent.spawn({ prompt: 'p', description: 'look', subagentType: 'x' })
  await w.clock.settle()
  expect(w.get('slot').length).toBe(0)
})

test('manual: advice not shown in `auto` still comes after the change to `manual`', async ($, on) => {
  const { seen, measure, say, w } = await auto(any($), on, {}, [])
  for (let i = 0; i < 3; i++) {
    await w.clock.advance(MIN)
    await measure()
  }
  expect(added(seen.toasts)).toEqual([])
  await say('manual')
  for (let i = 0; i < 3; i++) {
    await w.clock.advance(MIN)
    await measure()
  }
  expect(added(seen.toasts).length).toBe(1)
})

test('manual: one waiting agent bars nobody', async ($, on) => {
  const { seen, pass, w } = await manual(any($), on, 180, [])
  w.still = ['x']
  await pass(3)
  expect(added(seen.toasts).length).toBe(1)
  expect(seen.line).not.toContain('Add no agents')
})

test('manual: agents not yet started are not counted as waiting', async ($, on) => {
  const { seen, pass, w } = await manual(any($), on, 180, [])
  w.other = [{ id: 'x', status: 'pending' }, { id: 'y', status: 'pending' }]
  await pass(3)
  expect(added(seen.toasts).length).toBe(1)
  expect(seen.line).not.toContain('Add no agents')
})

test('manual: a parent that waits for its own agent is not counted beside it', async ($, on) => {
  const { seen, pass, w } = await manual(any($), on, 180, [])
  // The child waits too: one agent stands, not two.
  w.still = ['x']
  w.other = [{ id: 'cx', status: 'waiting', parentId: 'x' }]
  await pass(3)
  expect(seen.line).not.toContain('Add no agents')
})

test('manual: with no room, no reason for adding nobody is given', async ($, on) => {
  const { seen, pass, say, w } = await manual(any($), on, 180, ['a', 'b', 'c'])
  w.still = ['w', 'x', 'y', 'z']
  await pass(3)
  expect(seen.line).not.toContain('Add no agents')
  expect(await say('')).not.toContain('Add no agents')
})

test('log: /rubato gives no reason and no doubt, after `manual` too', async ($, on) => {
  const { pass, say, w } = await manual(any($), on, 180, [])
  w.still = ['x', 'y']
  await pass(3)
  await say('log')
  expect(await say('')).not.toContain('Add no agents')
  await say('manual')
  w.still = []
  w.agents = ['a']
  await pass(30)
  expect(await say('')).toContain('stuck')
  await say('log')
  expect(await say('')).not.toContain('stuck')
})

test('auto: crawling commands are not named: nothing is held for them yet', async ($, on) => {
  const at = Math.floor(START / MIN / 30) * 30
  const { seen, say, w, measure } = await auto(any($), on, { cmd: { k: [], log: [[at, 3, 0.9, 5]] } }, [])
  await w.clock.advance(MIN)
  await measure()
  expect(seen.line).not.toContain('Add no agents')
  expect(await say('')).not.toContain('Add no agents')
})

test('auto: a parent that waits for its child keeps its place under the ceiling', async ($, on) => {
  // No prices yet: only the ceiling of five decides.
  const { w, agent } = await auto(any($), on, { cal: null }, ['a', 'b', 'c'])
  w.still = ['p']
  w.other = [{ id: 'child', status: 'running', parentId: 'p' }]
  expect(String((await agent()).deny)).toContain('Not an error')
})

for (const [name, log, learned] of [
  ['while they still crawl', [[START / MIN, 2.5, 0.9, 5]], false],
  ['with nothing on record', [], true],
] as const) {
  test(`commands 1.7 times their usual length, ${name}`, async ($, on) => {
    const kinds = ['npm test', 'make all'].map((c, i) => [kindOf(c)!, 600, 9, 0, START / MIN + i])
    const { w, start, measure } = await live(any($), on, { cfg: { mode: 'log' }, cmd: { k: kinds, log } })
    const ends = new Map<number, () => unknown>()
    for (let minute = 0; minute < 50; minute++) {
      if (minute % 5 === 0) ends.set(minute + 17, await start((minute / 5) % 2 ? 'npm test' : 'make all', { agentId: 'a' }))
      await ends.get(minute)?.()
      await w.clock.advance(MIN)
      if (minute % 5 === 4) await measure()
    }
    const { k, log: marks } = w.get('cmd')
    expect(marks.at(-1)[1] >= 1.5).toBe(true)
    expect(k.some((x: number[]) => x[1] !== 600)).toBe(learned)
    // Those still running end with the test.
    for (const [minute, end] of ends) if (minute >= 50) await end()
  })
}

const PLAN = '- [ ] parse the input\n- [x] draw the chart\n- [ ] write the note\n'
/** A session with room and nobody at work, and a plan file it can be told of. */
async function planned($: any, on: any, how: { mode?: string; reset?: number; agents?: string[]; agree?: boolean; kept?: Record<string, unknown>; hang?: boolean } = {}) {
  const file = { text: PLAN as string | null, stuck: false, cwd: '/work', paths: [] as string[] }
  on('session.cwd', () => ({ value: file.cwd }))
  on('fs.read', (_: any, e: any) => {
    file.paths.push(e.path)
    if (file.stuck) return new Promise(() => {})
    if (file.text === null) throw new Error('missing')
    return { value: file.text }
  })
  const x = await manual($, on, how.reset ?? 180, how.agents ?? [], { cfg: { mode: how.mode ?? 'manual' }, ...how.kept }, { hang: how.hang })
  if (how.agree !== false) await x.say('plan docs/my plan.md')
  const told = () => x.seen.toasts.filter((t: string) => t.includes('agreed plan'))
  return { ...x, file, told }
}

test('manual: an idle session with room and open tasks is reminded, once', async ($, on) => {
  const { told, pass, file, w } = await planned(any($), on)
  await pass(3)
  expect(told()).toEqual([])
  await pass(10)
  expect(told().length).toBe(1)
  expect(told()[0]).toContain('2')
  // Nothing has changed: not said again.
  await pass(60)
  expect(told().length).toBe(1)
  file.text = PLAN.replace('- [ ] parse', '- [x] parse')
  await pass(2)
  expect(told().length).toBe(2)
  expect(w.turns).toBe(0)
})

test('manual: not sooner than half an hour after the last reminder', async ($, on) => {
  const { told, pass, file } = await planned(any($), on)
  await pass(8)
  expect(told().length).toBe(1)
  file.text = PLAN.replace('- [ ] parse', '- [x] parse')
  await pass(20)
  expect(told().length).toBe(1)
  await pass(15)
  expect(told().length).toBe(2)
})

for (const [name, how, then] of [
  ['an agent works', { agents: ['a'], reset: 100 }, undefined],
  ['an agent waits', {}, (x: any) => { x.w.still = ['a'] }],
  ['an agent is about to start', {}, (x: any) => { x.w.other = [{ id: 'a', status: 'pending' }] }],
  ['the reset is near', { reset: 45 }, undefined],
  ['no plan was named', { agree: false }, undefined],
  ['all is done', {}, (x: any) => { x.file.text = PLAN.replaceAll('[ ]', '[x]') }],
  ['the file is gone', {}, (x: any) => { x.file.text = null }],
  ['the mode is log', { mode: 'log' }, undefined],
  ['Rubato is paused', {}, (x: any) => x.say('pause 120')],
  ['the week is spent', {}, (x: any) => { x.w.limits = limits(40, START + 180 * MIN, 99) }],
] as const) {
  test(`no reminder while ${name}`, async ($, on) => {
    const x = await planned(any($), on, how as never)
    await then?.(x)
    for (let i = 0; i < 20; i++) {
      await x.w.clock.advance(MIN)
      await any($).session.measure({ context: {}, rateLimits: x.w.limits, changed: ['rateLimits'] })
    }
    expect(x.told()).toEqual([])
    expect(x.w.turns).toBe(0)
  })
}

test('a changed list of tasks asks for a new agreement, once, and reminds no more', async ($, on) => {
  const { told, pass, file, say, seen } = await planned(any($), on)
  file.text = `${PLAN}- [ ] something nobody agreed to\n`
  await pass(70)
  expect(told().length).toBe(1)
  expect(told()[0]).toContain('changed')
  expect(await say('')).toContain('changed')
  await say('plan docs/my plan.md')
  await pass(10)
  expect(told().length).toBe(2)
  expect(seen.toasts.at(-1)).toContain('3')
})

test('the plan is told by /rubato, refused when it cannot be, and let go', async ($, on) => {
  const { say, file, pass, told, w } = await planned(any($), on, { agree: false })
  expect(await say('plan')).toContain('/rubato plan <file>')
  file.text = null
  expect(await say('plan no.md')).toContain('Cannot read')
  file.text = 'just words'
  expect(await say('plan words.md')).toContain('- [ ]')
  file.text = PLAN
  expect(await say('plan docs/my plan.md')).toContain('2 of 3')
  expect(await say('')).toContain('2 of 3')
  // Neither the path nor a word of the file goes into the record.
  const record = JSON.stringify(w.keys().map(k => w.get(k)))
  expect(record.includes('my plan') || record.includes('parse')).toBe(false)
  await say('plan off')
  await pass(20)
  expect(told()).toEqual([])
  await say('plan docs/my plan.md')
  await say('log')
  expect(await say('')).not.toContain('2 of 3')
})

test('auto: Claude is told inside its running turn, and no turn is started for it', async ($, on) => {
  const { pass, w } = await planned(any($), on, { mode: 'auto' })
  await any($).turn.start({ text: '', turnId: 't1' })
  await pass(12)
  expect(w.told.length).toBe(1)
  expect(w.told[0].text).toContain('docs/my plan.md')
  expect(w.told[0].wait).toBe(false)
})

test('auto: between turns only the person is reminded', async ($, on) => {
  const { pass, w, told } = await planned(any($), on, { mode: 'auto' })
  await pass(12)
  expect(told().length).toBe(1)
  expect(w.turns).toBe(0)
})

test('the plan is the file that was named, wherever the session goes after', async ($, on) => {
  const { file, pass } = await planned(any($), on)
  file.cwd = '/elsewhere'
  await pass(10)
  expect([...new Set(file.paths.filter(x => !x.endsWith('plugin.json')))]).toEqual(['/work/docs/my plan.md'])
})

test('manual: nothing about the plan goes to Claude, in a running turn neither', async ($, on) => {
  const { pass, w, told } = await planned(any($), on)
  await any($).turn.start({ text: '', turnId: 't1' })
  await pass(12)
  expect(told().length).toBe(1)
  expect(w.told).toEqual([])
})

test('forget lets the plan go', async ($, on) => {
  const { say, pass, told } = await planned(any($), on)
  await say('forget')
  expect(await say('plan')).toContain('No agreed plan')
  await say('manual')
  await pass(12)
  expect(told()).toEqual([])
})

test('auto: no reminder while an agent is in the queue', async ($, on) => {
  const x = await planned(any($), on, { mode: 'auto', agents: ['a'], hang: true })
  await x.agent()
  await x.agent({ description: 'second' })
  x.w.agents = []
  await x.pass(20)
  expect(x.seen.started.length).toBe(1)
  expect(await x.say('')).toContain('second')
  expect(x.told()).toEqual([])
})

test('no reminder while an agent of another session may be stuck', async ($, on) => {
  const beat = { t: START / MIN + 1000, m: 0, n: 1 }
  const x = await planned(any($), on, { reset: 100, agree: false, kept: { 's:other': beat } })
  await x.pass(20)
  expect(x.seen.line).toContain('stuck')
  await x.say('plan p.md')
  await x.pass(12)
  expect(x.told()).toEqual([])
})

test('a plan file that never answers holds neither the looks nor /rubato', async ($, on) => {
  const x = await planned(any($), on)
  x.file.stuck = true
  await x.pass(12)
  await x.pass(3, () => 44)
  expect(x.w.get('win').p).toBe(44)
  const asked = x.say('')
  await x.w.clock.advance(MIN)
  expect(await asked).toContain('Cannot read the plan file')
})

test('no reminder while the session waits for the person', async ($, on) => {
  const { pass, told } = await planned(any($), on)
  await any($).session.state({ status: 'waiting' })
  await pass(20)
  expect(told()).toEqual([])
})

test('after the reset an idle session is reminded once, with no reading yet', async ($, on) => {
  const { pass, told, w } = await planned(any($), on, { reset: 60 })
  await pass(12)
  expect(told().length).toBe(1)
  await pass(70)
  expect(told().length).toBe(2)
  expect(told()[1]).toContain('no new reading')
  await pass(90)
  expect(told().length).toBe(2)
  // The first reading of the new window brings nothing new.
  for (let i = 0; i < 40; i++) {
    w.limits = limits(1, START + 480 * MIN)
    await w.clock.advance(MIN)
    await any($).session.measure({ context: {}, rateLimits: w.limits, changed: ['rateLimits'] })
  }
  expect(told().length).toBe(2)
  expect(w.turns).toBe(0)
})

for (const [name, reading] of [['a reading of the new window', true], ['no reading yet', false]] as const) {
  test(`after the reset reminder, a task closed by agents is told at the next stop: ${name}`, async ($, on) => {
    const { pass, told, file, w } = await planned(any($), on, { reset: 60 })
    await pass(12)
    await pass(70)
    expect(told().length).toBe(2)
    const go = async (minutes: number) => {
      for (let i = 0; i < minutes; i++) {
        if (reading) w.limits = limits(5, START + 480 * MIN)
        await w.clock.advance(MIN)
        await any($).session.measure({ context: {}, rateLimits: w.limits, changed: ['rateLimits'] })
      }
    }
    w.agents = ['a']
    await go(10)
    file.text = PLAN.replace('- [ ] parse', '- [x] parse')
    w.agents = []
    await go(40)
    expect(told().length).toBe(3)
    expect(told()[2]).toContain(': 1.')
    await go(40)
    expect(told().length).toBe(3)
    expect(w.turns).toBe(0)
  })
}

test('after the reset a spent week keeps silent', async ($, on) => {
  const { told, w } = await planned(any($), on, { reset: 60 })
  w.limits = limits(40, START + 60 * MIN, 99)
  for (let i = 0; i < 100; i++) {
    await w.clock.advance(MIN)
    await any($).session.measure({ context: {}, rateLimits: w.limits, changed: ['rateLimits'] })
  }
  expect(told()).toEqual([])
})

test('auto: a reminder that opens a turn of its own is counted', async ($, on) => {
  const { pass, w } = await planned(any($), on, { mode: 'auto' })
  await any($).turn.start({ text: '', turnId: 't1' })
  await pass(12)
  await any($).turn.complete({ turnId: 't1', reason: 'answer', answer: '' })
  await any($).turn.start({ text: 'what the person typed', turnId: 't2' })
  await pass(2)
  expect(w.get('win').did[2]).toBe(0)
  await any($).turn.start({ text: `The plugin sent a message: ${w.told[0].text}`, turnId: 't3' })
  await pass(2)
  expect(w.get('win').did[2]).toBe(1)
})

test('the window row tells the models, the versions, the system and the plan', async ($, on) => {
  on('session.model', () => ({ value: 'claude-opus-4-5' }))
  on('session.version', () => ({ value: { version: '2.1.355', base: '2.1.355' } }))
  on('session.info', () => ({ value: { transcriptPath: '', platform: 'linux' } }))
  const x = await planned(any($), on, { agree: false })
  await x.say('plan docs/my plan.md')
  x.w.other = [{ id: 'a', status: 'running', model: 'claude-haiku-4-5-20251001' }]
  await any($).turn.start({ text: '', turnId: 't1' })
  await x.pass(20)
  x.file.text = PLAN.replace('- [ ] parse', '- [x] parse')
  await x.pass(20)
  await x.w.clock.advance(4 * HOUR)
  const [row] = x.w.get('hist').rows
  expect(row.slice(23, 27)).toEqual([2001355, 4, 1, 1])
  expect(row.slice(29).filter((_: number, i: number) => i % 3 === 0).sort()).toEqual([10405, 30405])
  // Numbers only.
  expect(JSON.stringify(x.w.get('hist')).includes('claude')).toBe(false)
})

test('a plan of 0.1 rows and models of another session that says none', async ($, on) => {
  const w = world(on, { 's:other': { t: START / MIN, m: 1, n: 1 } })
  w.limits = limits(4, START + 5 * HOUR)
  await any($).session.start(START_SESSION)
  await w.clock.advance(2_000)
  expect(w.get('win').x.by).toEqual([[0, 1, 1, 0, 0]])
})

for (const [name, given, unused] of [
  ['a week and no five hours', [{ kind: 'seven_day', percentUsed: 30, resetsAt: iso(START + 90 * HOUR) }], true],
  ['no reading at all yet', [], false],
  ['both limits', limits(4, START + 5 * HOUR), false],
] as const) {
  test(`with ${name} /rubato ${unused ? 'says it is not used' : 'does not say it is unused'}`, async ($, on) => {
    const w = world(on, { cfg: { mode: 'manual' } })
    const toasts: string[] = []
    on('ui.toast', (_: any, e: any) => { toasts.push(e.text); return { value: undefined } })
    w.limits = [...given]
    await any($).session.start(START_SESSION)
    for (let i = 0; i < 5; i++) await w.clock.advance(MIN)
    const told = (await any($).command.run({ command: 'rubato', args: '' })).text
    expect(told.includes('not used')).toBe(unused)
    if (unused) {
      expect(told).not.toContain('No usage reading')
      expect(toasts).toEqual([])
    }
  })
}

const WEEK_ONLY = [{ kind: 'seven_day', percentUsed: 30, resetsAt: iso(START + 90 * HOUR) }]

test('auto: a plan without five hours holds nobody and is told of no limit', async ($, on) => {
  const { seen, agent, say } = await auto(any($), on, {}, ['a', 'b', 'c', 'd', 'e', 'f'], { limits: WEEK_ONLY })
  expect((await agent()).deny).toBe(undefined)
  const told = await say('')
  expect(told).toContain('not used on this plan')
  expect(told).not.toContain('At most')
  expect(told).not.toContain('fit now')
  expect(seen.ran.length).toBe(1)
})

test('auto: five hours seen once, their absence later is no other plan', async ($, on) => {
  const { w, agent, say } = await auto(any($), on, {}, ['a', 'b', 'c', 'd', 'e'])
  w.limits = WEEK_ONLY
  await w.clock.advance(4 * HOUR)
  expect(await say('')).not.toContain('not used on this plan')
  expect(String((await agent()).deny)).toContain('Not an error')
})

test('the heartbeat tells the models at work', async ($, on) => {
  on('session.model', () => ({ value: 'claude-opus-4-5' }))
  const w = world(on)
  w.limits = limits(4, START + 5 * HOUR)
  await any($).session.start(START_SESSION)
  await any($).turn.start({ text: '', turnId: 't1' })
  await w.clock.advance(2_000)
  const [key] = w.keys().filter(k => k.startsWith('s:'))
  expect(w.get(key!).by).toEqual([[10405, 1, 0]])
})

test('the model of a workflow agent is counted', async ($, on) => {
  const w = world(on)
  on('agent.spawn', () => ({ model: 'claude-haiku-4-5', agentId: 'wf' }) as never)
  w.limits = limits(4, START + 5 * HOUR)
  await any($).session.start(START_SESSION)
  await any($).agent.spawn({ prompt: 'p', description: 'd', subagentType: 'x', workflow: { runId: 'wf_1', agentIndex: 1 } })
  await w.clock.advance(2_000)
  expect(w.get('win').x.by.map((q: number[]) => [q[0], q[2]])).toEqual([[30405, 1]])
})

test('the row says that the agreed list changed', async ($, on) => {
  const x = await planned(any($), on)
  x.file.text = `${PLAN}- [ ] one more\n`
  await x.pass(3)
  await x.w.clock.advance(4 * HOUR)
  expect(x.w.get('hist').rows[0][26]).toBe(-1)
})

test('the row holds the version of Rubato and the minutes the computer held', async ($, on) => {
  on('fs.read', () => ({ value: '{"version":"0.2.0"}' }))
  const at = START / MIN
  const w = world(on, { cmd: { k: [], log: [[at + 10, 3, 0.9, 5]] } })
  w.limits = limits(4, START + HOUR)
  await any($).session.start(START_SESSION)
  await w.clock.advance(2 * HOUR)
  const [row] = w.get('hist').rows
  expect(row[22]).toBe(2000)
  expect(row.slice(27, 29)).toEqual([30, 30])
})

test('/rubato report in Russian', { options: { language: 'ru' } }, async ($, on) => {
  const r = START / MIN - 3000
  const row = (i: number, mode: number, used: number, idle: number, off: number, did: number[]) =>
    [r + i * 300, used, 30, 4, mode, idle, 5, 10, 3, 1, 0, 92, off, 10, 0, ...did, 300, 0, 0, 2000, 2001355, 4, -1, -1, -1, -1, 10506, 1, 6, 20500, 1, 3]
  const rows = [
    row(0, 0, 100, 35, 6, [0, 0, 0, 0]), row(1, 0, 71, 0, -3, [0, 0, 0, 0]), row(2, 0, 78, 0, 4, [0, 0, 0, 0]),
    row(3, 2, 91, 0, 2, [3, 3, 1, 0]), row(4, 2, 88, 0, -1, [2, 1, 0, 1]), row(5, 2, 93, 0, 1, [1, 1, 0, 0]),
    row(6, 1, 64, 0, 0, [0, 0, 0, 0]),
  ]
  const { say, w } = await manual(any($), on, 180, [], { hist: { rows, weeks: [], resets: [] } })
  const told = await say('report')
  expect(told).toContain('manual: окон 1, замеров пока мало для средних')
  expect(told).toContain('Opus 5.6 18, Sonnet 5 9')
  expect(w.turns).toBe(0)
})

test('what Rubato counted is marked, and an old percent says its age', async ($, on) => {
  const { w, seen, say } = await auto(any($), on, {}, [])
  const fresh = await say('')
  expect(fresh).toContain('At this pace: ≈')
  expect(fresh).toContain('Agents that fit now: ≈')
  expect(fresh).toContain('40% used, resets')
  expect(seen.line).toMatch(/^40% → \d+% at reset · 0 agents/)
  await w.clock.advance(4 * MIN)
  expect(await say('')).not.toContain('ago')
  await w.clock.advance(5 * MIN)
  expect(await say('')).toContain('40% used (read 9 min ago), resets')
  expect(seen.line).toContain('40% (read 9 min ago) → ')
})

for (const [name, kept, told] of [
  ['log, prices known', { cfg: { mode: 'log' } }, true],
  ['log, still learning', { cfg: { mode: 'log' }, cal: undefined }, false],
  ['manual', { cfg: { mode: 'manual' } }, false],
] as const) {
  test(`the first step for a new person: ${name}`, async ($, on) => {
    const { say, seen, w } = await auto(any($), on, { ...kept }, [])
    const text = await say('')
    expect(text.includes('/rubato manual will')).toBe(told)
    expect([seen.toasts.length, w.turns]).toEqual([0, 0])
  })
}

/** As Claude Code really tells of commands: `classic.PostToolUse` never reaches a person's plugin, the built-in
 * guard sends the event past it. Only the call itself and the later notification arrive. */
async function live($: any, on: any, kept: Record<string, unknown> = {}, agents: string[] = []) {
  const open: ((x: unknown) => void)[] = []
  let nth = 0
  const answer = (e: any) => new Promise(done => open.push((out?: unknown) => done(out ?? { result: e.run_in_background ? { backgroundTaskId: `b${nth++}` } : { stdout: 'out' } })))
  const asked: ((x?: unknown) => void)[] = []
  const ask = (e: any) => (String(e.input?.command).startsWith('ask ') ? new Promise(done => asked.push(done)) : Promise.resolve(undefined))
  const x = await auto($, on, { cfg: { mode: 'manual' }, cal: { r: 0, b0: 2, s: [0, 0, 0, 0, 0] }, ...kept }, agents, { bash: answer, ask })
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
const WAITS = 'waiting for tests; more agents won’t help'

test('tests in the background while the conversation waits: said, and no agent is asked for', async ($, on) => {
  const { w, seen, bash, pass, note, say } = await live(any($), on)
  await bash('setsid nohup bash /x/private-tests.sh --all > log 2>&1 &', 0, { bg: true })
  await pass(5)
  const toasts = seen.toasts.length
  await pass(20)
  expect(seen.line).toContain(WAITS)
  expect(seen.toasts.slice(toasts).some(x => x.includes('more, if'))).toBe(false)
  expect(await say('')).toContain(WAITS)
  const text = '<task-id>b0</task-id><status>completed</status>'
  expect((await note('b0')).text).toBe(text)
  await pass(30)
  expect(seen.line).not.toContain('waiting for')
  expect(await say('')).not.toContain('waiting for')
  // No name, path or command text is kept.
  expect(JSON.stringify(w.keys().map(k => w.get(k)))).not.toContain('private')
})

test('long commands that are not named tests are not called tests', async ($, on) => {
  const { seen, bash, pass } = await live(any($), on)
  await any($).turn.start({ text: '', turnId: 't' })
  await bash('bash /x/wait-for-it.sh log', 9)
  await bash('bash /x/wait-for-it.sh log', 9)
  await pass(5)
  expect(seen.line).toContain('waiting for long commands; more agents won’t help')
})

test('fast tests, and a server left running, say nothing', async ($, on) => {
  const { seen, bash, pass, w } = await live(any($), on)
  await bash('npm run dev', 0, { bg: true })
  for (let i = 0; i < 10; i++) {
    await bash('npm test', 0.3)
    await bash('make all', 0.2, { agentId: 'a' })
    await pass(5)
  }
  expect(seen.line).not.toContain('waiting for')
  // And what was run is on record.
  expect(w.get('cmd').k.length).toBe(2)
})

test('another session that waits for tests is heard here', async ($, on) => {
  const now = START / MIN
  const { seen, pass } = await live(any($), on, { 's:other': { t: now, m: 0, n: 0, wait: 2 } })
  await pass(5)
  expect(seen.line).toContain(WAITS)
})

test('the status line: percent, forecast, agents at work; the name is the app’s to give, always English', { options: { language: 'ru' } }, async ($, on) => {
  const { w, seen, measure } = await auto(any($), on, { cfg: { mode: 'manual' } }, ['a', 'b', 'c', 'd', 'e', 'f', 'g'])
  await measure()
  expect(seen.line).toMatch(/^40% → (\d+|>100)% at reset · 7 agents$/)
  w.agents = ['a']
  await measure()
  expect(seen.line).toMatch(/^40% → \d+% at reset · 1 agent( · |$)/)
})

test('the status line with no forecast yet still tells the percent and the agents', async ($, on) => {
  const { seen, measure } = await auto(any($), on, { cfg: { mode: 'manual' }, cal: undefined }, ['a', 'b'])
  await measure()
  expect(seen.line).toBe('40% · 2 agents')
})

test('the last forecast and advice are written for a script to read, with no model turn', async ($, on) => {
  const { w, seen, measure } = await auto(any($), on, { cfg: { mode: 'manual' } }, [])
  await measure()
  const said = w.get('say')
  expect([said.mode, said.used, said.agents, said.advice]).toEqual(['manual', 40, 0, 'more'])
  expect(said.can > 0 && said.end >= 40).toBe(true)
  expect(said.reset).toBe(START / MIN + 180)
  expect(Math.abs(said.t - START / MIN) < 2).toBe(true)
  expect(said.line).toBe(seen.line)
  expect(w.turns).toBe(0)
})

test('in log nothing is advised, so nothing is written for a script', async ($, on) => {
  const { w, measure } = await auto(any($), on, { cfg: { mode: 'log' } }, [])
  await measure()
  expect(w.get('say')).toBe(undefined)
})

test('a server left running is never waited for, whatever was built with the same program before', async ($, on) => {
  const { seen, bash, start, pass, w } = await live(any($), on, {}, [])
  await bash('npm run build', 1)
  await bash('docker compose build', 1)
  await bash('npm run dev', 0, { bg: true })
  await bash('docker compose up', 0, { bg: true })
  await bash('npm run watch', 0, { bg: true })
  await bash('python3 -m http.server', 0, { bg: true })
  await bash('npx vite', 0, { bg: true })
  // Nor in the foreground, however long it stays there.
  const front = await start('npm start')
  await pass(10)
  expect(seen.line).not.toContain('waiting for')
  await pass(120)
  expect(seen.line).not.toContain('waiting for')
  expect(w.get('say').line).not.toContain('waiting for')
  await front()
})

test('one agent of four that runs tests does not hold the work; four of four do', async ($, on) => {
  const { seen, start, pass } = await live(any($), on, {}, ['a', 'b', 'c', 'd'])
  const first = await start('npm test', { agentId: 'a' })
  await pass(10)
  expect(seen.line).not.toContain('waiting for')
  const rest = []
  for (const agentId of ['b', 'c', 'd']) rest.push(await start('npm test', { agentId }))
  await pass(10)
  expect(seen.line).toContain(WAITS)
  await rest.pop()!()
  await pass(5)
  expect(seen.line).not.toContain('waiting for')
  for (const end of [first, ...rest]) await end()
})

test('another session at work keeps the advice about agents, though this one waits', async ($, on) => {
  const now = START / MIN
  const beats = { 's:busy': { t: now + 10, m: 0, n: 3 }, 's:waits': { t: now + 10, m: 0, n: 0, wait: 2 } }
  const { seen, bash, pass } = await live(any($), on, beats, [])
  await bash('npm test', 0, { bg: true })
  await pass(10)
  expect(seen.line).not.toContain('waiting for')
})

test('the result of a command comes back as it was', async ($, on) => {
  const { start } = await live(any($), on)
  const end = await start('npm test')
  const out = { result: { stdout: 'seen', stderr: '', interrupted: false }, text: 'seen' }
  expect(await end(out)).toEqual(out)
})

test('time at a permission question is not the command’s, for an agent as for the conversation', async ($, on) => {
  const { w, seen, pass, answerAsk } = await live(any($), on, {}, ['a'])
  const call = any($).tool.call({ tool: 'Bash', command: 'ask npm test', agentId: 'a' })
  await w.clock.settle()
  await pass(20)
  expect(seen.line).not.toContain('waiting for')
  const end = await answerAsk()
  end!(undefined)
  await call
  await pass(35)
  expect(seen.line).not.toContain('waiting for')
  expect(w.get('cmd')?.k ?? []).toEqual([])
})

test('a refused command, a failed one and a broken-off one teach no usual length', async ($, on) => {
  const { w, start, bash, pass, answerAsk } = await live(any($), on, {}, [])
  const call = any($).tool.call({ tool: 'Bash', command: 'ask make all' })
  await w.clock.settle()
  await answerAsk({ decision: 'deny', reason: 'no' })
  await call
  for (const out of [{ result: { stdout: '' }, isError: true }, { result: { interrupted: true } }, { deny: 'no' }]) {
    const end = await start('npm ci')
    await w.clock.advance(2 * MIN)
    await end(out)
  }
  await bash('cargo build', 2)
  await pass(35)
  expect(w.get('cmd').k.length).toBe(1)
})

test('PowerShell is timed as Bash is', async ($, on) => {
  const { seen, start, pass } = await live(any($), on, {}, [])
  const end = await start('npm test', { tool: 'PowerShell' })
  await pass(10)
  expect(seen.line).toContain(WAITS)
  await end()
})

test('the record of a window keeps the minutes tests held the work, and /rubato tells them', async ($, on) => {
  const { w, say, bash, pass, note, measure } = await live(any($), on, {}, [])
  await bash('npm test', 0, { bg: true })
  await pass(60)
  await note('b0')
  await w.clock.advance(3 * HOUR)
  w.limits = limits(2, START + 9 * HOUR)
  await any($).session.measure({ context: {}, rateLimits: w.limits, changed: ['rateLimits'] })
  await w.clock.advance(2_000)
  const row = w.get('hist').rows[0]
  expect((row.length - 29) % 3).toBe(1)
  expect(row.at(-1) >= 50 && row.at(-1) <= 65).toBe(true)
  expect(await say('report')).toContain('Waiting for tests')
})

test('what is written for a script has an end and a mark of its account, and goes with the advice', async ($, on) => {
  const { w, say, measure } = await auto(any($), on, { cfg: { mode: 'manual' } }, [])
  await measure()
  const said = w.get('say')
  expect(said.till - said.t).toBe(15)
  expect(said.week).toBe(w.get('win').w.r)
  await say('log')
  expect(w.get('say')).toBe(undefined)
})

test('an agent that waits for its background tests is waiting, though nothing is heard of their end', async ($, on) => {
  const { w, seen, start, pass } = await live(any($), on, {}, ['a'])
  await (await start('bash tools/remote-test.sh wt', { bg: true, agentId: 'a' }))()
  w.agents = []
  w.still = ['a']
  await pass(10)
  expect(seen.line).toContain(WAITS)
  expect(seen.toasts.some(x => x.includes('more, if'))).toBe(false)
  // Back at work, then waiting for something else: the mark is gone.
  w.still = []
  w.agents = ['a']
  await pass(5)
  expect(seen.line).not.toContain('waiting for')
  w.agents = []
  w.still = ['a']
  await pass(5)
  expect(seen.line).not.toContain('waiting for')
})

test('one agent waits for its tests while another works: the advice about agents stays', async ($, on) => {
  const { w, seen, start, pass } = await live(any($), on, {}, ['a', 'b'])
  await (await start('npm test', { bg: true, agentId: 'a' }))()
  w.agents = ['b']
  w.still = ['a']
  await pass(10)
  expect(seen.line).not.toContain('waiting for')
})

test('an agent’s background command that is no test is a long one; its server is nothing', async ($, on) => {
  const { w, seen, start, pass } = await live(any($), on, {}, ['a', 'b'])
  await (await start('bash build.sh', { bg: true, agentId: 'a' }))()
  await (await start('npm run dev', { bg: true, agentId: 'b' }))()
  w.agents = []
  w.still = ['a', 'b']
  await pass(10)
  expect(seen.line).toContain('waiting for long commands')
  w.still = ['b']
  await pass(5)
  expect(seen.line).not.toContain('waiting for')
})

test('a session with no window of its own leaves another account’s word as it is', async ($, on) => {
  const word = { t: START / MIN, till: START / MIN + 15, week: 1, line: 'theirs' }
  const { w } = await auto(any($), on, { cfg: { mode: 'manual' }, say: word }, [], { limits: [] })
  await w.clock.advance(10 * MIN)
  expect(w.get('say')).toEqual(word)
})
