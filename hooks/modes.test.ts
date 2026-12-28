// 4-С-1: the queue, the mode it stands in, a word of the person and the five-hour limit, row by row.
import { expect, mock } from 'claude-code/testing'
import { test } from './long'

const START = Date.UTC(2030, 0, 7, 9)
const iso = (ms: number) => new Date(ms).toISOString()
const MIN = 60_000
const HOUR = 60 * MIN
const RESET = START + 3 * HOUR
const limits = (five: number, reset: number) => [
  { kind: 'five_hour', percentUsed: five, resetsAt: iso(reset) },
  { kind: 'seven_day', percentUsed: 30, resetsAt: iso(START + 90 * HOUR) },
]
const any = (x: unknown) => x as any

function world(on: any) {
  const clock = mock.clock(on, { now: START })
  const w = { cfg: undefined as any, clock, agents: ['a'], limits: limits(40, RESET), at: START, started: [] as string[] }
  on('store.set', { key: 'cfg' }, (_: any, e: any, next: any) => {
    w.cfg = e.value
    return next(e)
  })
  mock.store(on, { cfg: { mode: 'auto' }, cal: { r: 0, b0: 8, s: [0, 0, 0, 0, 0] } })
  const pass = async (ms: number) => {
    w.at += ms
    await clock.advance(ms)
  }
  on('agent.list', () => ({ value: w.agents.map(id => ({ id, status: 'running' })) }))
  on('session.usage', () => ({ value: { startedAt: START, context: {}, rateLimits: w.limits } }))
  on('command.register', () => ({ value: { command: 'rubaduck' } }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('session.measure', (_: any, e: any) => ({ changed: e.changed }))
  on('prompt.submit', (_: any, e: any) => ({ text: e.text }))
  on('tool.call', () => ({ result: {} }))
  on('session.surfaces', () => ({ value: ['desktop'] }))
  on('agent.limits', () => ({ value: { concurrent: 64, depth: 3, isBackgroundEnabled: true } }))
  on('agent.call', (_: any, e: any) => {
    w.started.push(e.input.description)
    w.agents.push(e.input.description)
    return { value: { result: { status: 'async_launched', agentId: 'q' } } }
  })
  on('ui.toast', () => ({ value: undefined }))
  on('ui.status', () => ({ value: undefined }))
  on('session.append', (_: any, e: any, next: any) => next(e))
  return { w, pass }
}

const TASKS = ['one', 'two', 'three', 'four']
const STATES = ['auto', 'log after its own return', 'manual', 'paused'] as const
const COMMANDS = ['pause', 'run', 'log', 'manual', 'auto', 'drop 1', 'forget'] as const

for (const load of [100, 40]) {
  for (const state of STATES) {
    for (const command of COMMANDS) {
      // Under 100 %: the states that a spent limit leads to, once it has been reset.
      const after = load < 100 && state !== 'auto'
      test(`queue: ${state}, ${after ? 'after a spent limit' : `at ${load} %`}, /rubaduck ${command}`, { options: { agents: 1 }, timeoutMs: 30_000 }, async ($, on) => {
        const { w, pass } = world(on)
        const say = async (args: string) => (await any($).command.run({ command: 'rubaduck', args })).text as string
        const measure = async (p: number, reset = RESET) => {
          w.limits = limits(p, reset)
          await any($).session.measure({ context: {}, rateLimits: w.limits, changed: ['rateLimits'] })
          await pass(2_000)
        }
        await any($).session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
        await pass(2_000)
        for (const x of TASKS) await any($).tool.call({ tool: 'Agent', description: x, prompt: x, subagent_type: 'scout' })
        // The return comes of a limit spent in a window where an agent of the queue was started.
        if (state === 'log after its own return') {
          await say('run')
          await pass(2_000)
        }
        if (state !== 'auto' || load === 100) await measure(load === 100 || after ? 100 : load)
        if (state === 'manual') await say('manual')
        if (state === 'paused') await say('pause 600')
        await pass(2_000)
        if (after) {
          w.agents = ['a']
          await pass(RESET + 30_000 - w.at)
          await measure(10, RESET + 5 * HOUR)
        }
        const before = w.started.length
        const back = w.cfg?.back
        if (state === 'log after its own return') expect(back).toBeDefined()
        const waiting = TASKS.length - before
        const told = await say(command)
        // A pause keeps the return and its minute.
        if (command === 'pause') expect(w.cfg.back).toBe(back)
        const dropped = command === 'drop 1' && waiting > 0 ? 1 : 0
        const run = command === 'run' && waiting > 0 ? 1 : 0
        w.agents = []
        await pass(2_000)
        if (load === 100) {
          expect(waiting).toBeGreaterThan(1)
          for (let i = 0; i < 5; i++) await pass(MIN)
          expect(w.started.length - before).toBe(run)
          if (run) expect(told).toContain('used up')
          else if (!dropped) expect(told).toContain('wait for the reset')
          await pass(RESET - MIN - w.at)
          expect(w.started.length - before).toBe(run)
          w.limits = limits(10, RESET + 5 * HOUR)
        } else {
          expect(told).not.toContain('used up')
          expect(told).not.toContain('wait for the reset')
          // What the command says is so at once: nobody is held.
          if (['pause', 'log', 'manual', 'forget'].includes(command)) expect(w.started.length).toBe(TASKS.length)
        }
        // One a minute at most, and every task in the end.
        for (let i = 0; i < 14; i++) {
          const had = w.started.length
          w.agents = []
          await pass(MIN)
          expect(w.started.length - had).toBeLessThanOrEqual(1)
        }
        expect(new Set(w.started).size).toBe(w.started.length)
        expect(w.started.length).toBe(TASKS.length - dropped)
      })
    }
  }
}
