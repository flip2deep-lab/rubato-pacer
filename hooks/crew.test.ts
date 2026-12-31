// What the review of 3294981 asked for: an agent's command left in the background, limits when looks fail or say
// little.
import { expect, mock } from 'claude-code/testing'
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
    refuse: undefined as undefined | (() => boolean),
    // While `silent`, words for Claude get no answer: each waits in `open` for the test to answer it.
    silent: false, open: [] as { text: string; answer: (isTaken: boolean) => void }[],
    // While `denied`, a plugin above refuses each `session.append`.
    denied: false,
    // Runs between the taking of the list of agents and its answer.
    listing: undefined as undefined | (() => Promise<void>),
    keys: () => [...held.keys()],
  }
  on('agent.list', async () => {
    const value = [...w.agents.map(id => ({ id, status: 'running' })), ...w.still.map(id => ({ id, status: 'waiting' })), ...w.other]
    await w.listing?.()
    return { value }
  })
  on('session.usage', () => ({ value: { startedAt: START, context: {}, rateLimits: w.limits } }))
  on('command.register', () => ({ value: { command: 'rubaduck' } }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('session.end', (_: any, e: any) => ({ sessionId: e.sessionId }))
  on('session.measure', (_: any, e: any) => ({ changed: e.changed }))
  on('session.state', (_: any, e: any) => ({ status: e.status }))
  on('turn.start', (_: any, e: any) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('prompt.submit', (_: any, e: any) => {
    if (w.silent) return new Promise(done => void w.open.push({ text: e.text, answer: isTaken => {
      if (!isTaken) return done({ drop: 'a stop stands' })
      w.turns++; w.told.push(e); done({ text: e.text })
    } }))
    if (w.refuse?.()) return { drop: 'a stop stands' }
    w.turns++; w.told.push(e); return { text: e.text }
  })
  on('model.complete', () => { w.turns++; return { value: undefined } })
  return w
}
const limits = (five: number, reset: number, week = 30) => [
  { kind: 'five_hour', percentUsed: five, resetsAt: iso(reset) },
  { kind: 'seven_day', percentUsed: week, resetsAt: iso(START + 90 * HOUR) },
]
const START_SESSION = { cwd: '/', surface: 'desktop', isInteractive: true }
const any = (x: unknown) => x as any
const CAL = { r: 0, b0: 8, s: [0, 0, 0, 0, 0] }
const MIN = 60_000
const NOW = START / MIN
async function auto($: any, on: any, kept: Record<string, unknown> = {}, first = ['a'], more: { surfaces?: string[]; isInteractive?: boolean; hang?: boolean; limits?: unknown[]; refuse?: () => boolean; bash?: (e: any) => unknown; ask?: (e: any) => Promise<unknown>; call?: () => unknown } = {}) {
  const w = world(on, { cfg: { mode: 'auto' }, cal: CAL, ...kept })
  w.refuse = more.refuse
  const seen = { ran: [] as any[], started: [] as any[], told: w.told, toasts: [] as string[], line: '', notes: [] as any[], answer: { result: { status: 'async_launched', agentId: 'q' } } as any }
  on('tool.call', (_: any, e: any) => { if (e.tool !== 'ListAgents') seen.ran.push(e); return { result: {} } })
  // The permission question stands between the call and the run.
  on('tool.check', async (_: any, e: any) => (await more.ask?.(e)) ?? { decision: 'allow' })
  on('tool.run', (_: any, e: any) => more.bash!(e) as never)
  on('classic.PostToolUse', () => ({}))
  on('agent.spawn', () => ({ model: 'm', agentId: 'z' }))
  on('session.surfaces', () => ({ value: more.surfaces ?? ['desktop'] }))
  on('agent.limits', () => ({ value: { concurrent: 64, depth: 3, isBackgroundEnabled: true } }))
  on('agent.call', (_: any, e: any) => { seen.started.push(e); if (more.call) return more.call(); if (more.hang) return new Promise(() => {}); w.agents.push('q'); return { value: seen.answer } })
  on('ui.toast', (_: any, e: any) => { seen.toasts.push(e.text); return { value: undefined } })
  on('ui.status', (_: any, e: any) => { seen.line = e.text; return { value: undefined } })
  on('session.append', (_: any, e: any, next: any) => {
    seen.notes.push(e)
    if (w.denied) return { deny: 'not now' }
    if (!w.silent) return next(e)
    return new Promise(done => void w.open.push({ text: e.message.content[0].text, answer: () => done(next(e)) }))
  })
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

type Other = { n: number; still: number; opened: number; died?: number; closed?: number; wrote?: number }

/** The marks of the other sessions, as this one finds them in the store they share: their keys are there from the
 * start, and one with no mark reads as nothing. */
const KEYS = { 's:waiting': 0, 's:silent': 0, 's:crashed': 0, 's:late': 0 }
function shared(on: any) {
  const marks = new Map<string, unknown>()
  const theirs = { key: /^s:(waiting|silent|crashed|late)$/ }
  on('store.get', theirs, (_: any, e: any) => ({ value: marks.get(e.key) }))
  on('store.delete', theirs, (_: any, e: any) => { marks.delete(e.key); return { value: { isDeleted: true } } })
  return marks
}

/** Four other sessions mark by the rule: each minute with agents, every five without. Each fake minute this one's
 * line is held against the truth, as it was now or a minute ago. */
async function five($: any, w: any, marks: Map<string, unknown>, others: Record<string, Other>, minutes: number, seen: { line: string }, own: () => number) {
  const truth = (t: number) => {
    let here = own(), all = here, sessions = 1, unseen = 0
    for (const o of Object.values(others)) {
      if (t < o.opened || (o.closed !== undefined && t >= o.closed)) continue
      const silent = o.died === undefined ? 0 : t - o.died
      if (silent >= 72) continue
      sessions++
      if (silent >= 12) unseen++
      else all += o.n + o.still
    }
    return `here ${here} · all ${all} · sessions ${sessions}${unseen > 0 ? ` · unseen ${unseen}` : ''}`
  }
  const lines: string[] = []
  for (let t = 1; t <= minutes; t++) {
    for (const [id, o] of Object.entries(others)) {
      if (t < o.opened || (o.died !== undefined && t > o.died)) continue
      if (o.closed !== undefined && t >= o.closed) { marks.delete(`s:${id}`); continue }
      if (o.wrote !== undefined && t - o.wrote < (o.n + o.still > 0 ? 1 : 5)) continue
      o.wrote = t
      marks.set(`s:${id}`, { t: NOW + t, m: 0, n: o.n, still: o.still })
    }
    await w.clock.advance(MIN)
    // A minute's grace, both ways: the marks and this session's minute are not in step.
    const fits = [t - 2, t - 1, t, t + 1].map(truth)
    if (!fits.includes(seen.line)) lines.push(`${t}: ${seen.line} for ${truth(t)}`)
  }
  return lines
}

test('five sessions: with waiting agents, silent for an hour, crashed, closed: the count is the truth each minute', async ($, on) => {
  const marks = shared(on)
  const { w, seen } = await auto(any($), on, { cfg: { mode: 'log' }, ...KEYS }, ['a'])
  const others: Record<string, Other> = {
    waiting: { n: 1, still: 2, opened: 1 },
    silent: { n: 0, still: 0, opened: 1 },
    crashed: { n: 3, still: 0, opened: 1, died: 10 },
    late: { n: 2, still: 0, opened: 20, closed: 40 },
  }
  expect(await five(any($), w, marks, others, 100, seen, () => 1)).toEqual([])
  expect(seen.line).toBe('here 1 · all 4 · sessions 3')
  expect(marks.has('s:crashed')).toBe(false)
})

test('this session: a child agent and waiting ones are live, and its mark says which of them run', async ($, on) => {
  const { w, seen } = await auto(any($), on, { cfg: { mode: 'log' } }, ['a'])
  w.other = [{ id: 'child', status: 'running', parentId: 'w' }, { id: 'w', status: 'waiting' }, { id: 'p', status: 'pending' }, { id: 'd', status: 'completed' }]
  await w.clock.advance(MIN + 2_000)
  expect(seen.line).toBe('here 4 · all 4 · sessions 1')
  const mark = w.get(w.keys().find((k: string) => k.startsWith('s:'))!)
  expect([mark.n, mark.still]).toEqual([2, 2])
})

test('every open session marks: each minute with agents, else every five, after forget too, and not once it ends', async ($, on) => {
  const { w, seen, say } = await auto(any($), on, { cfg: { mode: 'log' } }, ['a'])
  const mark = () => w.get(w.keys().find((k: string) => k.startsWith('s:'))!)
  const age = () => Math.round(START / MIN + passed - mark().t)
  let passed = 2 / 60
  const wait = async (n: number) => {
    for (let i = 0; i < n; i++) {
      await w.clock.advance(MIN)
      passed++
      expect(age()).toBeLessThanOrEqual(w.agents.length > 0 ? 1 : 5)
    }
  }
  await wait(8)
  w.agents = []
  await wait(20)
  expect(seen.line).toBe('here 0 · all 0 · sessions 1')
  await say('forget')
  w.agents = ['b']
  await wait(8)
  expect(mark().n).toBe(1)
  expect(seen.line).toBe(undefined)
  w.agents = []
  await wait(12)
  await any($).session.end({ reason: 'clear', sessionId: 's' })
  expect(w.keys().filter((k: string) => k.startsWith('s:'))).toEqual([])
})

test('auto: agents of other sessions that wait take places under the ceiling', { options: { agents: 3 } }, async ($, on) => {
  const { agent } = await auto(any($), on, { 's:other': { t: NOW, m: 0, n: 0, still: 3 } }, [])
  expect((await agent()).deny).toContain('Not an error')
})

test('a spent week with no prices yet: no forecast is shown or written, the reason is', async ($, on) => {
  const { w, seen, measure, say } = await auto(any($), on, { cfg: { mode: 'manual' }, cal: undefined }, ['a'], { limits: limits(40, START + 3 * HOUR, 99) })
  await measure()
  expect(seen.line).not.toContain('at reset')
  expect(seen.line).toContain('week 99%')
  const told = await say('')
  expect(told).toContain('week 99%')
  expect(told).not.toContain('At this pace')
  expect(w.get('say').end).toBe(null)
})

test('the queue of another session is believed only while its mark is fresh', async ($, on) => {
  const { w, measure } = await auto(any($), on, { 's:other': { t: NOW - 3, m: 0, n: 0, still: 0, q: 2 } })
  await w.clock.advance(5 * MIN)
  await measure(41)
  expect(w.get('win').aux.demand).toBeLessThan(4)
})

/** ListAgents as the engine answers it: `total` other local sessions, of which a long listing names only twenty. */
function listed(on: any) {
  const it = { total: 0, calls: 0, answer: undefined as undefined | ((total: number) => unknown) }
  on('tool.call', { tool: 'ListAgents' }, () => {
    it.calls++
    if (it.answer) return it.answer(it.total)
    const rows = Array.from({ length: Math.min(it.total, 20) }, (_, i) => ({ name: `p${i}`, ref: `r${i}`, type: 'interactive', status: 'idle' }))
    return { result: { listing: it.total > 20 ? 'More: cursor "x"' : '', notes: [], sections: [
      { kind: 'subagents', total: 7, rows: [] },
      { kind: 'sessions', source: 'peers', total: it.total, rows },
      { kind: 'sessions', source: 'cloud', total: 4, rows: [] },
    ] } }
  })
  return it
}
async function open($: any, on: any, others: number, kept: Record<string, unknown> = {}) {
  const list = listed(on)
  list.total = others
  const x = await auto($, on, { cfg: { mode: 'log' }, ...kept }, ['a'])
  const pass = async (minutes: number) => { for (let i = 0; i < minutes; i++) await x.w.clock.advance(MIN) }
  return { ...x, list, pass }
}
const mark = (age: number, n = 2) => ({ t: NOW - age, m: 0, n, still: 0 })

test('a silent session that has a mark is seen: nothing is unseen', async ($, on) => {
  const { seen, list, pass } = await open(any($), on, 1, { 's:other': mark(0, 0) })
  await pass(1)
  expect(seen.line).toBe('here 1 · all 1 · sessions 2')
  expect(list.calls).toBeGreaterThan(0)
})

test('an open session without the plugin is one unseen', async ($, on) => {
  const { seen, pass } = await open(any($), on, 1)
  await pass(1)
  expect(seen.line).toBe('here 1 · all 1 · sessions 2 · unseen 1')
})

test('ListAgents is asked every five minutes and when a mark comes or goes, not each minute', async ($, on) => {
  const { list, pass } = await open(any($), on, 0)
  await pass(30)
  expect(list.calls).toBeGreaterThan(5)
  expect(list.calls).toBeLessThan(9)
})

test('a session killed with agents goes within four minutes, and is not told as unseen', async ($, on) => {
  const { w, seen, list, pass } = await open(any($), on, 1, { 's:other': mark(0) })
  await pass(1)
  expect(seen.line).toBe('here 1 · all 3 · sessions 2')
  list.total = 0
  await pass(2)
  expect(w.keys().includes('s:other')).toBe(true)
  await pass(2)
  expect(w.keys().includes('s:other')).toBe(false)
  expect(seen.line).toBe('here 1 · all 1 · sessions 1')
})

test('a mark grown late is a reason to ask at once, not at the next five minutes', async ($, on) => {
  const { list, pass } = await open(any($), on, 1, { 's:other': mark(0) })
  await pass(3)
  const before = list.calls
  await pass(1)
  expect(list.calls).toBe(before + 1)
})

test('a mark found late at the first look is closed by that very look', async ($, on) => {
  const { w } = await open(any($), on, 0, { 's:other': mark(5) })
  expect(w.keys().includes('s:other')).toBe(false)
})

test('a session without agents marks every five minutes, so its mark is late only past eleven', async ($, on) => {
  const { w, pass } = await open(any($), on, 0, { 's:other': mark(0, 0) })
  await pass(10)
  expect(w.keys().includes('s:other')).toBe(true)
  await pass(2)
  expect(w.keys().includes('s:other')).toBe(false)
})

test('a mark says how often it is renewed, and that is believed', async ($, on) => {
  const { w, pass } = await open(any($), on, 0, { 's:other': { ...mark(4, 0), e: 1 } })
  await pass(1)
  expect(w.keys().includes('s:other')).toBe(false)
})

test('of late marks only those beyond the open sessions go, the oldest first', async ($, on) => {
  const { w, seen, pass } = await open(any($), on, 1, { 's:newer': mark(4), 's:older': mark(6) })
  await pass(1)
  expect([w.keys().includes('s:newer'), w.keys().includes('s:older')]).toEqual([true, false])
  expect(seen.line).toBe('here 1 · all 1 · sessions 2 · unseen 1')
})

test('a session outside the list that renews its mark stays', async ($, on) => {
  const marks = shared(on)
  const { w, seen, pass } = await open(any($), on, 0, KEYS)
  for (let i = 0; i < 9; i++) {
    marks.set('s:crashed', mark(-i))
    await pass(1)
  }
  expect(marks.has('s:crashed')).toBe(true)
  expect(seen.line).toBe('here 1 · all 3 · sessions 2')
})

test('with no answer from ListAgents a mark holds twelve minutes, as before', async ($, on) => {
  const list = listed(on)
  list.answer = () => ({ deny: 'no such tool' })
  const { w, seen } = await auto(any($), on, { cfg: { mode: 'log' }, 's:other': mark(5) }, ['a'])
  await w.clock.advance(MIN)
  expect(seen.line).toBe('here 1 · all 3 · sessions 2')
})

test('a mark from the future, the clock set back, is an old one', async ($, on) => {
  const { w, seen, pass } = await open(any($), on, 0, { 's:other': mark(-120) })
  await pass(1)
  expect(w.keys().includes('s:other')).toBe(false)
  expect(seen.line).toBe('here 1 · all 1 · sessions 1')
})

test('a mark a minute ahead is a fresh one', async ($, on) => {
  const { seen, pass } = await open(any($), on, 1, { 's:other': mark(-2) })
  await pass(1)
  expect(seen.line).toBe('here 1 · all 3 · sessions 2')
})

test('an old mark of an open session stays and is one unseen', async ($, on) => {
  const { w, seen, pass } = await open(any($), on, 1, { 's:other': mark(13) })
  await pass(1)
  expect(seen.line).toBe('here 1 · all 1 · sessions 2 · unseen 1')
  expect(w.keys().includes('s:other')).toBe(true)
})

for (const [name, answer] of [
  ['is refused', () => ({ deny: 'no such tool' })],
  ['fails', () => { throw new Error('broken') }],
  ['answers in another shape', () => ({ result: { listing: 'two sessions' } })],
  ['names no total', () => ({ result: { sections: [{ kind: 'sessions', source: 'peers', rows: [] }] } })],
] as const) {
  test(`ListAgents ${name}: the marks alone are counted, an old one an hour as unseen`, async ($, on) => {
    const list = listed(on)
    list.answer = answer
    const { w, seen } = await auto(any($), on, { cfg: { mode: 'log' }, 's:other': mark(13) }, ['a'])
    await w.clock.advance(MIN)
    expect(seen.line).toBe('here 1 · all 1 · sessions 2 · unseen 1')
    expect(w.keys().includes('s:other')).toBe(true)
    expect(list.calls).toBeGreaterThan(0)
  })
}

test('thirty sessions, more than one page names: all are counted', async ($, on) => {
  const { seen, pass } = await open(any($), on, 30, { 's:other': mark(0, 0) })
  await pass(1)
  expect(seen.line).toBe('here 1 · all 1 · sessions 31 · unseen 29')
})

const week = (p: number) => [
  { kind: 'five_hour', percentUsed: 40, resetsAt: iso(START + 3 * HOUR) },
  { kind: 'seven_day', percentUsed: p, resetsAt: iso(START + 100 * HOUR) },
]

test('past the last step a running turn gets no letter', async ($, on) => {
  const { w, measure } = await auto(any($), on, {}, ['a'], { limits: limits(98, START + HOUR) })
  await any($).turn.start({ text: '', turnId: 't1' })
  await measure(98)
  expect(w.told.filter(x => x.text.includes('limit is at'))).toEqual([])
})

test('/rubaduck names about when the week comes to its stop', async ($, on) => {
  const day = (d: number) => [0, 300, 600].map(x => [NOW - d * 1440 - x, 50, 40, 6, 2, 0, 5, 5, 1, 1, 0, 92, 0, 0, 0, 0, 0, 0, 0, 300, 2, 0])
  const hist = { rows: [...day(2), ...day(1), ...day(0)].sort((a, b) => a[0]! - b[0]!), weeks: [], resets: [] }
  const { say } = await auto(any($), on, { cfg: { mode: 'manual' }, hist }, ['a'], { limits: week(60) })
  expect(await say('')).toContain('the week lasts until about')
})

test('a spent week is told in one toast, with its date', async ($, on) => {
  const { w, seen, measure } = await auto(any($), on, { cfg: { mode: 'manual' } }, ['a'], { limits: week(99) })
  for (let i = 0; i < 20; i++) {
    await any($).session.measure({ context: {}, rateLimits: week(99), changed: ['rateLimits'] })
    await w.clock.advance(MIN)
  }
  // A stuck agent is another matter.
  expect(seen.toasts.filter(x => /week/i.test(x))).toEqual([expect.stringContaining('no new agents until')])
})

test('the minute a turn ended starts the silence, though no look saw it run', async ($, on) => {
  const { w } = await auto(any($), on, {}, Array.from({ length: 30 }, (_, i) => `a${i}`), { limits: limits(76, START + HOUR) })
  const on_ = () => w.told.filter(x => x.text.includes('limit has been reset')).length
  await any($).turn.start({ text: '', turnId: 't1' })
  await any($).session.measure({ context: {}, rateLimits: limits(76, START + HOUR), changed: ['rateLimits'] })
  await w.clock.advance(2_000)
  await any($).turn.complete({ turnId: 't1', answer: '' })
  w.agents = []
  await w.clock.advance(63 * MIN)
  expect(on_()).toBe(0)
  await any($).turn.start({ text: '', turnId: 't2' })
  await any($).turn.complete({ turnId: 't2', answer: '' })
  await w.clock.advance(3 * MIN)
  expect(on_()).toBe(0)
  await w.clock.advance(20 * MIN)
  expect(on_()).toBe(1)
})

const failedRuns = (w: any) => w.told.filter((x: any) => x.text.includes('could not be started'))

test('the word of a queued agent that did not start is outside the three turns of its own', { options: { agents: 1 } }, async ($, on) => {
  const { w, seen, agent } = await auto(any($), on, { turns: { r: NOW + 180, n: 3 } }, ['a'])
  expect((await agent()).deny).toContain('Not an error')
  seen.answer = { deny: 'broken' }
  w.agents = []
  for (let i = 0; i < 5; i++) await w.clock.advance(MIN)
  expect(failedRuns(w).length).toBe(1)
  // Neither in the three, nor in the count that sends `auto` back to `log`.
  expect([w.get('turns').n, w.get('win').did[2]]).toEqual([3, 0])
})

test('two such words are a pause apart', { options: { agents: 1 } }, async ($, on) => {
  const { w, seen, agent } = await auto(any($), on, {}, ['a'])
  await agent({ description: 'one', prompt: 'one' })
  await agent({ description: 'two', prompt: 'two' })
  seen.answer = { deny: 'broken' }
  w.agents = []
  for (let i = 0; i < 5; i++) await w.clock.advance(MIN)
  w.agents = []
  for (let i = 0; i < 20; i++) await w.clock.advance(MIN)
  expect(failedRuns(w).length).toBe(1)
  for (let i = 0; i < 15; i++) await w.clock.advance(MIN)
  expect(failedRuns(w).length).toBe(2)
})

test('from 97 % the word waits for the reset, and is kept with the session state meanwhile', { options: { agents: 1 } }, async ($, on) => {
  let kept: unknown
  on('state.set', async (_: any, e: any, next: any) => {
    if (e.key === 'news') kept = e.value
    return next(e)
  })
  const { w, seen, agent, measure, say } = await auto(any($), on, {}, ['a'])
  await agent()
  seen.answer = { deny: 'broken' }
  await measure(98)
  await say('run')
  await w.clock.advance(MIN)
  for (let i = 0; i < 40; i++) await w.clock.advance(MIN)
  expect(failedRuns(w)).toEqual([])
  expect(JSON.stringify(kept)).toContain('could not be started')
  await w.clock.advance(3 * HOUR)
  expect(failedRuns(w).length).toBe(1)
  expect(JSON.stringify(kept)).not.toContain('could not be started')
})

test('a refused word of a queued agent is kept, and comes a minute or more later', { options: { agents: 1 } }, async ($, on) => {
  let tries = 0
  const { w, seen, agent } = await auto(any($), on, {}, ['a'], { refuse: () => ++tries < 3 })
  await agent()
  seen.answer = { deny: 'broken' }
  w.agents = []
  for (let i = 0; i < 20; i++) await w.clock.advance(MIN)
  expect([tries, failedRuns(w).length]).toEqual([3, 1])
})

test('a session that heard no limits keeps the limit it finds in the store when its looks fail', { options: { agents: 3 } }, async ($, on) => {
  const down = { on: false }
  const wrapped: any = (name: string, ...rest: any[]) => {
    const run = rest.pop()
    return on(name as never, ...(rest as []), ((...args: any[]) => (down.on && name === 'agent.list' ? { deny: 'down' } : run(...args))) as never)
  }
  const win = { r: NOW + 90, from: NOW - 60, p0: 10, t: NOW, p: 100, at: NOW, m: 1, n: 0, H: 1, A: 0, Ha: 1, Aa: 0, seg: [NOW, 10, 0, 0], s: [0, 0, 0, 0, 0], alone: [0, 0], goal: 92, full: NOW, hour: null, w: null, ws: 0, top: 0, ss: 0, did: [0, 0, 0, 0], busy: 0, mode: 2, cap: 0 }
  const { w, agent } = await auto(any($), wrapped, { win }, [], { limits: [] })
  down.on = true
  for (let i = 0; i < 20; i++) await w.clock.advance(MIN)
  expect((await agent()).deny).toContain('Not an error')
})

/** Another session's mark, of this minute whenever it is read. */
function beating(on: any, beat: Record<string, unknown>) {
  const at = { t: NOW }
  on('store.get', { key: /^s:other$/ }, () => ({ value: { ...beat, t: at.t } }))
  return at
}

test("a place asked for by another session is neither room nor a standing queue", async ($, on) => {
  const at = beating(on, { m: 0, n: 2, still: 0, q: 1, c: 1 })
  const { w } = await auto(any($), on, { cfg: { mode: 'auto' }, cal: { r: 0, b0: 0.3, s: [1000, 0, 1000, 300, 300] }, 's:other': {} }, ['a', 'b'])
  for (let i = 0; i < 60; i++) {
    at.t += 1 / 3
    await w.clock.advance(MIN / 3)
  }
  expect(w.get('win').aux.stood).toBe(0)
})

test('a place asked for by another session is not given to a new call here', { options: { agents: 3 } }, async ($, on) => {
  beating(on, { m: 0, n: 0, still: 0, c: 2 })
  const { agent } = await auto(any($), on, { cal: { r: 0, b0: 0.3, s: [1000, 0, 1000, 300, 300] }, 's:other': {} }, ['a'])
  expect((await agent()).deny).toContain('Not an error')
})

test('a launch from the queue not answered yet is in the mark at once, with no look between', { options: { agents: 1 } }, async ($, on) => {
  const { w, seen, agent, say } = await auto(any($), on, {}, ['a'], { hang: true })
  await agent()
  const own = () => w.get(w.keys().find((k: string) => k.startsWith('s:')) as string)
  expect(own().c).toBe(undefined)
  w.agents = []
  // The one way the queue goes with no look after it.
  await say('forget')
  expect([seen.started.length, own().c]).toEqual([1, 1])
})

test('a week that fell inside its own reset is believed at once: the queue goes at the next look', async ($, on) => {
  const { w, seen, agent } = await auto(any($), on, { cal: { r: 0, b0: 0.3, s: [1000, 0, 1000, 300, 300] } }, ['a'])
  const tell = async (week: number) => {
    w.limits = limits(40, START + 3 * HOUR, week)
    await any($).session.measure({ context: {}, rateLimits: w.limits, changed: ['rateLimits'] })
    await w.clock.advance(2_000)
  }
  await tell(98)
  expect((await agent()).deny).toContain('Not an error')
  await tell(2)
  expect([w.get('win').w.p, seen.started.length]).toEqual([2, 1])
  // A session asleep since before the fall goes on saying 98.
  w.limits = limits(40, START + 3 * HOUR, 98)
  await w.clock.advance(2 * MIN)
  expect((await agent({ description: 'next', prompt: 'next' })).deny).toBe(undefined)
  // A rise told anew counts again.
  await tell(99)
  expect(w.get('win').w.p).toBe(99)
  expect((await agent({ description: 'last', prompt: 'last' })).deny).toContain('Not an error')
})

// М3-С1: a mark grown late keeps its agents' places while Claude Code lists its session.
const CAL5 = { r: 0, b0: 0.3, s: [1000, 0, 1000, 300, 300] }
const cap5 = { options: { agents: 5 } }
async function crowd($: any, on: any, listedOthers: number | null, theirs: Record<string, unknown>, mine: string[] = []) {
  const list = listed(on)
  list.total = listedOthers ?? 0
  if (listedOthers === null) list.answer = () => ({ deny: 'no such tool' })
  return auto($, on, { cfg: { mode: 'auto' }, cal: CAL5, ...theirs }, mine)
}
for (const age of [4, 10, 13]) {
  test(`a mark ${age} minutes old of a listed session keeps the places of its agents`, cap5, async ($, on) => {
    const { agent, seen } = await crowd(any($), on, 1, { 's:other': mark(age, 5) })
    expect((await agent()).deny).toContain('Not an error')
    expect(seen.line).toContain('unseen 1')
  })
}
test('after a sleep the marks of the others still count towards the ceiling', cap5, async ($, on) => {
  const { agent } = await crowd(any($), on, 1, { 's:other': mark(10, 3) }, ['a', 'b'])
  expect((await agent()).deny).toContain('Not an error')
})
test('the places of a session no longer listed are free', cap5, async ($, on) => {
  const { agent } = await crowd(any($), on, 0, { 's:other': mark(10, 5) })
  expect((await agent()).deny).toBe(undefined)
})
test('with no answer from ListAgents an old mark holds no place past twelve minutes, as before', cap5, async ($, on) => {
  const { agent } = await crowd(any($), on, null, { 's:other': mark(13, 5) })
  expect((await agent()).deny).toBe(undefined)
})
test('the places of a late session do not make the queue stand with room', cap5, async ($, on) => {
  const { w, agent } = await crowd(any($), on, 1, { 's:other': mark(10, 5) })
  await agent()
  for (let i = 0; i < 20; i++) await w.clock.advance(MIN)
  expect(w.get('win').aux.stood).toBe(0)
})

// СТ-7: an agent asked for is told to the others before it is asked for, and stays told till it is seen.
// Past the two minutes a queue is believed for, and late besides.
for (const age of [2.5, 10]) {
  test(`an agent asked for by a session silent for ${age} minutes keeps its place`, { options: { agents: 1 } }, async ($, on) => {
    const { agent } = await crowd(any($), on, 1, { 's:other': { ...mark(age, 0), c: 1, e: 1 } })
    expect((await agent()).deny).toContain('Not an error')
  })
}
const ownMark = (w: any) => w.get(w.keys().find((k: string) => k.startsWith('s:')) as string)
test("an agent of Claude's is in the mark before it is asked for", { options: { agents: 3 } }, async ($, on) => {
  let seenIn: unknown = 'never asked'
  const { w, agent } = await auto(any($), on, { cal: CAL5 }, [], { ask: async (e: any) => (e.tool === 'Agent' && (seenIn = ownMark(w).c), { decision: 'allow' }) })
  expect((await agent()).deny).toBe(undefined)
  expect(seenIn).toBe(1)
})
test('an agent of the queue is in the mark before it is asked for', { options: { agents: 1 } }, async ($, on) => {
  let store: any
  let seenIn: unknown = 'never asked'
  const call = () => { seenIn = ownMark(store).c; store.agents.push('q'); return { value: { result: { status: 'async_launched', agentId: 'q' } } } }
  const { w, agent } = await auto(any($), on, { cal: CAL5 }, ['a'], { call })
  store = w
  expect((await agent()).deny).toContain('Not an error')
  w.agents = []
  await w.clock.advance(MIN)
  expect(seenIn).toBe(1)
})
for (const how of ['refuses', 'does not answer'] as const) {
  // Held only if the place has lapsed: in doubt nobody is, and the queue neither loses a task nor starts it twice.
  test(`a store that ${how} the mark of an agent holds neither a call nor the queue`, { options: { agents: 1 } }, async ($, on) => {
    let met = 0
    on('store.set', { key: /^s:/ }, (_: any, e: any, next: any) => {
      if (!e.value.c) return next(e)
      met++
      if (how === 'refuses') throw new Error('the store is down')
      return new Promise(() => {})
    })
    const { w, agent, seen } = await auto(any($), on, { cal: CAL5 }, [])
    const pass = async () => { for (let i = 0; i < 36; i++) await w.clock.advance(5_000) }
    const one = agent()
    await pass()
    expect([(await one).deny, met > 0]).toEqual([undefined, true])
    w.agents = ['a']
    await pass()
    expect((await agent({ description: 'next', prompt: 'next' })).deny).toContain('Not an error')
    w.agents = []
    await pass()
    await pass()
    expect(seen.started.length).toBe(1)
  })
}
test('an agent born while the count is made is counted', { options: { agents: 1 } }, async ($, on) => {
  let born: (() => void) | undefined
  let isRacing = false
  let store: any
  const call = async () => {
    await new Promise<void>(done => (born = done))
    store.agents.push('q')
    return { value: { result: { status: 'async_launched', agentId: 'q' } } }
  }
  const { w, agent } = await auto(any($), on, { cal: CAL5 }, ['a'], { call })
  store = w
  // The list is taken, then the agent is born and its call answered, and only then the list is heard.
  w.listing = async () => {
    if (!isRacing) return
    isRacing = false
    born!()
    for (let i = 0; i < 200; i++) await null
  }
  expect((await agent()).deny).toContain('Not an error')
  w.agents = []
  // Past the minute its place is kept.
  for (let i = 0; i < 4; i++) await w.clock.advance(MIN)
  expect(born).toBeDefined()
  isRacing = true
  expect((await agent({ description: 'next', prompt: 'next' })).deny).toContain('Not an error')
  expect(isRacing).toBe(false)
})

// М3-Н1: what the marks say while ListAgents is being asked.
test('the marks are read after ListAgents has answered', cap5, async ($, on) => {
  const marks = shared(on)
  marks.set('s:waiting', { t: NOW, m: 0, n: 3, still: 0 })
  const list = listed(on)
  list.total = 2
  const rows = list
  const { agent } = await auto(any($), on, { cfg: { mode: 'auto' }, cal: CAL5, ...KEYS }, [])
  marks.set('s:late', mark(13, 0))
  list.answer = () => {
    marks.set('s:waiting', { t: NOW, m: 0, n: 5, still: 0 })
    list.answer = undefined
    return { result: { sections: [{ kind: 'sessions', source: 'peers', total: rows.total, rows: [] }] } }
  }
  expect((await agent()).deny).toContain('Not an error')
})

// М3-Н2: an agent let through keeps its place while its permission is being asked.
function asking() {
  const it = { open: [] as ((x: unknown) => void)[], ask: () => new Promise<unknown>(done => void it.open.push(done)) }
  return it
}
for (const [name, answer, after] of [['refused', { decision: 'deny', message: 'no' }, undefined], ['never answered', null, 61]] as const) {
  test(`an agent waiting for its permission keeps its place till it is ${name}`, { options: { agents: 1 } }, async ($, on) => {
    const q = asking()
    let first = true
    const { w, agent, seen } = await auto(any($), on, { cal: CAL5 }, [], { ask: async (e: any) => (e.tool === 'Agent' && first ? ((first = false), q.ask()) : { decision: 'allow' }) })
    const own = () => w.get(w.keys().find((k: string) => k.startsWith('s:')) as string)
    const one = agent()
    for (let i = 0; i < 3; i++) await w.clock.advance(MIN)
    expect(own().c).toBe(1)
    expect((await agent({ description: 'second' })).deny).toContain('Not an error')
    expect(seen.started.length).toBe(0)
    if (answer) {
      q.open[0]!(answer)
      await one
    } else for (let i = 0; i < after!; i++) await w.clock.advance(MIN)
    for (let i = 0; i < 2; i++) await w.clock.advance(MIN)
    // The place is free: what was queued behind it starts.
    expect(seen.started.length).toBe(1)
    q.open[0]?.({ decision: 'deny', message: 'no' })
    await one
  })
}

// М3-Н3: word of tasks that did not start takes three turns of its own in a window at most.
test('a fourth word of tasks that do not start goes back to log and names all that did not', { options: { agents: 1 } }, async ($, on) => {
  const { w, seen, say, measure, agent } = await auto(any($), on, { cal: CAL5 }, [])
  seen.answer = { deny: 'no such agent' }
  for (let i = 1; i <= 4; i++) {
    w.agents = ['x']
    await measure()
    await agent({ description: `task ${i}` })
    if (i === 4) await agent({ description: 'task last' })
    w.agents = []
    await measure()
    await w.clock.advance(31 * MIN)
    if (i < 4) expect([w.told.length, w.get('cfg').mode]).toEqual([i, 'auto'])
  }
  expect([w.told.length, w.get('cfg').mode]).toEqual([4, 'log'])
  expect(w.told[3].text).toContain('"task 4"')
  expect(w.told[3].text).toContain('"task last"')
  expect(w.told[3].text).toContain('stopped queueing')
  expect(seen.toasts.some(x => x.startsWith('Back to log') && x.includes('did not start'))).toBe(true)
  for (let i = 0; i < 40; i++) await w.clock.advance(MIN)
  expect(w.told.length).toBe(4)
  // `auto` chosen again in the same window: what does not start now is read with the next request, begins no turn.
  await say('auto')
  w.agents = ['x']
  await measure()
  await agent({ description: 'task more' })
  w.agents = []
  await measure()
  await w.clock.advance(31 * MIN)
  expect(w.told.length).toBe(4)
  expect(JSON.stringify(seen.notes)).toContain('task more')
})

test('the word that ends the queue is said again when it is refused, once', { options: { agents: 1 } }, async ($, on) => {
  let drop = false
  const { w, seen, measure, agent } = await auto(any($), on, { cal: CAL5 }, [], { refuse: () => drop })
  seen.answer = { deny: 'no' }
  for (let i = 1; i <= 4; i++) {
    w.agents = ['x']
    await measure()
    await agent({ description: `task ${i}` })
    w.agents = []
    drop = i === 4
    await measure()
    await w.clock.advance(31 * MIN)
  }
  expect(w.told.length).toBe(3)
  drop = false
  for (let i = 0; i < 3; i++) await w.clock.advance(MIN)
  expect(w.told.length).toBe(4)
  expect(w.told[3].text.split('stopped queueing').length).toBe(2)
})

// 4-Н-4: what Claude is told names the mode that is.
test('a fourth word of tasks that do not start, after the person chose manual, ends nothing', { options: { agents: 1 } }, async ($, on) => {
  const { w, seen, say, measure, agent } = await auto(any($), on, { cal: CAL5 }, [])
  seen.answer = { deny: 'no such agent' }
  for (let i = 1; i <= 4; i++) {
    w.agents = ['x']
    await measure()
    await agent({ description: `task ${i}` })
    if (i === 4) await say('manual')
    w.agents = []
    await measure()
    await w.clock.advance(31 * MIN)
  }
  expect(w.get('cfg').mode).toBe('manual')
  expect(w.told.length).toBe(4)
  expect(w.told[3].text).toContain('"task 4"')
  expect(w.told[3].text).not.toContain('mode')
  expect(seen.toasts.some(x => x.startsWith('Back to log'))).toBe(false)
})

// 4-Н-2: a queue that stands for the places of a silent session says so, and counts as the queue does.
for (const lang of ['en', 'ru'] as const) {
  test(`auto: the places a silent session holds are named (${lang})`, { options: { agents: 5, language: lang } }, async ($, on) => {
    const list = listed(on)
    list.total = 1
    const { w, seen, agent, say } = await auto(any($), on, { cal: CAL5, 's:other': { t: NOW - 10, m: 0, n: 5, still: 0, e: 1 } }, [])
    await w.clock.advance(MIN)
    expect((await agent()).deny).toContain('Not an error')
    await w.clock.advance(MIN)
    const told = await say('')
    const why = lang === 'en' ? 'unseen 1 holds 5 places' : 'не вижу 1, держит мест: 5'
    expect(told).toContain(why)
    expect(told).toContain(lang === 'en' ? 'fit now: ≈0' : 'сейчас: ≈0')
    expect(told).not.toContain('≈5')
    expect(seen.line).toContain(why)
    // For a script: always English.
    expect(w.get('say').line).toContain('unseen 1 holds 5 places')
    expect(seen.started.length).toBe(0)
  })
}

test('auto: a silent session that holds some places leaves the number the queue goes by', { options: { agents: 5 } }, async ($, on) => {
  const list = listed(on)
  list.total = 1
  const { w, agent, say } = await auto(any($), on, { cal: CAL5, 's:other': { t: NOW - 10, m: 0, n: 3, still: 0, e: 1 } }, [])
  await w.clock.advance(MIN)
  expect(await say('')).toContain('fit now: ≈2')
  expect((await agent()).deny).toBe(undefined)
  expect((await agent({ description: 'b' })).deny).toBe(undefined)
  expect((await agent({ description: 'c' })).deny).toContain('Not an error')
})

// The place of a session that is gone, while another without the plugin is open: as long with a clock set back.
for (const [name, age] of [['told late', 0], ['the clock set back an hour', -60]] as const) {
  test(`a mark nobody renews goes within 73 minutes: ${name}`, { timeoutMs: 60_000 }, async ($, on) => {
    const { w, pass } = await open(any($), on, 1, { 's:other': mark(age) })
    await pass(60)
    expect(w.keys().includes('s:other')).toBe(true)
    await pass(14)
    expect(w.keys().includes('s:other')).toBe(false)
  })
}

// 4-Н-3: a promise nobody waits for takes its own failure.
for (const [name, key] of [['the count of its own turns', 'wakes'], ['the news', 'news']] as const) {
  test(`auto: a word of the queue entered and ${name} cannot be written: nothing is left unhandled`, { options: { agents: 1 } }, async ($, on) => {
    let down = false
    on('state.set', async (_: any, e: any, next: any) => {
      if (down && e.key === key) return { deny: 'down' }
      return next(e)
    })
    const { w, seen, measure, agent } = await auto(any($), on, { cal: CAL5 }, ['x'], { refuse: () => ((down = true), false) })
    seen.answer = { deny: 'no' }
    await agent()
    w.agents = []
    await measure()
    await w.clock.advance(2 * MIN)
    expect(w.told.length).toBeGreaterThan(0)
  })
}

test('/rubaduck run whose refusal cannot be written: nothing is left unhandled', { options: { agents: 1 } }, async ($, on) => {
  let down = false
  on('state.set', async (_: any, e: any, next: any) => {
    if (down && e.key === 'news') return { deny: 'down' }
    return next(e)
  })
  const { w, seen, agent, say } = await auto(any($), on, { cal: CAL5 }, ['x'])
  seen.answer = { deny: 'no' }
  await agent()
  down = true
  expect(await say('run')).toContain('look')
  await w.clock.advance(MIN)
  expect(seen.started.length).toBe(1)
})

// Where the limit, not the ceiling, is what binds: the silent ones' places come off its number too.
for (const [theirs, fits] of [[0, 3], [1, 2]] as const) {
  test(`auto: the limit takes ${fits} beside ${theirs} agents of a silent session, shown and let through alike`, { options: { agents: 64 } }, async ($, on) => {
    const list = listed(on)
    list.total = 1
    const { w, agent, say } = await auto(any($), on, { cal: { r: 0, b0: 4, s: [0, 0, 0, 0, 0] }, 's:other': { t: NOW - 10, m: 0, n: theirs, still: 0, e: 1 } }, [])
    await w.clock.advance(MIN)
    expect(await say('')).toContain(`fit now: ≈${fits}`)
    for (let i = 0; i < fits; i++) expect((await agent({ description: `x${i}` })).deny).toBe(undefined)
    expect((await agent({ description: 'over' })).deny).toContain('Not an error')
  })
}

// СТ-1: the marks were read before the version of the places, so a neighbour that started between the two was seen
// neither at work nor in a place.
for (const starts of [false, true]) test(`a neighbour that ${starts ? 'starts' : 'does nothing'} while this session counts is ${starts ? 'not overlooked' : 'no hindrance'}`, { options: { agents: 1 } }, async ($, on) => {
  let isArmed = false
  // The places of the neighbours and the one mark, both kept here: a test hook writes no store.
  let slot = { value: [] as unknown[], version: 1 }
  // Idle at first: a key with no mark is thrown away.
  let mark = { t: NOW, m: 0, n: 0, still: 0, by: [], wait: 0, e: 5 }
  on('store.get', { key: 'slot' }, (_: any, e: any) => (e.isVersioned ? { value: slot.value, version: slot.version } : { value: slot.value }))
  on('store.set', { key: 'slot' }, (_: any, e: any) => {
    const only = e.ifVersion
    const isSet = only === undefined || only === slot.version
    if (isSet) slot = { value: e.value, version: slot.version + 1 }
    return { value: { isSet, version: slot.version } }
  })
  on('store.get', { key: 's:near' }, () => ({ value: mark }))
  // `cal` is read after the marks: by then the neighbour has marked its agent and given its place back.
  on('store.get', { key: 'cal' }, async (_: any, e: any, next: any) => {
    const ran = await next(e)
    if (isArmed && starts) {
      mark = { t: NOW + 0.03, m: 0, n: 1, still: 0, by: [], wait: 0, e: 1 }
      slot = { value: [], version: slot.version + 1 }
    }
    isArmed = false
    return ran
  })
  const { seen, agent } = await auto($, on, { 's:near': 0 }, [])
  isArmed = true
  const ran: any = await agent()
  expect(isArmed).toBe(false)
  expect(Boolean(ran.deny)).toBe(starts)
  expect(seen.ran).toHaveLength(starts ? 0 : 1)
})

// СТ-3: the news would not take the word, and it was gone.
test('the word of a queued agent that did not start is told, though the state takes no word just then', { options: { agents: 1 } }, async ($, on) => {
  let isDown = false
  on('state.set', async (_: any, e: any, next: any) => (e.key === 'news' && isDown ? { deny: 'down' } : next(e)))
  const { w, seen, agent } = await auto(any($), on, {}, ['a'])
  await agent()
  seen.answer = { deny: 'broken' }
  isDown = true
  w.agents = []
  for (let i = 0; i < 20; i++) await w.clock.advance(MIN)
  expect(failedRuns(w).length).toBe(1)
})

// В-1 of the review of 18f0b11: a wait that ended did not end the call, and the same words were sent again and again.
const count = (list: { text: string }[], part: string) => list.filter(x => x.text.includes(part)).length
async function failing($: any, on: any) {
  const it = await auto($, on, {}, ['a'])
  const pass = async (minutes: number) => {
    for (let i = 0; i < minutes; i++) await it.w.clock.advance(MIN)
  }
  await $.turn.start({ text: '', turnId: 't1' })
  await it.agent()
  it.seen.answer = { deny: 'broken' }
  it.w.silent = true
  return { ...it, pass }
}
for (const minutes of [15, 60]) {
  test(`no answer for ${minutes} minutes: the word of a refused task is sent once`, { options: { agents: 1 } }, async ($, on) => {
    const { w, pass } = await failing(any($), on)
    w.agents = []
    await pass(minutes)
    expect(count(w.open, 'could not be started')).toBe(1)
  })
}

test('a new word goes at once and alone while another has no answer; late answers end both', { options: { agents: 1 } }, async ($, on) => {
  let news: unknown
  on('state.set', async (_: any, e: any, next: any) => {
    if (e.key === 'news') news = e.value
    return next(e)
  })
  const { w, agent, pass } = await failing(any($), on)
  w.agents = []
  await pass(3)
  w.agents = ['a']
  await agent({ description: 'second' })
  w.agents = []
  await pass(3)
  expect(w.open.length).toBe(2)
  expect(w.open[1]!.text).toContain('"second"')
  expect(w.open[1]!.text).not.toContain('"look"')
  for (const x of w.open) x.answer(true)
  w.silent = false
  await pass(10)
  expect([w.open.length, w.told.length, (news as any).value]).toEqual([2, 2, []])
})

test('a word refused late is sent again, once', { options: { agents: 1 } }, async ($, on) => {
  const { w, pass } = await failing(any($), on)
  w.agents = []
  await pass(20)
  expect(w.open.length).toBe(1)
  w.silent = false
  w.open[0]!.answer(false)
  await pass(10)
  expect(count(w.told, 'could not be started')).toBe(1)
})

test('a dropped task is read once however long `session.append` is silent; the next one goes meanwhile', { options: { agents: 1 } }, async ($, on) => {
  const { w, seen, agent, say } = await auto(any($), on, {}, ['a'])
  await agent({ description: 'one', prompt: 'one' })
  await agent({ description: 'two', prompt: 'two' })
  w.silent = true
  void say('drop 1')
  for (let i = 0; i < 20; i++) await w.clock.advance(MIN)
  expect(count(w.open, '"one"')).toBe(1)
  void say('drop 1')
  await w.clock.advance(2_000)
  expect(w.open.length).toBe(2)
  expect(w.open[1]!.text).not.toContain('"one"')
  w.silent = false
  for (const x of w.open) x.answer(true)
  for (let i = 0; i < 10; i++) await w.clock.advance(MIN)
  expect(seen.notes.length).toBe(2)
})

test('after the last word, what `session.append` does not answer is not sent again', { options: { agents: 1 } }, async ($, on) => {
  const { w, seen, say, measure, agent } = await auto(any($), on, { cal: CAL5 }, [])
  seen.answer = { deny: 'no such agent' }
  const fail = async (name: string) => {
    w.agents = ['x']
    await measure()
    await agent({ description: name })
    w.agents = []
    await measure()
    await w.clock.advance(31 * MIN)
  }
  for (let i = 1; i <= 4; i++) await fail(`task ${i}`)
  await say('auto')
  w.silent = true
  await fail('more')
  for (let i = 0; i < 30; i++) await w.clock.advance(MIN)
  expect([w.told.length, count(w.open, '"more"')]).toEqual([4, 1])
})

// Н-1: the write of what left the queue was given up, the task went back to it, and then the write landed.
test('a late write of what left the queue takes nothing from it after a reload', { options: { agents: 1 } }, async ($, on) => {
  let isDown = false
  let land: undefined | (() => Promise<unknown>)
  let isLanded = false
  on('state.set', async (_: any, e: any, next: any) => (e.key === 'held' && isDown ? { deny: 'down' } : next(e)))
  on('store.set', { key: /^off:/ }, (_: any, e: any, next: any) => {
    if (!isDown || isLanded) return next(e)
    if (land) return { deny: 'down' }
    return new Promise(done => void (land = async () => done(await next(e))))
  })
  const { w, seen, agent, say } = await auto(any($), on, {}, ['a'])
  await agent()
  isDown = true
  w.agents = []
  for (let i = 0; i < 8; i++) await w.clock.advance(MIN)
  expect(seen.started.length).toBe(0)
  isLanded = true
  await land!()
  await w.clock.advance(2_000)
  w.agents = ['a']
  isDown = false
  await any($).session.start(START_SESSION)
  await w.clock.advance(2_000)
  expect(await say('')).toContain('look')
})

// Н-3 of the second look at 3c2bc14: a write of the news that lands after its wait must not say the word twice.
const times = (list: { text: string }[], part: string) => list.map(x => x.text).join().split(part).length - 1
for (const [when, isRefused] of [['before it is said', true], ['after it is said', false]] as const) {
  for (const lands of [true, false]) {
    test(`a write of the news that ${lands ? 'lands' : 'fails'} late, ${when}: the word is said once`, { options: { agents: 1 } }, async ($, on) => {
      let held: undefined | (() => Promise<unknown>)
      let isSlow = false
      on('state.set', async (_: any, e: any, next: any) => {
        if (e.key !== 'news' || !isSlow || held) return next(e)
        return new Promise(done => void (held = async () => done(lands ? await next(e) : { deny: 'down' })))
      })
      let isDropped = isRefused
      const { w, seen, agent } = await auto(any($), on, {}, ['a'], { refuse: () => isDropped })
      const pass = async (minutes: number) => {
        for (let i = 0; i < minutes; i++) await w.clock.advance(MIN)
      }
      await any($).turn.start({ text: '', turnId: 't1' })
      await agent()
      seen.answer = { deny: 'broken' }
      isSlow = true
      w.agents = []
      await pass(10)
      await held!()
      await w.clock.advance(2_000)
      isDropped = false
      await pass(20)
      expect(times(w.told, '"look"')).toBe(1)
    })
  }
}

// Н-4: `session.append` that a plugin above refuses resolves to `{ deny }`: nothing was read.
test('a note refused by `session.append` is tried again, once a minute at most', { options: { agents: 1 } }, async ($, on) => {
  const { w, seen, agent, say, measure } = await auto(any($), on, {}, ['a'])
  await agent()
  w.denied = true
  await say('drop 1')
  for (let i = 0; i < 4; i++) await measure(41 + i)
  expect(seen.notes.length).toBe(1)
  for (let i = 0; i < 10; i++) await w.clock.advance(MIN)
  expect(seen.notes.length).toBeGreaterThan(2)
  expect(seen.notes.length).toBeLessThan(12)
  w.denied = false
  const tries = seen.notes.length
  for (let i = 0; i < 10; i++) await w.clock.advance(MIN)
  expect(seen.notes.length).toBe(tries + 1)
})

test('after the last word, a word `session.append` refuses is tried again till it is read', { options: { agents: 1 } }, async ($, on) => {
  const { w, seen, say, measure, agent } = await auto(any($), on, { cal: CAL5 }, [])
  seen.answer = { deny: 'no such agent' }
  const fail = async (name: string) => {
    w.agents = ['x']
    await measure()
    await agent({ description: name })
    w.agents = []
    await measure()
    await w.clock.advance(31 * MIN)
  }
  for (let i = 1; i <= 4; i++) await fail(`task ${i}`)
  await say('auto')
  w.denied = true
  await fail('more')
  w.denied = false
  const tries = seen.notes.length
  for (let i = 0; i < 30; i++) await w.clock.advance(MIN)
  expect([w.told.length, seen.notes.length]).toEqual([4, tries + 1])
  expect(JSON.stringify(seen.notes.at(-1))).toContain('more')
})
