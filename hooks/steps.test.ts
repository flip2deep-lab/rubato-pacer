import { describe, expect, mock } from 'claude-code/testing'
import { test } from './long'

const HOUR = 3_600_000
const MIN = 60_000
const START = Date.UTC(2030, 0, 7, 9)
const M = START / MIN
const CAL = { r: 0, b0: 8, s: [0, 0, 0, 0, 0] }
const iso = (ms: number) => new Date(ms).toISOString()
const any = (x: unknown) => x as any
// So many agents that the steps stand at their lowest: 75 and 78.
const MANY = Array.from({ length: 30 }, (_, i) => `a${i}`)
const SAVE = 'start nothing new'
const STOP = 'Stop the agents'
const ON = 'limit has been reset'
const WEEK = "Save the week's work"

/** A session in one mode: what it tells the conversation and what it shows. */
async function session($: any, on: any, more: { mode?: string; drop?: boolean; agents?: string[]; kept?: Record<string, unknown>; fail?: boolean; week?: number; from?: number } = {}) {
  const clock = mock.clock(on, { now: START })
  const kept: Record<string, unknown> = { cfg: { mode: more.mode ?? 'auto' }, cal: CAL, ...more.kept }
  const held = new Map<string, any>(Object.entries(kept))
  on('store.set', { key: /./ }, async (_: any, e: any, next: any) => {
    const ran = await next(e)
    if (ran?.value?.isSet !== false && ran?.isSet !== false) held.set(e.key, JSON.parse(JSON.stringify(e.value)))
    return ran
  })
  mock.store(on, kept)
  // What goes to the session state outlives a reload of the plugin, which its variables do not.
  const marks: unknown[] = []
  on('state.set', async (_: any, e: any, next: any) => {
    if (e.key === 'steps') marks.push(e.value)
    return next(e)
  })
  const w = { agents: more.agents ?? MANY, limits: [] as unknown[], told: [] as any[], toasts: [] as string[], fail: more.fail ?? false, drop: more.drop ?? false, hang: false, refused: undefined as undefined | (() => void), tries: 0, sent: [] as string[], open: [] as ((drop?: boolean) => void)[], week: more.week ?? 30, weekReset: START + 90 * HOUR }
  on('agent.list', () => ({ value: w.agents.map(id => ({ id, status: 'running' })) }))
  on('session.usage', () => ({ value: { startedAt: START, context: {}, rateLimits: w.limits } }))
  on('session.surfaces', () => ({ value: ['desktop'] }))
  on('agent.limits', () => ({ value: { concurrent: 64, depth: 3, isBackgroundEnabled: true } }))
  on('command.register', () => ({ value: { command: 'rubaduck' } }))
  on('session.start', (_: any, e: any) => ({ cwd: e.cwd }))
  on('session.measure', (_: any, e: any) => ({ changed: e.changed }))
  on('turn.start', (_: any, e: any) => ({ turnId: e.turnId }))
  on('turn.complete', () => ({ text: '' }))
  on('ui.toast', (_: any, e: any) => { w.toasts.push(e.text); return { value: undefined } })
  on('ui.status', () => ({ value: undefined }))
  on('session.append', (_: any, e: any, next: any) => next(e))
  on('prompt.submit', (_: any, e: any) => {
    w.tries++
    w.refused?.()
    w.sent.push(e.text)
    if (w.hang) return new Promise(done => void w.open.push(drop => {
      if (drop) return done({ drop: 'a stop stands' })
      w.told.push(e); done({ text: e.text })
    }))
    if (w.fail) throw new Error('refused')
    if (w.drop) return { drop: 'a stop stands' }
    w.told.push(e)
    return { text: e.text }
  })
  const measure = async (p: number, reset = START + 3 * HOUR) => {
    w.limits = [
      { kind: 'five_hour', percentUsed: p, resetsAt: iso(reset) },
      { kind: 'seven_day', percentUsed: w.week, resetsAt: iso(w.weekReset) },
    ]
    await $.session.measure({ context: {}, rateLimits: w.limits, changed: ['rateLimits'] })
    await clock.advance(2_000)
  }
  w.limits = [{ kind: 'five_hour', percentUsed: more.from ?? 10, resetsAt: iso(START + 3 * HOUR) }]
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  await clock.advance(2_000)
  return {
    w, clock, measure,
    get: (k: string): any => held.get(k),
    busy: () => $.turn.start({ text: '', turnId: 't1' }),
    idle: () => $.turn.complete({ turnId: 't1', answer: '' }),
    said: (part: string) => w.told.filter(x => x.text.includes(part)),
    letters: () => w.told.filter(x => [SAVE, STOP, ON, WEEK].some(part => x.text.includes(part))),
    mark: () => JSON.stringify(marks.at(-1)),
  }
}

describe('the steps near the limit', () => {
  test('one letter a step into a running turn, and the mark is kept with the session state', async ($, on) => {
    const s = await session(any($), on)
    await s.busy()
    await s.measure(60)
    expect(s.letters()).toEqual([])
    await s.measure(76)
    await s.measure(77)
    expect(s.said(SAVE).length).toBe(1)
    expect(s.said(SAVE)[0].wait).toBe(false)
    // A reload of the plugin keeps the state, not the variables of the module.
    expect(s.mark()).toContain('"said":1')
    await s.measure(80)
    await s.measure(90)
    expect(s.said(STOP).length).toBe(1)
    expect(s.said(SAVE).length).toBe(1)
    // Its own turns are not spent on a running one.
    expect(s.get('turns')).toBe(undefined)
  })

  test('a jump over both steps says the stricter one, and one past 97 says nothing', async ($, on) => {
    const s = await session(any($), on)
    await s.busy()
    await s.measure(60)
    await s.measure(81)
    expect([s.said(SAVE).length, s.said(STOP).length]).toEqual([0, 1])
    await s.measure(98)
    expect(s.letters().length).toBe(1)
  })

  test('from 80 to 98 in one look: no letter', async ($, on) => {
    const s = await session(any($), on, { agents: [] })
    await s.busy()
    await s.measure(60)
    s.w.agents = MANY
    await s.measure(98)
    await s.measure(99)
    expect(s.letters()).toEqual([])
  })

  for (const mode of ['manual', 'log']) {
    test(`${mode}: no letter`, async ($, on) => {
      const s = await session(any($), on, { mode, week: 96 })
      await s.busy()
      await s.measure(76)
      await s.measure(80)
      expect(s.letters()).toEqual([])
    })
  }

  // В-1 of the review of 18f0b11.
  test('no answer for an hour: each letter is sent once, and a late answer marks it', async ($, on) => {
    const s = await session(any($), on)
    const sent = (part: string) => s.w.sent.filter(x => x.includes(part)).length
    const pass = async (p: number) => {
      for (let i = 0; i < 30; i++) {
        await s.measure(p)
        await s.clock.advance(MIN)
      }
    }
    await s.busy()
    await s.measure(60)
    s.w.hang = true
    await pass(76)
    await pass(80)
    expect([sent(SAVE), sent(STOP)]).toEqual([1, 1])
    s.w.hang = false
    for (const answer of s.w.open) answer()
    await pass(80)
    expect([s.w.sent.length, s.letters().length]).toEqual([2, 2])
    expect(s.mark()).toContain('"said":2')
  })

  test('a letter refused late is sent again', async ($, on) => {
    const s = await session(any($), on)
    await s.busy()
    await s.measure(60)
    s.w.hang = true
    await s.measure(76)
    for (let i = 0; i < 10; i++) await s.clock.advance(MIN)
    s.w.hang = false
    s.w.open[0]!(true)
    await s.clock.advance(2 * MIN)
    await s.measure(77)
    expect([s.w.sent.length, s.said(SAVE).length]).toEqual([2, 1])
  })

  test('a session with no agents of its own writes nothing', async ($, on) => {
    const s = await session(any($), on, { agents: [], kept: { 's:other': { t: M, m: 1, n: 30 } } })
    await s.busy()
    await s.measure(80)
    expect(s.letters()).toEqual([])
  })

  test('a silent conversation with agents at work gets a turn of its own, counted', async ($, on) => {
    const s = await session(any($), on, { kept: { turns: { r: M + 180, n: 2 } } })
    await s.measure(76)
    expect(s.said(SAVE).length).toBe(1)
    expect(s.get('turns')).toEqual({ r: M + 180, n: 3 })
    await s.clock.advance(5 * MIN)
    expect(s.get('win').did[2]).toBe(1)
  })

  test('the letter to stop takes none of the three turns and needs none free', async ($, on) => {
    const s = await session(any($), on, { kept: { turns: { r: M + 180, n: 3 } } })
    await s.measure(79)
    await s.clock.advance(10 * MIN)
    await s.measure(80)
    expect([s.said(SAVE).length, s.said(STOP).length]).toEqual([0, 1])
    await s.clock.advance(5 * MIN)
    expect([s.get('turns').n, s.get('win').did[2]]).toEqual([3, 0])
  })

  test('a refused letter leaves the look going', async ($, on) => {
    const s = await session(any($), on, { fail: true })
    await s.busy()
    await s.measure(76)
    await s.measure(77)
    expect(s.get('win').p).toBe(77)
  })

  test('a refused letter whose turn cannot be given back leaves nothing unhandled', async ($, on) => {
    let down = false
    on('store.get', { key: 'turns' }, (_: any, e: any, next: any) => {
      if (down) return { deny: 'down' }
      return next(e)
    })
    const s = await session(any($), on, { drop: true })
    s.w.refused = () => (down = true)
    await s.measure(76)
    expect(s.w.tries).toBeGreaterThan(0)
  })

  test('after the reset, five silent minutes bring one letter to go on', async ($, on) => {
    const s = await session(any($), on)
    await s.busy()
    await s.measure(76)
    s.w.agents = []
    await s.clock.advance(3 * HOUR - 2 * MIN)
    await s.measure(78)
    await s.clock.advance(4 * MIN)
    // Still at work: no letter.
    expect(s.said(ON)).toEqual([])
    await s.idle()
    await s.clock.advance(3 * MIN)
    expect(s.said(ON)).toEqual([])
    await s.clock.advance(HOUR)
    expect(s.said(ON).length).toBe(1)
  })

  test('at the full limit Claude Code goes on by itself: no letter of ours', async ($, on) => {
    const s = await session(any($), on)
    await s.busy()
    await s.measure(76)
    await s.measure(100)
    await s.idle()
    s.w.agents = []
    await s.clock.advance(5 * HOUR)
    expect(s.said(ON)).toEqual([])
  })
})

describe('the week', () => {
  // Fifteen hours of work a day, six points a window: the pace of a calendar day is 0.75 a hour.
  const day = (d: number) => [0, 300, 600].map(x => [M - d * 1440 - x, 50, 40, 6, 2, 0, 5, 5, 1, 1, 0, 92, 0, 0, 0, 0, 0, 0, 0, 300, 2, 0])
  const hist = { rows: [...day(2), ...day(1), ...day(0)].sort((a, b) => a[0]! - b[0]!), weeks: [], resets: [] }

  test('an end before the reset is one toast a window, with "about"', async ($, on) => {
    const s = await session(any($), on, { mode: 'manual', kept: { hist }, week: 60 })
    s.w.weekReset = START + 100 * HOUR
    await s.busy()
    await s.measure(20)
    await s.measure(25)
    expect(s.w.toasts.filter(x => x.includes('about')).length).toBe(1)
    expect(s.letters()).toEqual([])
  })

  test('near the stop: one request to save for the week; at the stop the date is named', async ($, on) => {
    const s = await session(any($), on, { week: 95 })
    await s.busy()
    await s.measure(20)
    await s.measure(21)
    expect(s.said(WEEK).length).toBe(1)
    await s.measure(22, START + 9 * HOUR)
    expect(s.said(WEEK).length).toBe(1)
    s.w.week = 98
    await s.measure(23, START + 9 * HOUR)
    await s.measure(24, START + 9 * HOUR)
    expect(s.said(WEEK).length).toBe(1)
    expect(s.w.toasts.filter(x => x.includes('no new agents until')).length).toBe(1)
  })
})

describe('a letter is told only once it is taken', () => {
  for (const how of ['fail', 'drop'] as const) {
    test(`${how} into a running turn: no mark, again a minute later, then once`, async ($, on) => {
      const s = await session(any($), on)
      await s.busy()
      await s.measure(60)
      s.w[how] = true
      await s.measure(76)
      expect([s.w.tries, s.said(SAVE).length]).toEqual([1, 0])
      expect(s.mark() ?? '').not.toContain('"said":1')
      // Not oftener than once a minute.
      await s.measure(77)
      expect(s.w.tries).toBe(1)
      await s.clock.advance(MIN)
      await s.measure(77)
      expect(s.w.tries).toBe(2)
      s.w[how] = false
      await s.clock.advance(MIN)
      await s.measure(77)
      await s.clock.advance(MIN)
      await s.measure(77)
      expect([s.w.tries, s.said(SAVE).length]).toEqual([3, 1])
      expect(s.mark()).toContain('"said":1')
    })
  }

  test('a turn of its own that is refused spends none of the three', async ($, on) => {
    const s = await session(any($), on, { kept: { turns: { r: M + 180, n: 2 } } })
    s.w.fail = true
    await s.measure(76)
    expect([s.w.tries, s.get('turns').n, s.get('win').did[2]]).toEqual([1, 2, 0])
    await s.clock.advance(MIN)
    await s.measure(76)
    expect([s.w.tries, s.get('turns').n]).toEqual([2, 2])
    s.w.fail = false
    await s.clock.advance(MIN)
    await s.measure(76)
    await s.clock.advance(5 * MIN)
    expect([s.said(SAVE).length, s.get('turns').n, s.get('win').did[2]]).toEqual([1, 3, 1])
  })

  test('a letter on its way is not sent beside itself, and holds its turn', async ($, on) => {
    const s = await session(any($), on)
    s.w.hang = true
    await s.measure(76)
    await s.clock.advance(2 * MIN)
    await s.measure(77)
    await s.clock.advance(10 * MIN)
    expect([s.w.tries, s.get('turns').n]).toEqual([1, 1])
  })

  test('a refused word to go on comes again', async ($, on) => {
    const s = await session(any($), on)
    await s.busy()
    await s.measure(76)
    s.w.agents = []
    await s.idle()
    s.w.fail = true
    await s.clock.advance(3 * HOUR + 10 * MIN)
    expect(s.w.tries).toBeGreaterThan(1)
    s.w.fail = false
    await s.clock.advance(HOUR)
    expect(s.said(ON).length).toBe(1)
  })

  test('a refused request for the week comes again', async ($, on) => {
    const s = await session(any($), on, { week: 95 })
    await s.busy()
    s.w.fail = true
    await s.measure(20)
    expect(s.w.tries).toBe(1)
    s.w.fail = false
    await s.clock.advance(MIN)
    await s.measure(21)
    await s.clock.advance(MIN)
    await s.measure(22)
    expect(s.said(WEEK).length).toBe(1)
  })

  test("a weekly reset that wanders by a minute is the same week: one request, one toast", async ($, on) => {
    const s = await session(any($), on, { week: 95 })
    await s.busy()
    await s.measure(20)
    s.w.weekReset += MIN
    await s.measure(21)
    s.w.weekReset -= MIN
    await s.measure(22)
    expect(s.said(WEEK).length).toBe(1)
    s.w.week = 99
    await s.measure(23)
    s.w.weekReset += MIN
    await s.measure(24)
    expect(s.w.toasts.filter(x => x.includes('no new agents until')).length).toBe(1)
  })

  test('past the last step nothing was asked to be saved, so nothing is asked to go on', async ($, on) => {
    const s = await session(any($), on, { agents: [] })
    await s.busy()
    await s.measure(60)
    s.w.agents = MANY
    await s.measure(98)
    await s.idle()
    s.w.agents = []
    await s.clock.advance(5 * HOUR)
    expect(s.letters()).toEqual([])
  })

  test('a percent that fell inside its window starts the steps anew', async ($, on) => {
    const s = await session(any($), on)
    await s.busy()
    await s.measure(76)
    expect(s.said(SAVE).length).toBe(1)
    await s.clock.advance(2 * MIN)
    await s.measure(5)
    await s.clock.advance(2 * MIN)
    await s.measure(77)
    expect(s.said(SAVE).length).toBe(2)
  })

  // 3-Н-2: the word to go on is for the hour after the reset, and a way out of `auto` takes it back.
  test('no word to go on an hour and more after the reset', async ($, on) => {
    const s = await session(any($), on)
    await s.busy()
    await s.measure(76)
    s.w.agents = []
    await s.clock.advance(4 * HOUR + 5 * MIN)
    await s.idle()
    await s.clock.advance(15 * MIN)
    expect(s.said(ON)).toEqual([])
  })

  test('a way out of auto takes the word to go on back', async ($, on) => {
    const s = await session(any($), on)
    await s.busy()
    await s.measure(76)
    s.w.agents = []
    await s.idle()
    await any($).command.run({ command: 'rubaduck', args: 'log' })
    await s.clock.advance(MIN)
    await any($).command.run({ command: 'rubaduck', args: 'auto' })
    await s.clock.advance(MIN)
    await s.clock.advance(3 * HOUR + 20 * MIN)
    expect(s.said(ON)).toEqual([])
  })

  test('no prices yet: a forecast by a made up one sends no letter', async ($, on) => {
    // Less than 10 points seen: the window tells no price of its own either.
    const s = await session(any($), on, { kept: { cal: null }, week: 98, from: 91 })
    await s.busy()
    await s.measure(91)
    await s.measure(93)
    expect([s.said(SAVE).length, s.said(STOP).length]).toEqual([0, 0])
  })
})
