// The world the stress tests run the plugin in (R30-15): a clock, one store, sessions, agents that spend the limit.
// The plugin does not load this file. Everything in it is made up; no number here is anybody's.
//
// A session is the plugin's own `register` with an engine of ours beneath it: every hook and every call of the plugin
// is the real one. Nothing waits for real time, so a window of five hours takes a fraction of a second.

export const MIN = 60_000
export const HOUR = 60 * MIN
const START = Date.UTC(2030, 0, 7, 9)

/** One stream of chance: the same seed gives the same run. */
export class Dice {
  private x: number
  constructor(seed: number) {
    this.x = seed >>> 0
  }
  /** mulberry32, by Tommy Ettinger, public domain. */
  next(): number {
    this.x = (this.x + 0x6d2b79f5) >>> 0
    let t = this.x
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
  between(low: number, high: number): number {
    return low + (high - low) * this.next()
  }
  normal(): number {
    return Math.sqrt(-2 * Math.log(this.next() + 1e-12)) * Math.cos(2 * Math.PI * this.next())
  }
  /** Most often near `middle`; `spread` 0.4 is about plus or minus 40 %. */
  about(middle: number, spread: number): number {
    return middle * Math.exp(spread * this.normal())
  }
}

type Hook = (engine: any, e: any, next: any) => unknown
type Listener = { matcher: Record<string, unknown> | undefined; hook: Hook; rescue: Hook | undefined }
/** One loaded copy of the plugin: `register` and the settings object of state.ts, put back to its first state. */
export type Plugin = { register: (on: any, options: any) => unknown; S: Record<string, any>; first?: Record<string, any> }

/** How an agent came: past the plugin's question, from its queue, woken by a letter, or as an agent's own. */
export type Way = 'direct' | 'queue' | 'letter' | 'child'
export type Agent = { id: string; task: string; way: Way; start: number; end: number; cost: number; status: 'running' | 'waiting'; s: Session }
/** What became of one task Claude handed out. */
export type Task = { id: string; asked: number; starts: number; started: number; queued: boolean; named: boolean; refused: boolean }
export type Peers = 'right' | 'silent' | 'late' | 'foreign'
/** `hang`: the call is never answered; `late`: answered, and done, at `World.lateTill`. */
export type Fault = 'throw' | 'hang' | 'late' | undefined

export type Rules = {
  seed: number
  /** The clock's first moment, for worlds that follow each other in one copy of the plugin. */
  start?: number
  /** Milliseconds an answer of the engine takes at most; 0: at once. */
  slow?: number
  /** Minutes the percent told lags behind the percent spent. */
  lag?: number
  target?: number
  top?: number
  week?: number
  /** Points an hour: a conversation, an agent, and by how much agents and windows differ. */
  talk?: number
  each?: number
  spread?: number
  windows?: number
  /** Minutes an agent runs. */
  long?: (dice: Dice) => number
  /** Milliseconds from the call to the agent's first breath. */
  launch?: (dice: Dice, way: Way) => number
  /** Share of the ends of agents nobody tells of. */
  deaf?: number
  peers?: Peers | (() => Peers)
  /** Weekly points a five-hour point costs. */
  weekly?: number
  weekFrom?: number
  /** Hours to the weekly reset. */
  weekLeft?: number
}

type Job = { t: number; k: number; f: () => void; s: Session | null; owed: boolean }
/** A window that ended: percent spent; the minute it was full, and those of the first letters to save and to stop. */
export type Window = { used: number; full: number | null; save: number | null; stop: number | null }

const matches = (matcher: Record<string, unknown> | undefined, e: Record<string, unknown>): boolean =>
  matcher === undefined ||
  Object.entries(matcher).every(([k, want]) => {
    const is = e[k]
    if (Array.isArray(want)) return want.includes(is)
    if (typeof want === 'object' && want !== null) return typeof is === 'object' && is !== null && matches(want as Record<string, unknown>, is as Record<string, unknown>)
    return want === is
  })

/** Written down as JSON and read again, as the engine keeps things. */
const pack = (x: unknown): string => JSON.stringify(x) ?? 'null'
const unpack = (x: string): any => JSON.parse(x)
const before = (a: Job, b: Job) => a.t < b.t || (a.t === b.t && a.k < b.k)

export class World {
  now: number
  readonly dice: Dice
  readonly sessions: Session[] = []
  readonly tasks = new Map<string, Task>()
  readonly windows: Window[] = []
  readonly errors: string[] = []
  /** Agents the queue's rules let in beyond the ceiling: the minute, how many there were, how it came, whose. */
  readonly over: { t: number; n: number; way: Way; s: number }[] = []
  /** Minutes with more agents at work than the ceiling, and the most there were. */
  above = 0
  most = 0
  /** Started by a session that had been told the week stood at its stop. */
  spentStarts = 0
  /** The longest a session awake kept a task waiting though there was a place by the true count, in minutes. */
  stood = 0
  /** What the plugin asked of the engine: how often. */
  readonly calls = new Map<string, number>()
  fault: (name: string, s: Session) => Fault = () => undefined
  lateTill = 0
  used = 0
  weekUsed: number
  reset: number
  weekReset: number
  readonly store = new Map<string, { text: string; version: number }>()
  readonly begun: number
  /** Agents called and not breathing yet. */
  flights = 0
  readonly rules: Required<Omit<Rules, 'start'>>
  private version = 1
  private jobs: Job[] = []
  private count = 0
  private acts = 0
  private dear: number
  private spent: [number, number][] = []
  private full: number | null = null

  constructor(rules: Rules) {
    this.rules = {
      slow: 0, lag: 5, target: 92, top: 5, week: 98, talk: 5.23, each: 2.31, spread: 0.4, windows: 0.15,
      long: d => Math.min(180, Math.max(4, d.about(22, 0.7))), launch: d => d.between(300, 3_000),
      deaf: 0, peers: 'right', weekly: 0, weekFrom: 10, weekLeft: 168, ...rules,
    }
    this.dice = new Dice(rules.seed)
    this.begun = this.now = rules.start ?? START
    this.reset = this.now + 5 * HOUR
    this.weekReset = this.now + this.rules.weekLeft * HOUR
    this.weekUsed = this.rules.weekFrom
    this.dear = Math.exp(this.rules.windows * this.dice.normal())
    this.every(MIN / 2, () => this.spend(0.5))
  }

  // The clock.

  at(t: number, f: () => void, s: Session | null = null, owed = false): void {
    const jobs = this.jobs
    const job = { t: Math.max(t, this.now), k: this.count++, f, s, owed }
    let i = jobs.push(job) - 1
    while (i > 0) {
      const up = (i - 1) >> 1
      if (before(jobs[up]!, job)) break
      jobs[i] = jobs[up]!
      i = up
    }
    jobs[i] = job
  }
  private take(): Job {
    const jobs = this.jobs
    const first = jobs[0]!
    const last = jobs.pop()!
    if (jobs.length > 0) {
      let i = 0
      for (;;) {
        let down = 2 * i + 1
        if (down >= jobs.length) break
        if (down + 1 < jobs.length && before(jobs[down + 1]!, jobs[down]!)) down++
        if (before(last, jobs[down]!)) break
        jobs[i] = jobs[down]!
        i = down
      }
      jobs[i] = last
    }
    return first
  }
  after(ms: number, f: () => void, s: Session | null = null): void {
    this.at(this.now + ms, f, s)
  }
  every(ms: number, f: () => void, s: Session | null = null): void {
    this.after(ms, () => {
      this.every(ms, f, s)
      f()
    }, s)
  }
  sleep(ms: number, s: Session | null = null): Promise<void> {
    return new Promise(done => this.at(this.now + ms, done, s, true))
  }
  /** Moves the clock on; between two of its marks everything that can run runs. */
  async run(ms: number): Promise<void> {
    const end = this.now + ms
    await this.settle()
    while (this.jobs.length > 0 && this.jobs[0]!.t <= end) {
      const job = this.take()
      this.now = Math.max(this.now, job.t)
      if (job.s !== null) {
        if (job.s.closed) continue
        // A session asleep does nothing: its minutes come when it wakes, in their order.
        if (job.s.wakes > this.now) {
          this.at(job.s.wakes, job.f, job.s, job.owed)
          continue
        }
      }
      job.f()
      await this.settle()
    }
    this.now = end
  }
  /** Moves the clock till `one` is done: in a slow world its answers come with the clock. */
  async until<T>(one: Promise<T>): Promise<T> {
    let isDone = false
    const mark = () => void (isDone = true)
    one.then(mark, mark)
    await this.settle()
    for (let i = 0; !isDone && i < 600; i++) await this.run(1_000)
    if (!isDone) throw new Error('no answer in ten minutes')
    return one
  }
  /** The end of this world: the answers it owes and the plugin's own timers come, and nothing else happens. The plugin
   * keeps in memory that it waits for them, and the next world in the same copy would find its queue standing. */
  async finish(): Promise<void> {
    await this.settle()
    while (this.jobs.length > 0) {
      const job = this.take()
      if (!job.owed) continue
      // A queue sets its timer again and again.
      for (const { plugin } of this.sessions) if (plugin !== null) plugin.S.held = []
      this.now = Math.max(this.now, job.t)
      job.f()
      await this.settle()
    }
  }
  /** Until nobody has asked the engine anything for many turns of the promises. */
  private async settle(): Promise<void> {
    for (let quiet = 0, seen = this.acts; quiet < 40; quiet++) {
      await null
      if (this.acts !== seen) {
        seen = this.acts
        quiet = 0
      }
    }
  }
  /** One call of the engine by a session: counted, late as the world is slow, or failing on purpose. */
  answer<T>(name: string, s: Session, f: () => T | Promise<T>): Promise<T> {
    this.acts++
    this.calls.set(name, (this.calls.get(name) ?? 0) + 1)
    const fault = this.fault(name, s)
    if (fault === 'hang') return new Promise(() => {})
    const run = async () => {
      if (fault === 'late') await this.sleep(Math.max(0, this.lateTill - this.now), s)
      if (this.rules.slow > 0) {
        // One session's answers come in the order it asked: two writes of one mark never change places.
        s.due = Math.max(s.due + 0.001, this.now + 1 + this.dice.next() * this.rules.slow)
        await this.sleep(s.due - this.now, s)
      }
      if (fault === 'throw') throw new Error(`${name} is down`)
      const x = await f()
      this.acts++
      return x
    }
    const ran = run()
    // Most calls of the plugin are not waited for; a failure there is nobody's.
    ran.catch(() => undefined)
    return ran
  }

  // The store.

  read(key: string): { value: any; version: number } {
    const x = this.store.get(key)
    return x === undefined ? { value: undefined, version: 0 } : { value: unpack(x.text), version: x.version }
  }
  write(key: string, value: unknown, only?: number): boolean {
    if (only !== undefined && only !== (this.store.get(key)?.version ?? 0)) return false
    this.store.set(key, { text: pack(value), version: this.version++ })
    return true
  }
  remove(key: string, only?: number): boolean {
    if (only !== undefined && only !== (this.store.get(key)?.version ?? 0)) return false
    this.store.delete(key)
    return true
  }
  /** Bytes the store holds. */
  size(): number {
    let n = 0
    for (const [k, x] of this.store) n += new TextEncoder().encode(k + x.text).length
    return n
  }

  // The limit.

  live(): Agent[] {
    return this.sessions.flatMap(s => (s.closed ? [] : s.agents))
  }
  private spend(minutes: number): void {
    const { talk, each } = this.rules
    if (this.now >= this.weekReset) {
      this.weekReset += 7 * 24 * HOUR
      this.weekUsed = 0
    }
    if (this.now >= this.reset) this.turn()
    let points = 0
    for (const s of this.sessions) if (!s.closed && s.talking) points += talk * Math.exp(0.35 * this.dice.normal())
    const live = this.live()
    for (const a of live) if (a.status === 'running') points += a.cost * each * (this.now - a.start < 5 * MIN ? 2 : 1)
    points = Math.min((points * this.dear * minutes) / 60, 100 - this.used)
    this.used += points
    this.weekUsed = Math.min(100, this.weekUsed + points * this.rules.weekly)
    if (this.used >= 100 - 1e-9 && this.full === null) this.full = this.now
    this.spent.push([this.now, this.used])
    if (live.length > this.rules.top) this.above += minutes
    this.most = Math.max(this.most, live.length)
  }
  /** The window ends. */
  private turn(): void {
    const from = this.reset - 5 * HOUR
    const first = (kind: string) => {
      const all = this.sessions.flatMap(s => s.letters.filter(x => x.kind === kind && x.t >= from && x.t < this.reset).map(x => x.t))
      return all.length === 0 ? null : (Math.min(...all) - from) / MIN
    }
    this.windows.push({ used: this.used, full: this.full === null ? null : (this.full - from) / MIN, save: first('save'), stop: first('stop') })
    this.used = 0
    this.full = null
    this.spent = []
    this.reset += 5 * HOUR
    this.dear = Math.exp(this.rules.windows * this.dice.normal())
  }
  /** What the engine says of the limits now: whole points, some minutes old. */
  limits(): object[] {
    let five = 0
    const then = this.now - this.rules.lag * MIN
    for (let i = this.spent.length - 1; i >= 0; i--) {
      if (this.spent[i]![0] <= then) {
        five = this.spent[i]![1]
        break
      }
    }
    return [
      { kind: 'five_hour', percentUsed: Math.floor(five), resetsAt: new Date(this.reset).toISOString() },
      { kind: 'seven_day', percentUsed: Math.floor(this.weekUsed), resetsAt: new Date(this.weekReset).toISOString() },
    ]
  }

  // What became of the tasks.

  task(id: string): Task {
    let x = this.tasks.get(id)
    if (x === undefined) this.tasks.set(id, (x = { id, asked: this.now, starts: 0, started: 0, queued: false, named: false, refused: false }))
    return x
  }
  /** Claude has read this text. */
  told(text: string): void {
    for (const [, id] of text.matchAll(/"(t\d+)"/g)) {
      const x = this.tasks.get(id!)
      if (x !== undefined) x.named = true
    }
  }
  /** `twice` ran more than once; `lost` neither ran, nor waits, nor was named to Claude. */
  // The queue kept is written a little after the start, by a slow engine later still.
  fates(): { asked: number; ran: number; waits: number; named: number; twice: string[]; lost: string[] } {
    const waits = new Set(this.sessions.flatMap(s => (s.closed ? [] : s.held())))
    const all = [...this.tasks.values()]
    return {
      asked: all.length, ran: all.filter(x => x.starts > 0).length, waits: waits.size, named: all.filter(x => x.named).length,
      twice: all.filter(x => x.starts > 1 || (x.starts > 0 && waits.has(x.id) && this.now - x.started > MIN)).map(x => x.id),
      lost: all.filter(x => x.starts === 0 && !waits.has(x.id) && !x.named).map(x => x.id),
    }
  }
  /** Minutes the tasks waited that ran, and those that still wait. */
  waits(): number[] {
    const held = new Set(this.sessions.flatMap(s => s.held()))
    return [...this.tasks.values()].flatMap(x => (x.starts > 0 ? [(x.started - x.asked) / MIN] : held.has(x.id) ? [(this.now - x.asked) / MIN] : []))
  }

  open(plugin: Plugin | null): Session {
    const s = new Session(this, this.sessions.length, plugin)
    this.sessions.push(s)
    return s
  }
}

let ids = 0

/** A session with the plugin in it; with none, a neighbour a test plays itself. */
export class Session {
  closed = false
  /** Asleep till then: none of its hooks, timers or answers run. Its agents work on. */
  wakes = 0
  talking = false
  /** When the last answer it waits for comes. */
  due = 0
  agents: Agent[] = []
  toasts: string[] = []
  letters: { t: number; kind: 'save' | 'stop' | 'on' | 'week' | 'other'; text: string }[] = []
  line = ''
  /** What becomes of a word of the plugin to the conversation. */
  taken: 'yes' | 'drop' | 'throw' = 'yes'
  /** Whether the person says no to this task's agent. */
  refuse: ((task: string) => boolean) | undefined
  /** A neighbour marks itself a second after an agent of its own has come or gone, as the plugin does. */
  changed: (() => void) | undefined
  readonly world: World
  readonly index: number
  readonly plugin: Plugin | null
  readonly engine: any
  private readonly state = new Map<string, { text: string; version: number }>()
  private readonly hooks = new Map<string, Listener[]>()
  private usage = '[]'
  private turns = 0
  private loads = 0

  constructor(world: World, index: number, plugin: Plugin | null) {
    this.world = world
    this.index = index
    this.plugin = plugin
    this.engine = this.beneath()
    if (plugin !== null) this.load(plugin)
  }
  /** The plugin's module comes in: at the start, or again after a reload, when the session's own state is still there
   * and the timers of the one before are not. */
  load(plugin: Plugin): void {
    this.loads++
    this.hooks.clear()
    renew(plugin)
    const { world } = this
    plugin.register(
      (name: string, a: unknown, b?: unknown) => {
        const listener: Listener = { matcher: b === undefined ? undefined : (a as Record<string, unknown>), hook: (b ?? a) as Hook, rescue: undefined }
        this.hooks.set(name, [...(this.hooks.get(name) ?? []), listener])
        return { catch: (f: Hook) => void (listener.rescue = f) }
      },
      { target: world.rules.target, agents: world.rules.top, week: world.rules.week, language: 'en' },
    )
  }

  /** Raises an event through the plugin's hooks, as the engine does: what lies beneath runs once, whatever fails. */
  async raise(name: string, e: any, bottom: (e: any) => unknown = () => ({}), by = 'engine'): Promise<any> {
    const list = (this.hooks.get(name) ?? []).filter(x => matches(x.matcher, e))
    const at = (i: number) => {
      let ran: Promise<unknown> | undefined
      const next: any = (x: any) => {
        next.called = true
        return (ran ??= (async () => (i >= list.length ? bottom(x) : one(i, x)))())
      }
      next.called = false
      next.origin = { plugin: by }
      return next
    }
    const one = async (i: number, x: any): Promise<unknown> => {
      const next = at(i + 1)
      const { hook, rescue } = list[i]!
      try {
        return await hook(this.engine, x, next)
      } catch (error) {
        if (rescue === undefined) throw error
        return rescue(this.engine, x, next)
      }
    }
    try {
      return await at(0)(e)
    } catch (error) {
      this.world.errors.push(`${name}: ${String(error)}`)
      throw error
    }
  }

  start(): Promise<unknown> {
    return this.raise('session.start', { cwd: '/', surface: 'desktop', isInteractive: true }, e => ({ cwd: e.cwd })).catch(() => undefined)
  }
  async end(reason = 'exit'): Promise<void> {
    await this.raise('session.end', { reason }).catch(() => undefined)
    this.closed = reason !== 'clear'
  }
  /** A turn of the conversation begins, or ends. */
  async talk(on: boolean, text = ''): Promise<void> {
    if (on === this.talking) return
    this.talking = on
    if (on) await this.raise('turn.start', { text, turnId: `u${++this.turns}` }, e => ({ turnId: e.turnId })).catch(() => undefined)
    else await this.raise('turn.complete', { turnId: `u${this.turns}`, reason: 'answer', answer: '' }).catch(() => undefined)
  }
  /** A request has come back with the limits in its answer. */
  async measure(): Promise<void> {
    const limits = this.world.limits()
    const text = pack(limits)
    const changed = text === this.usage ? [] : ['rateLimits']
    this.usage = text
    await this.raise('session.measure', { context: {}, rateLimits: limits, changed }, e => ({ changed: e.changed })).catch(() => undefined)
  }

  /** Claude hands a task to a new background agent. True: it runs; false: it was told to wait. */
  async call(id: string, more: Record<string, unknown> = {}): Promise<boolean> {
    const task = this.world.task(id)
    const input = { description: id, prompt: `do ${id}`, subagent_type: 'worker', ...more }
    const ran = await this.raise('tool.call', { tool: 'Agent', tool_use_id: `u-${id}`, ...input }, () => this.launch(input, 'direct'))
      .catch(error => ({ isError: true, text: String(error) }))
    // What the person said no to at once Claude hears as the answer.
    if (task.refused) task.named = true
    else if (ran?.deny !== undefined) task.queued = true
    return ran?.deny === undefined
  }
  /** The engine starts an agent; one by the rules of the queue is held against the ceiling at that moment. */
  async launch(input: any, way: Way): Promise<object> {
    const { world } = this
    const { dice, rules } = world
    const task = String(input.description)
    const ruled = (x: Way) => x === 'direct' || x === 'queue'
    if (ruled(way)) {
      // One past the queue in another session is known here once that session has looked and marked it.
      const n = world.flights + world.live().filter(a => ruled(a.way) || a.s === this || world.now - a.start > KNOWN).length
      if (n + 1 > rules.top) world.over.push({ t: (world.now - world.begun) / MIN, n: n + 1, way, s: this.index })
      if (this.plugin !== null && this.week() >= rules.week) world.spentStarts++
      const x = world.task(task)
      const no = this.refuse?.(task) === true
      world.flights++
      if (!no) {
        x.starts++
        x.started = world.now
      }
      await world.sleep(rules.launch(dice, way))
      world.flights--
      if (no) {
        x.refused = true
        return { deny: 'not allowed' }
      }
    }
    const id = `a${++ids}`
    await this.raise('agent.spawn', {
      prompt: input.prompt, description: task, subagentType: input.subagent_type, background: true,
      ...(way === 'letter' && { resume: id }), ...(way === 'child' && { parentAgentId: this.agents[0]?.id ?? 'a0' }),
    }, () => {
      const end = world.now + rules.long(dice) * MIN
      const agent: Agent = { id, task, way, start: world.now, end, cost: dice.about(1, rules.spread), status: 'running', s: this }
      this.agents.push(agent)
      this.tell()
      world.at(end, () => this.over(agent))
      return { agentId: id, model: 'claude-sonnet-5' }
    }).catch(() => undefined)
    return { result: { status: 'async_launched', agentId: id } }
  }
  private tell(): void {
    this.world.after(1_000, () => this.changed?.(), this)
  }
  /** An agent ends; at times nobody tells of it. */
  over(agent: Agent): void {
    const i = this.agents.indexOf(agent)
    if (i < 0) return
    this.agents.splice(i, 1)
    this.tell()
    if (this.closed || this.world.dice.next() < this.world.rules.deaf) return
    this.world.after(0, () => {
      void this.raise('turn.complete', { turnId: 't', agentId: agent.id, reason: 'answer', answer: '' }).catch(() => undefined)
    }, this)
  }
  /** The person types `/rubaduck <args>`. */
  async say(args: string): Promise<string> {
    const ran = await this.raise('command.run', { command: 'rubaduck', args }).catch(() => undefined)
    return String(ran?.text ?? '')
  }
  /** The names of the tasks in its queue. */
  held(): string[] {
    const text = this.state.get('held')?.text
    return text === undefined ? [] : (unpack(text).value as { what: string }[]).map(x => x.what)
  }

  private broken(name: string): void {
    const { world } = this
    world.calls.set(name, (world.calls.get(name) ?? 0) + 1)
    if (world.fault(name, this) !== undefined) throw new Error(`${name} is down`)
  }
  /** The weekly percent this session was last told. */
  private week(): number {
    const week = (unpack(this.usage) as { kind: string; percentUsed: number; resetsAt: string }[]).find(x => x.kind === 'seven_day')
    return week === undefined || Date.parse(week.resetsAt) <= this.world.now ? 0 : week.percentUsed
  }
  private listed(): Promise<object> {
    const { world } = this
    const { peers } = world.rules
    const how = typeof peers === 'function' ? peers() : peers
    if (how === 'silent') return new Promise(() => {})
    if (how === 'foreign') return Promise.resolve({ result: { sessions: 'three', sections: [{ kind: 'people', rows: [1, 2] }] } })
    const say = () => {
      const total = world.sessions.filter(s => !s.closed && s !== this).length
      return { result: total === 0 ? { nobodyListed: 'none', sections: [] } : { sections: [{ kind: 'sessions', source: 'peers', total, rows: [] }] } }
    }
    if (how === 'late') return world.sleep(world.dice.between(5_000, 40_000), this).then(say)
    return world.rules.slow === 0 ? Promise.resolve(say()) : world.sleep(world.dice.between(200, 2_700), this).then(say)
  }

  private letter({ text }: { text: string }): object {
    const { world } = this
    if (this.taken === 'throw') throw new Error('no turn can begin')
    if (this.taken === 'drop') return { drop: 'a stop stands' }
    const kind = text.includes('Have what is long') ? 'save' : text.includes('Stop the agents') ? 'stop'
      : text.includes('has been reset. Continue') ? 'on' : text.includes("Save the week's work") ? 'week' : 'other'
    this.letters.push({ t: world.now, kind, text })
    world.told(text)
    if (!this.talking) {
      world.after(0, () => void this.talk(true, text), this)
      world.after(world.dice.between(1, 4) * MIN, () => void this.talk(false), this)
    }
    return { text }
  }

  /** What the plugin finds as the engine. Only what it asks for is here; anything else fails loudly. */
  private beneath(): any {
    const { world } = this
    const ask = <T>(name: string, f: () => T | Promise<T>) => world.answer(name, this, f)
    // The session's own state answers at once, but for a call told to stay silent.
    const own = <T>(name: string, f: () => T): Promise<T> => {
      const fault = world.fault(name, this)
      if (fault === 'hang' || fault === 'late') return ask(name, f)
      return (async () => (this.broken(name), f()))()
    }
    return {
      plugin: { root: '/plugin', name: 'rubaduck' },
      state: {
        get: (ref: { key: string }) => own('state.get', () => {
          const x = this.state.get(ref.key)
          return x === undefined ? { value: undefined, version: 0 } : { value: unpack(x.text), version: x.version }
        }),
        set: (ref: { key: string }, value: unknown, options: { ifVersion?: number } = {}) => own('state.set', () => {
          const version = this.state.get(ref.key)?.version ?? 0
          if (options.ifVersion !== undefined && options.ifVersion !== version) return { isSet: false, version }
          this.state.set(ref.key, { text: pack(value), version: version + 1 })
          return { isSet: true, version: version + 1 }
        }),
      },
      store: {
        get: (key: string, options?: { isVersioned?: boolean }) => ask('store.get', () => (options?.isVersioned ? world.read(key) : world.read(key).value)),
        set: (key: string, value: unknown, options?: { ifVersion?: number }) =>
          ask('store.set', () => ({ isSet: world.write(key, value, options?.ifVersion), version: world.store.get(key)?.version ?? 0 })),
        delete: (key: string, options?: { ifVersion?: number }) => ask('store.delete', () => ({ isDeleted: world.remove(key, options?.ifVersion) })),
        keys: () => ask('store.keys', () => [...world.store.keys()]),
      },
      clock: {
        now: () => ask('clock.now', () => world.now),
        after: (ms: number, f: () => void) => world.at(world.now + ms, f, this, true),
        every: (ms: number, f: () => void) => {
          const { loads } = this
          world.every(ms, () => {
            if (loads === this.loads) f()
          }, this)
        },
      },
      agent: {
        list: () => ask('agent.list', () => this.agents.map(a => ({
          id: a.id, description: a.task, type: 'worker', status: a.status, model: 'claude-sonnet-5', ...(a.way === 'child' && { parentId: 'a0' }),
        }))),
        limits: () => ask('agent.limits', () => ({ concurrent: 64, depth: 3, isBackgroundEnabled: true })),
        call: (e: { input: object }) => ask('agent.call', () =>
          this.raise('tool.call', { tool: 'Agent', tool_use_id: `q${++ids}`, ...e.input }, () => this.launch(e.input, 'queue'), 'rubaduck')),
      },
      session: {
        usage: () => ask('session.usage', () => ({ startedAt: world.begun, context: {}, rateLimits: unpack(this.usage) })),
        surfaces: () => ask('session.surfaces', () => ['desktop']),
        model: () => ask('session.model', () => 'claude-opus-5'),
        version: () => ask('session.version', () => ({ version: '2.1.358' })),
        info: () => ask('session.info', () => ({ platform: 'linux' })),
        cwd: () => ask('session.cwd', () => '/'),
        append: (e: { message: { content: { text?: string }[] } }) => ask('session.append', () => {
          world.told(e.message.content.map(x => x.text ?? '').join(' '))
          return {}
        }),
      },
      tool: { call: (e: { tool: string }) => ask('tool.call', () => (e.tool === 'ListAgents' ? this.listed() : { deny: 'no such tool' })) },
      prompt: { submit: (e: { text: string }) => ask('prompt.submit', () => this.letter(e)) },
      ui: {
        toast: (text: string) => ask('ui.toast', () => void this.toasts.push(text)),
        status: (text?: string) => ask('ui.status', () => void (this.line = text ?? '')),
        open: () => ask('ui.open', () => ({ isPlaced: false })),
        invalidate: () => ask('ui.invalidate', () => undefined),
      },
      fs: {
        read: (path: string) => ask('fs.read', () => {
          if (path.endsWith('plan.md')) return '- [ ] one\n- [x] two\n'
          if (!path.endsWith('plugin.json')) throw new Error('failed: ENOENT')
          return '{"version":"0.3.0"}'
        }),
        write: () => ask('fs.write', () => ({ isSet: true })),
      },
      command: { register: () => ask('command.register', () => ({ command: 'rubaduck' })) },
    }
  }
}

/** Milliseconds after which a session's mark tells the others of an agent that came past the queue: the second its
 * look waits, and the looks and answers of the engine in a slow world. */
const KNOWN = 15_000

/** What the plugin keeps in memory goes back to how it was first loaded: one copy serves many worlds. */
function renew(plugin: Plugin): void {
  const { S } = plugin
  const isPlain = (x: unknown) => typeof x !== 'function' && !(typeof x === 'object' && x !== null && Object.values(x).some(q => typeof q === 'function'))
  plugin.first ??= Object.fromEntries(Object.entries(S).filter(([, x]) => isPlain(x)).map(([k, x]) => [k, structuredClone(x)]))
  for (const [k, x] of Object.entries(plugin.first)) S[k] = structuredClone(x)
}

/** The conversation works and rests by turns, `share` of the time at work, twelve minutes at a stretch or so. */
export function converse(s: Session, share: number): void {
  const { world } = s
  const { dice } = world
  const next = () => {
    const on = dice.next() < share
    if (on !== s.talking) void s.talk(on)
    const rest = ((12 * (1 - share)) / share) * 0.5 + 6
    world.after(Math.max(3, dice.about(on ? 12 : rest, 0.7)) * MIN, next, s)
  }
  world.after(0, next, s)
  // Work makes requests, and each brings the limits.
  world.every(MIN, () => {
    if (s.talking || s.agents.length > 0) void s.measure()
  }, s)
}

export type Work = Rules & {
  /** Windows to count, after those the prices are learned in. */
  count: number
  skip?: number
  share?: number
  /** Agents always at work past the queue. */
  outside?: number
}
export type Outcome = { windows: Window[]; waits: number[]; over: number; asked: number; ran: number; twice: string[]; lost: string[]; errors: string[]; back: string[]; bytes: number }

/** Windows one after another in `auto`, with always a task more than fits. What sends the plugin back to `log` is
 * written down, and the person turns `auto` on again with the next window. */
export async function windows(plugin: Plugin, work: Work): Promise<Outcome> {
  const { count, skip = 3, share = 0.3, outside = 0 } = work
  const world = new World(work)
  world.write('cfg', { mode: 'auto' })
  const s = world.open(plugin)
  await world.until(s.start())
  converse(s, share)
  let k = 0
  world.every(MIN, () => {
    if (s.held().length < 4) void s.call(`t${++k}`)
    if (s.agents.filter(a => a.way === 'letter').length < outside) void s.launch({ description: 'outside', prompt: 'p' }, 'letter')
  }, s)
  const back: string[] = []
  for (let i = 0; i < count + skip; i++) {
    await world.run(5 * HOUR)
    if ((world.read('cfg').value as { mode: string }).mode !== 'auto') {
      back.push(`${i}: ${s.toasts.findLast(x => x.includes('log')) ?? ''}`)
      await world.until(s.say('auto'))
    }
  }
  const { asked, ran, twice, lost } = world.fates()
  const outcome = { windows: world.windows.slice(skip), waits: world.waits(), over: world.over.length, asked, ran, twice, lost, errors: world.errors, back, bytes: world.size() }
  await world.finish()
  return outcome
}

/** Fails with what is wrong and the seeds to see it again with. */
export function need(isRight: boolean, wrong: string, seeds: readonly number[] | number): void {
  if (!isRight) throw new Error(`${wrong}; seed ${[seeds].flat().join(', ')}`)
}
/** No task runs twice, none is lost, and the ceiling holds. */
export function whole(x: Pick<Told, 'twice' | 'lost' | 'errors'> & { over: string[] | number }, seed: number): void {
  need(x.twice.length === 0, `ran twice: ${x.twice.join(', ')}`, seed)
  need(x.lost.length === 0, `lost: ${x.lost.join(', ')}`, seed)
  need(x.errors.length === 0, `a hook failed: ${x.errors[0]}`, seed)
  const over = typeof x.over === 'number' ? x.over : x.over.length
  need(over === 0, `${over} agents beyond the ceiling${typeof x.over === 'number' ? '' : `, first: ${x.over[0]}`}`, seed)
}

/** Limits that never matter: what is left to hold by is the ceiling. */
const CHEAP = { talk: 0.1, each: 0.05 }

/** A session the test plays itself: it keeps to what the plugin keeps in the store, marks itself each minute, and
 * starts an agent only under the ceiling by the TRUE count of all, so what goes beyond the ceiling is not its doing. */
export function neighbour(world: World, id: string, share: number): Session {
  const s = world.open(null)
  let coming = 0
  let last = -Infinity
  const mark = () => {
    const now = world.now / MIN
    const n = s.agents.length
    const every = n + coming > 0 ? 1 : 5
    if (now - last < every - 0.1 && every === 5) return
    last = now
    world.write(`s:${id}`, { t: Math.round(now * 10) / 10, m: 0, n, still: 0, by: n > 0 ? [[2, 0, n]] : [], wait: 0, e: every, ...(coming > 0 && { c: coming }) })
  }
  const places = () => ((world.read('slot').value ?? []) as [number, string][]).filter(x => world.now / MIN - x[0] < 1)
  let k = 0
  s.changed = () => {
    last = -Infinity
    mark()
  }
  world.after(world.dice.next() * MIN, () => {
    mark()
    world.every(MIN, () => {
      mark()
      if (world.dice.next() > share || world.live().length + world.flights + places().length >= world.rules.top) return
      world.write('slot', [...places(), [world.now / MIN, id]])
      coming++
      mark()
      void s.launch({ description: `${id}-${++k}`, prompt: 'p' }, 'queue').then(() => {
        coming--
        last = -Infinity
        mark()
        const all = places()
        const i = all.findIndex(x => x[1] === id)
        world.write('slot', all.filter((_, q) => q !== i))
      })
    }, s)
  }, s)
  return s
}

export type Crowd = Rules & {
  hours: number
  /** Sessions the test plays beside the real ones. */
  others?: number
  /** Every so often a session falls asleep for 4 to 30 minutes, its agents working on. */
  sleepers?: boolean
  /** Chance a minute that an agent comes past the queue: woken by a letter, or an agent's own. */
  past?: number
  /** Tasks each real session hands out at once at the start, and how many it keeps waiting after. */
  first?: number
  keep?: number
}
export type Told = { over: string[]; most: number; asked: number; ran: number; waits: number; named: number; twice: string[]; lost: string[]; errors: string[]; worst: number; spentStarts: number; stood: number }

function told(world: World): Told {
  const { asked, ran, waits, named, twice, lost } = world.fates()
  return {
    over: world.over.map(x => `${x.n} at minute ${x.t.toFixed(1)}, session ${x.s}, ${x.way}`), most: world.most,
    asked, ran, waits, named, twice, lost, errors: world.errors, worst: Math.max(0, ...world.waits()), spentStarts: world.spentStarts, stood: world.stood,
  }
}

/** Many sessions on one store, the ceiling the only thing to hold by. */
export async function crowd(plugins: Plugin[], work: Crowd): Promise<Told> {
  const { hours, others = 0, sleepers = false, past = 0, first = 0, keep = 3 } = work
  const world = new World({ ...CHEAP, ...work })
  const { dice } = world
  world.write('cfg', { mode: 'auto' })
  let k = 0
  let isFed = true
  const doze = (s: Session) => {
    const nod = () => {
      s.wakes = world.now + dice.between(4, 30) * MIN
      world.at(s.wakes + dice.between(20, 90) * MIN, nod)
    }
    world.after(dice.between(5, 60) * MIN, nod)
  }
  const strays = (s: Session) => {
    if (past === 0) return
    world.every(MIN, () => {
      if (dice.next() < past) void s.launch({ description: 'past', prompt: 'p' }, dice.next() < 0.5 && s.agents.length > 0 ? 'child' : 'letter')
    }, s)
  }
  plugins.forEach((plugin, i) => {
    const s = world.open(plugin)
    world.after(i === 0 ? 0 : dice.between(0, 2) * MIN, () => {
      void s.start().then(() => {
        converse(s, 0.5)
        for (let q = 0; q < first; q++) void s.call(`t${++k}`)
      })
      world.every(MIN, () => {
        if (isFed && s.held().length < keep) void s.call(`t${++k}`)
      }, s)
      strays(s)
      if (sleepers && i % 3 === 2) doze(s)
    }, s)
  })
  for (let i = 0; i < others; i++) {
    const s = neighbour(world, `n${i}`, 0.3)
    strays(s)
    if (sleepers && i % 2 === 0) doze(s)
  }
  const free = new Map<Session, number>()
  world.every(5_000, () => {
    const isFree = world.live().length + world.flights < world.rules.top
    for (const s of world.sessions) {
      if (s.plugin === null || !isFree || s.wakes > world.now || s.held().length === 0) free.delete(s)
      else if (!free.has(s)) free.set(s, world.now)
      else world.stood = Math.max(world.stood, (world.now - free.get(s)!) / MIN)
    }
  })
  await world.run(hours * HOUR)
  // The last calls get their answers, and who sleeps wakes.
  isFed = false
  await world.run(31 * MIN)
  const x = told(world)
  await world.finish()
  return x
}

/** Two agents at work under a ceiling of two, three tasks waiting, and from the minute `from` to the end of the hour one
 * call of the engine fails. Meanwhile Claude calls once more, the person takes one task off the queue and says no to
 * another, there is a plan, and a session long gone has left its mark. `passed`: the call was answered. `moved`: minutes
 * from the first free place till the queue moved. `met`: how often the call failed. */
export async function broken(plugin: Plugin, seed: number, start: number, name: string, fault: Exclude<Fault, undefined>, from: number, odds = 1, till = 180): Promise<Told & { passed: boolean; moved: number; met: number; starts: number }> {
  const { world, s, met } = failing(plugin, seed, start, name, fault, from, 60, odds)
  // A late answer comes when the engine is well.
  world.lateTill = world.begun + 60 * MIN
  world.write('s:gone', { t: world.now / MIN - 120, m: 0, n: 0, still: 0, by: [], wait: 0, e: 5 })
  s.refuse = task => task === 't4'
  await world.run(1_000)
  for (let i = 1; i <= 5; i++) void s.call(`t${i}`)
  await world.run(MIN)
  void s.say('plan plan.md')
  await world.run(3 * MIN)
  let passed = false
  void s.call('t6').then(() => (passed = true))
  await world.run(MIN)
  const isPassed = passed
  void s.say('drop 3')
  let moved = Infinity
  const next = world.task('t3')
  world.every(5_000, () => {
    if (moved === Infinity && (next.starts > 0 || next.named)) moved = (world.now - world.begun) / MIN - 10
  })
  // The engine is well again after an hour; what waits by then goes or is named, if the world lasts so long.
  await world.run((till - 5) * MIN)
  const x = { ...told(world), passed: isPassed, moved, met: met(), starts: Math.max(...[...world.tasks.values()].map(q => q.starts)) }
  await world.finish()
  return x
}
/** A queue never empty under a ceiling of two; one call of the engine is silent from minute 3 to minute 33, then the
 * engine is well. `moved`: minutes from then, or from the first task waiting after, to the next start from the queue. With `isReloaded` the plugin is
 * loaded again a quarter of an hour later. */
export async function silent(plugin: Plugin, seed: number, start: number, name: string, fault: 'hang' | 'late', isReloaded = false): Promise<Told & { moved: number; isAuto: boolean }> {
  const world = new World({ ...CHEAP, seed, start, top: 2, long: () => 3 })
  world.write('cfg', { mode: 'auto' })
  world.lateTill = world.begun + 33 * MIN
  world.fault = x => (x === name && world.now - world.begun >= 3 * MIN && world.now < world.lateTill ? fault : undefined)
  const s = world.open(plugin)
  void s.start()
  void s.talk(true)
  world.every(MIN, () => void s.measure(), s)
  let k = 0
  let isFed = true
  world.every(MIN, () => {
    if (isFed && s.held().length < 3) void s.call(`t${++k}`)
  }, s)
  // Counted from the first moment the engine is well and something waits.
  let since = Infinity
  let moved = Infinity
  world.every(5_000, () => {
    if (world.now < world.lateTill) return
    if (since === Infinity && s.held().length > 0) since = world.now
    if (moved === Infinity && [...world.tasks.values()].some(x => x.queued && x.starts > 0 && x.started >= world.lateTill)) moved = (world.now - Math.min(since, world.now)) / MIN
  })
  await world.run(48 * MIN)
  if (isReloaded) {
    s.load(plugin)
    void s.start()
  }
  await world.run(20 * MIN)
  isFed = false
  await world.run(60 * MIN)
  const x = { ...told(world), moved, isAuto: world.read('cfg').value?.mode === 'auto' }
  await world.finish()
  return x
}

/** A small queue under a ceiling of two, and one call of the engine that fails from one minute to another. */
function failing(plugin: Plugin, seed: number, start: number, name: string, fault: Exclude<Fault, undefined>, from: number, to: number, odds = 1) {
  const world = new World({ ...CHEAP, seed, start, top: 2, long: () => 10 })
  world.write('cfg', { mode: 'auto' })
  let met = 0
  const isOn = () => world.now - world.begun >= from * MIN && world.now - world.begun < to * MIN
  world.fault = x => (x === name && isOn() && (odds === 1 || world.dice.next() < odds) ? (met++, fault) : undefined)
  const s = world.open(plugin)
  void s.start()
  void s.talk(true)
  world.every(MIN, () => void s.measure(), s)
  return { world, s, met: () => met }
}

/** A call of the engine fails for half an hour while the queue moves; ten minutes later the plugin is reloaded.
 * The tasks that ran twice, and the store keys that ever held a prompt. */
export async function reloaded(plugin: Plugin, seed: number, start: number, name: string): Promise<{ twice: string[]; leaks: string[] }> {
  const { world, s } = failing(plugin, seed, start, name, 'throw', 3, 33)
  const leaks = new Set<string>()
  world.every(MIN, () => {
    for (const [key, x] of world.store) if (x.text.includes('do t')) leaks.add(key.split(':')[0]!)
  }, s)
  await world.run(1_000)
  for (let i = 1; i <= 5; i++) void s.call(`t${i}`)
  await world.run(43 * MIN)
  s.load(plugin)
  await world.until(s.start())
  await world.run(25 * MIN)
  const { twice } = world.fates()
  await world.finish()
  return { twice, leaks: [...leaks] }
}

/** The person types commands in the midst of a queue; then no more tasks come, and what waits goes or is named. */
export async function commands(plugin: Plugin, seed: number, start: number, words: readonly string[]): Promise<Told & { typed: string[]; met: number }> {
  const world = new World({ seed, start, target: 92, top: 3 })
  const { dice } = world
  world.write('cfg', { mode: 'auto' })
  const s = world.open(plugin)
  await world.until(s.start())
  converse(s, 0.5)
  let k = 0
  let isFed = true
  world.every(MIN, () => {
    if (isFed && s.held().length < 6) void s.call(`t${++k}`)
  }, s)
  const typed: string[] = []
  // Tasks a `run` or a `drop` took off the queue.
  let met = 0
  for (const word of words) {
    await world.run(dice.between(2, 25) * MIN)
    // Both say something of a queue only.
    if (/^(run|drop)/.test(word) && s.held().length < 3) {
      await world.until(s.say('auto'))
      await world.run(15 * MIN)
    }
    if (/^(run|drop)/.test(word) && s.held().length >= Number(word.split(' ')[1] ?? 1)) met++
    typed.push(`${word} (${s.held().length} waiting)`)
    await world.until(s.say(word))
  }
  isFed = false
  await world.run(dice.between(0, 30) * MIN)
  await world.until(s.say('auto'))
  // The longest a task may wait is six hours, or an hour past the reset.
  await world.run(8 * HOUR)
  const x = { ...told(world), typed, met }
  await world.finish()
  return x
}

/** The week goes from `weekFrom` to its stop, stands there to its reset and begins anew. */
export async function week(plugin: Plugin, seed: number, start: number, weekLeft: number, weekFrom = 85): Promise<Told & { reached: number; letters: number; after: number; atStop: number }> {
  const world = new World({ seed, start, weekly: 0.12, weekFrom, weekLeft })
  world.write('cfg', { mode: 'auto' })
  const s = world.open(plugin)
  await world.until(s.start())
  converse(s, 0.4)
  let k = 0
  world.every(MIN, () => {
    if (s.held().length < 3) void s.call(`t${++k}`)
  }, s)
  let reached = Infinity
  world.every(MIN, () => {
    if (reached === Infinity && world.weekUsed >= 98) reached = (world.now - world.begun) / HOUR
  })
  await world.run(weekLeft * HOUR - MIN)
  const atStop = world.weekUsed
  const letters = s.letters.filter(x => x.kind === 'week').length
  const before = world.fates().ran
  await world.run(2 * HOUR)
  const x = { ...told(world), reached, letters, after: world.fates().ran - before, atStop }
  await world.finish()
  return x
}

/** Windows without end; then what the store holds, and how long one look takes beside nineteen other sessions. */
export async function month(plugin: Plugin, seed: number, start: number, count: number): Promise<{ bytes: number; look: number; windows: Window[]; lost: string[]; twice: string[] }> {
  const world = new World({ seed, start, weekly: 0.1, weekFrom: 0 })
  world.write('cfg', { mode: 'auto' })
  const s = world.open(plugin)
  await world.until(s.start())
  converse(s, 0.3)
  let k = 0
  world.every(MIN, () => {
    if (s.held().length < 3) void s.call(`t${++k}`)
  }, s)
  await world.run(count * 5 * HOUR)
  for (let i = 0; i < 19; i++) neighbour(world, `n${i}`, 0)
  await world.run(2 * MIN)
  const took: number[] = []
  for (let i = 0; i < 10; i++) {
    const looks = world.calls.get('store.keys') ?? 0
    const from = performance.now()
    await world.run(MIN)
    // All the looks of a minute, and what the neighbours do in it: more than one look takes.
    took.push(performance.now() - from)
    if ((world.calls.get('store.keys') ?? 0) === looks) throw new Error('no look was made')
  }
  const { lost, twice } = world.fates()
  // The median: another program on the machine must not fail it.
  const look = took.sort((a, b) => a - b)[5]!
  const x = { bytes: world.size(), look, windows: world.windows, lost, twice }
  await world.finish()
  return x
}
