import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Me } from '../types'
import { bars, columns } from './chart'
import { reading, record, recordWeek, rowOf, step } from './journal'
import type { Crew } from './journal'
import { advise, judge } from './judge'
import type { Advice, Verdict } from './judge'
import { goal, learn, plain as firstPrice } from './pace'
import { SPAN, against, ended, isLoad, kindOf, note, strained, stuck, sum, teach, worth } from './load'
import type { Away, Ran } from './load'
import { QUEUED, PATIENCE, almost, bare, dropped, failed, give, isPlaces, plain, take, tooLong } from './queue'
import type { Held } from './queue'
import { HEARTBEAT, MODES, SILENT, TARGET, isBeat, isCal, isHist, isWin } from './shape'
import type { Limit, Mode, Settings } from './shape'
import { load, swap } from './store'
import { line, span, status } from './text'
import { words } from './words'
import type { Words } from './words'

const me = atom({ plugin: 'rubato', key: 'me' } as const, { id: '', busy: false } as Me, { shape: 'me-1' })
const PANE = 'rubato-chart'
/** Near the limit: time to save the work. */
const ALMOST = 95
/** At most one turn of Rubato's own in so many minutes. */
const WAKE = 30

type Cfg = { mode: Mode; until?: number }
const isCfg = (x: unknown): x is Cfg => typeof x === 'object' && x !== null && MODES.includes((x as Cfg).mode)
const isCount = (x: unknown): x is number => typeof x === 'number' && x > 0
const isId = (key: string) => key.startsWith('s:')
const between = (x: unknown, low: number, high: number, or: number) =>
  typeof x === 'number' && Number.isFinite(x) ? Math.min(high, Math.max(low, x)) : or

let set: Settings = { target: TARGET, agents: 5, week: 98 }
let w: Words = words('en')
/** Agents of workflows, which `$.agent.list()` leaves out. */
const flows = new Set<string>()
let waiting = false
let off = false
let sent = { t: 0, m: -1, n: -1 }
let poked = false
let tail: Promise<unknown> = Promise.resolve()
// auto
let held: Held[] = []
let pumping = false
let ticking = false
let did: [number, number, number] = [0, 0, 0]
let news: string[] = []
let woke = 0
let warned = 0
// how the computer keeps up
let ran: Ran[] = []
/** By task id. */
const away = new Map<string, Away>()
let fresh = 0
let worked: [number, number][] = []
let noted = 0
// manual
let last: Advice = 'unknown'
let said: Advice = 'fine'

const minutes = async ($: EngineInterface) => (await $.clock.now()) / 60_000
const settings = async ($: EngineInterface): Promise<Cfg> => (await load($, 'cfg', isCfg)) ?? { mode: 'manual' }

async function mine($: EngineInterface): Promise<{ m: number; n: number }> {
  const list = await $.agent.list()
  return {
    m: (await read($, me)).busy && !waiting ? 1 : 0,
    n: list.filter(x => x.status === 'running').length + flows.size,
  }
}

/** Says this session is alive, and adds up the ones that are. */
async function crew($: EngineInterface, now: number, own: { m: number; n: number }): Promise<Crew> {
  const { id } = await read($, me)
  const active = own.m + own.n > 0
  if (own.m !== sent.m || own.n !== sent.n || (active && now - sent.t >= HEARTBEAT - 0.5)) {
    sent = { t: now, ...own }
    await $.store.set(`s:${id}`, { t: Math.round(now * 10) / 10, ...own })
  }
  const all = { m: own.m, n: own.n, sessions: 1 }
  for (const key of (await $.store.keys()).filter(isId)) {
    if (key === `s:${id}`) continue
    const beat = await load($, key, isBeat)
    if (beat === undefined || now - beat.t > SILENT) await $.store.delete(key)
    else {
      all.m += beat.m
      all.n += beat.n
      all.sessions += 1
    }
  }
  return all
}

async function verdict($: EngineInterface, now: number, n: number): Promise<Verdict> {
  return judge(await load($, 'win', isWin), await load($, 'cal', isCal), await load($, 'hist', isHist), now, n, set)
}

/** One look: count hours, take the numbers in, close the window that ended. */
async function look($: EngineInterface, limits: readonly Limit[], fresh: boolean): Promise<void> {
  if (off) return
  const now = await minutes($)
  const seen = { five: reading(limits, 'five_hour', now), week: reading(limits, 'seven_day', now), fresh }
  const all = await crew($, now, await mine($))
  const how = await settings($)
  for (let i = 0; i < 3; i++) {
    const kept = await $.store.get('win', { isVersioned: true })
    const old = isWin(kept.value) ? kept.value : undefined
    if (old === undefined && seen.five === null) break
    const next = step(old, now, all, seen, await load($, 'cal', isCal))
    const { ended } = next
    let { win } = next
    // The row first: whoever loses the race for `win` finds it already there.
    if (ended !== undefined) {
      await swap($, 'hist', isHist, h => record(h, rowOf(ended, how.mode), now))
      // Another account or plan: its prices are not these.
      if (ended.early) await $.store.delete('cal')
      else if (ended.win.H + ended.win.A > 0) {
        await swap($, 'cal', isCal, c => learn(c, ended.win.r, ended.win.s, firstPrice(ended.win)))
      }
    }
    if (win !== undefined && win.goal < 0) {
      win = { ...win, goal: goal((await load($, 'hist', isHist))?.rows ?? [], win.w, now, set.target, set.week, win.p) }
    }
    const week = win?.w ?? ended?.win.w ?? null
    if (week !== null && week !== undefined && (ended !== undefined || week.p !== old?.w?.p)) {
      await swap($, 'hist', isHist, h => recordWeek(h, week))
    }
    const mark = did
    if (win !== undefined) win = { ...win, did: [win.did[0] + mark[0], win.did[1] + mark[1], win.did[2] + mark[2]] }
    const done =
      win === undefined
        ? (await $.store.delete('win', { ifVersion: kept.version })).isDeleted
        : (await $.store.set('win', win, { ifVersion: kept.version })).isSet
    if (!done) continue
    if (win !== undefined) did = [did[0] - mark[0], did[1] - mark[1], did[2] - mark[2]]
    if (how.mode === 'auto' && !paused(how, now) && win !== undefined && win.p >= ALMOST && win.p < 100 && warned !== win.r && (await read($, me)).busy) {
      warned = win.r
      void $.prompt.submit({ text: almost(win.p, win.r - now), wait: false }).catch(() => undefined)
    }
    break
  }
  await weigh($, now, (await mine($)).n)
  await show($, how, now, all.n)
}

function finished(t: number, s: number, kind: number, agent: boolean): void {
  if (!worth(s) || ran.length >= 500) return
  ran.push({ t, s, kind, x: 0, agent })
  fresh += 1
}

/** Every half hour with commands in it: what was usual, and how far from it this one was. */
async function weigh($: EngineInterface, now: number, n: number): Promise<void> {
  worked = [...worked.filter(x => now - x[0] < SPAN), [now, n]]
  // The first half hour is waited for: one command alone would be learned before it is weighed.
  if (noted === 0) noted = now
  if ((fresh === 0 && away.size === 0) || now - noted < SPAN) return
  noted = now
  const agents = worked.slice(1).reduce((s, [t], i) => s + (worked[i]![1] * Math.min(SILENT, t - worked[i]![0])) / 60, 0)
  for (const [id, a] of away) if (now - a.t > 360) away.delete(id)
  const late = fresh === 0 ? [] : ran.slice(-fresh)
  fresh = 0
  await swap($, 'cmd', isLoad, old => {
    const kinds = old?.k ?? []
    ran = ran.map(x => (x.x === 0 ? { ...x, x: against(kinds, x.kind, x.s) } : x)).filter(x => now - x.t < SPAN)
    const x = sum([...ran, ...stuck(away.values(), kinds, now)], now, agents)
    return {
      k: strained(x) ? kinds : late.reduce((k, c) => teach(k, c.kind, c.s, now), kinds),
      log: x === undefined ? (old?.log ?? []) : note(old?.log ?? [], now, x),
    }
  })
}

/** The line under the prompt, and in `manual` a word when the advice changes and stays. */
async function show($: EngineInterface, how: Cfg, now: number, n: number): Promise<void> {
  if (how.mode === 'log') return $.ui.status(undefined)
  const v = await verdict($, now, n)
  $.ui.status(line(v, n, held.length, w))
  const kind = advise(v, n)
  // Twice the same: a number between two values does not flicker.
  if (how.mode === 'manual' && v.know && kind === last && kind !== said) {
    said = kind
    if (kind === 'more') $.ui.toast(w.more(v.can - n))
    if (kind === 'fewer') $.ui.toast(w.fewer(n - v.can))
  }
  last = kind
}

/** Looks run one after another; a failed one is dropped, and the next starts clean. */
function queue($: EngineInterface, limits?: readonly Limit[]): Promise<unknown> {
  tail = tail
    .then(async () => look($, limits ?? (await $.session.usage()).rateLimits, limits !== undefined))
    .catch(() => undefined)
    .then(() => pump($))
    .catch(() => undefined)
  return tail
}

/** Something started or ended: look a second later, once for a burst. */
function poke($: EngineInterface): void {
  if (poked) return
  poked = true
  $.clock.after(1_000, () => {
    poked = false
    void queue($)
  })
}

const paused = (how: Cfg, now: number) => (how.until ?? 0) > now
const free = (how: Cfg, now: number) => off || how.mode !== 'auto' || paused(how, now)

/** Takes a place for one more agent: true when it may start. Any doubt lets it start. */
async function admit($: EngineInterface, now: number): Promise<boolean> {
  const { n } = await crew($, now, await mine($))
  const v = await verdict($, now, n)
  if (!v.know) return true
  const { id } = await read($, me)
  let full = false
  await swap($, 'slot', isPlaces, old => {
    const next = take(old, id, now, v.can - n)
    full = next === undefined
    return next
  })
  return !full
}

/** Whether this call waits. */
async function hold($: EngineInterface, e: Record<string, unknown>): Promise<boolean> {
  const now = await minutes($)
  if (free(await settings($), now) || !(await $.agent.limits()).isBackgroundEnabled) return false
  // Whoever came first goes first.
  if (held.length === 0 && (await admit($, now))) return false
  const what = String(e.description ?? '')
  const one = { what, t: now, input: bare(e) }
  $.ui.toast(w.held(what))
  poke($)
  // Last: if anything above failed, the agent starts, and must not wait here as well.
  held.push(one)
  did[0] += 1
  return true
}

/** Starts a waiting agent as Claude's own call: the same rules and questions of permission apply. */
async function start($: EngineInterface, x: Held): Promise<void> {
  try {
    const ran = await $.agent.call({ tool: 'Agent', input: x.input })
    const why = ran.deny ?? (ran.isError ? String(ran.text ?? '') : undefined)
    if (why === undefined) {
      did[1] += 1
      $.ui.toast(w.started(x.what))
      return
    }
    news.push(failed(x, why))
  } catch (error) {
    news.push(failed(x, String(error)))
  }
  $.ui.toast(w.failed(x.what))
}

/** Starts what fits, in order; asks about what waited too long; `all` lets everything go. */
async function pump($: EngineInterface, all = false): Promise<void> {
  if (pumping) return
  pumping = true
  try {
    if (held.length > 0) {
      const now = await minutes($)
      const late = held.filter(x => now - x.t >= PATIENCE)
      if (late.length > 0) {
        held = held.filter(x => now - x.t < PATIENCE)
        news.push(tooLong(late))
      }
      const go = all || free(await settings($), now)
      // One at a time: the next look counts it before the next one goes.
      for (let first = true; held.length > 0 && (go || (first && (await admit($, now)))); first = false) {
        await start($, held.shift()!)
      }
      if (held.length > 0 && !ticking) {
        ticking = true
        $.clock.after(60_000, () => {
          ticking = false
          void queue($)
        })
      }
    }
    await tell($)
  } finally {
    pumping = false
  }
}

/** Tells Claude what it has to know: inside the running turn for nothing, else as a turn, seldom. */
async function tell($: EngineInterface): Promise<void> {
  if (news.length === 0) return
  const now = await minutes($)
  const { busy } = await read($, me)
  if (!busy && now - woke < WAKE) return
  const text = news.join('\n')
  news = []
  if (!busy) {
    woke = now
    did[2] += 1
  }
  void $.prompt.submit(busy ? { text, wait: false } : { text }).catch(() => {
    // Claude still waits for these agents: say it at the next look.
    news = [text, ...news]
  })
}

export const register: Register = (on, options) => {
  set = {
    target: between(options.target, 50, 99, TARGET),
    agents: Math.round(between(options.agents, 0, 64, 5)),
    week: between(options.week, 50, 100, 98),
  }
  w = words(options.language)

  on('session.start', async ($, e, next) => {
    await update($, me, x => (x.id === '' ? { ...x, id: Math.random().toString(36).slice(2, 10) } : x))
    await $.command.register({ name: 'rubato', description: w.about, argumentHint: '[auto|manual|log|pause|run|drop|chart|forget]', immediate: true })
    const lost = await load($, 'lost', isCount)
    if (lost !== undefined) {
      await $.store.delete('lost')
      $.ui.toast(w.lost(lost))
    }
    $.clock.every(HEARTBEAT * 60_000, () => {
      void queue($)
    })
    poke($)
    return next(e)
  }).catch(($, e, next) => next(e))

  on('session.end', async ($, e, next) => {
    // The conversation that asked for them is gone, and nobody else may read them.
    if (held.length > 0) {
      if (e.reason === 'clear') $.ui.toast(w.lost(held.length))
      else await $.store.set('lost', held.length)
      held = []
    }
    news = []
    if (e.reason !== 'clear') await $.store.delete(`s:${(await read($, me)).id}`)
    return next(e)
  }).catch(($, e, next) => next(e))

  let seen = 0
  on('session.measure', async ($, e, next) => {
    // A number said again counts too, but once a minute is enough.
    const now = await minutes($)
    if (e.changed.includes('rateLimits') || now - seen >= 1) {
      seen = now
      void queue($, e.rateLimits)
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('session.state', ($, e, next) => {
    const now = e.status === 'waiting'
    if (now !== waiting) {
      waiting = now
      poke($)
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      await update($, me, x => ({ ...x, busy: true }))
      poke($)
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) await update($, me, x => ({ ...x, busy: false }))
    else flows.delete(e.agentId)
    poke($)
    return next(e)
  }).catch(($, e, next) => next(e))

  on('agent.spawn', async ($, e, next) => {
    const ran = await next(e)
    if (e.workflow !== undefined && ran.agentId !== undefined) flows.add(ran.agentId)
    poke($)
    if (e.workflow === undefined) {
      // It is counted from here on, so its place goes back.
      await crew($, await minutes($), await mine($))
      const { id } = await read($, me)
      await swap($, 'slot', isPlaces, old => give(old, id))
    }
    return ran
  }).catch(($, e, next) => next(e))

  on('tool.call', { tool: 'Agent' }, async ($, e, next) => {
    // Only the conversation's own new background agents wait; a plugin's call, Rubato's too, passes.
    const own = e.agentId === undefined && next.origin.plugin === 'engine' && plain(e)
    if (own && (await hold($, e).catch(() => false))) return { deny: QUEUED }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('classic.PostToolUse', async ($, e, next) => {
    const command = (e.tool_input as { command?: unknown } | null)?.command
    if (!off && e.tool_name === 'Bash' && typeof command === 'string') {
      const kind = kindOf(command)
      const id = (e.tool_response as { backgroundTaskId?: unknown } | null)?.backgroundTaskId
      const agent = e.agent_id !== undefined
      if (kind === undefined) return next(e)
      if (typeof id === 'string') {
        if (away.size < 100) away.set(id, { t: await minutes($), kind, agent })
      } else finished(await minutes($), (e.duration_ms ?? 0) / 1000, kind, agent)
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  // A background command came back. It is only read here, and passed on as it is.
  on('prompt.submit', { origin: { kind: 'task-notification' } }, async ($, e, next) => {
    const done = away.size === 0 ? undefined : ended(e.text)
    const a = done === undefined ? undefined : away.get(done.id)
    if (done !== undefined && a !== undefined) {
      away.delete(done.id)
      const now = await minutes($)
      // An agent does not stand while its command is in the background.
      if (done.ok) finished(now, (now - a.t) * 60, a.kind, false)
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'rubato' }, async ($, e) => {
    const [word = '', more = ''] = e.args.trim().split(/\s+/)
    const now = await minutes($)
    if (word === 'forget') {
      off = true
      ran = []
      fresh = 0
      away.clear()
      await tail
      const all = held.length
      await pump($, true)
      for (const key of await $.store.keys()) await $.store.delete(key)
      $.ui.status(undefined)
      return { text: w.forgot + (all > 0 ? `\n${w.released(all)}` : '') }
    }
    if (word === 'log' || word === 'manual' || word === 'auto') {
      off = false
      await $.store.set('cfg', { mode: word })
      void queue($)
      return { text: word === 'log' ? w.setLog : word === 'manual' ? w.setManual : w.setAuto }
    }
    if (word === 'pause') {
      const long = between(more === '' ? undefined : Number(more), 1, 1440, 60)
      await swap($, 'cfg', isCfg, old => ({ mode: old?.mode ?? 'manual', until: now + long }))
      void queue($)
      return { text: w.setPause(span(long, w)) }
    }
    if (word === 'run' || word === 'drop') {
      const i = word === 'run' && more === '' ? 0 : Number(more) - 1
      const x = held[i]
      if (x === undefined) return { text: held.length === 0 ? w.empty : w.help }
      held.splice(i, 1)
      if (word === 'run') {
        void start($, x).then(() => tell($))
        return { text: w.started(x.what) }
      }
      // Read with the next request; no turn is started for it.
      await $.session.append({ message: { type: 'user', content: [{ type: 'text', text: dropped(x) }] } }).catch(() => undefined)
      return { text: w.dropped(x.what) }
    }
    if (word === 'chart') {
      const { isPlaced } = await $.ui.open({ id: PANE, title: w.chart })
      if (isPlaced) return { text: w.opened }
      const lines = bars(await load($, 'hist', isHist), 60, w)
      return { text: lines.length === 0 ? w.noChart : [w.five, ...lines].join('\n') }
    }
    if (word !== '') return { text: w.help }
    await queue($)
    const own = await mine($)
    const all = await crew($, now, own)
    const how = await settings($)
    return {
      text: status({
        now, mode: how.mode, until: how.until ?? 0, win: await load($, 'win', isWin), hist: await load($, 'hist', isHist),
        verdict: await verdict($, now, all.n), mine: own.n, total: all.n, sessions: all.sessions, waiting: held,
      }, w),
    }
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text } = $.ui.resolve(e)
    const hist = await load($, 'hist', isHist)
    if (hist === undefined || hist.rows.length === 0) return <Text dimColor>{w.noChart}</Text>
    if (e.surface === 'terminal') {
      return (
        <Box flexDirection="column">
          <Text>{w.five}</Text>
          {bars(hist, Math.max(20, e.props.bodyColumns), w).map(x => <Text>{x}</Text>)}
          <Text dimColor>{w.note}</Text>
        </Box>
      )
    }
    const { Svg } = $.ui.resolve(e)
    return (
      <Box flexDirection="column" gap={1}>
        <Svg source={columns(hist, await minutes($), w)} alt={bars(hist, 60, w).join('; ')} isInteractive />
        <Text dimColor>{w.legend}</Text>
        <Text dimColor>{w.note}</Text>
      </Box>
    )
  })
}
