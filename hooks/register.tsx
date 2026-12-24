import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import type { Held, Me, Plan } from '../types'
import { bars, columns } from './chart'
import { ours, reading, record, recordWeek, rowOf, step } from './journal'
import type { Crew } from './journal'
import { advise, judge } from './judge'
import type { Advice, Verdict } from './judge'
import { APART, IDLE, tasks } from './plan'
import { goal, learn, plain as firstPrice, priceOf } from './pace'
import { SPAN, against, ended, isLoad, kindOf, note, stuck, sum, teach, worth } from './load'
import type { Away, Ran } from './load'
import { QUEUED, TWIN, PATIENCE, almost, bare, dropped, failed, give, isPlaces, nudge, plain, take, tooLong } from './queue'
import { HEARTBEAT, MIXED, MODES, SILENT, TARGET, isBeat, isCal, isHist, isWin } from './shape'
import type { Limit, Mode, Settings, Win } from './shape'
import { load, swap } from './store'
import { line, span, status } from './text'
import { crawling, flat, holdBack, hung, shortfall } from './why'
import type { Flat, Hold } from './why'
import { held as reason, words } from './words'
import type { Words } from './words'

const me = atom({ plugin: 'rubato', key: 'me' } as const, { id: '', busy: false } as Me, { shape: 'me-1' })
/** The queue, for when the module is loaded anew: `held` is what it works with. */
const queued = atom({ plugin: 'rubato', key: 'held' } as const, [] as Held[], { shape: 'held-1' })
const keep = ($: EngineInterface) => update($, queued, () => [...held]).catch(() => undefined)
/** The plan stays in the session's memory: its file's path is never stored. */
const NONE: Plan = { path: '', hash: 0, asked: false, said: '', at: 0 }
const agreed = atom({ plugin: 'rubato', key: 'plan' } as const, NONE, { shape: 'plan-1' })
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
let headless = false
let sent = { t: 0, m: -1, n: -1 }
let poked = false
let tail: Promise<unknown> = Promise.resolve()
// auto
let held: Held[] = []
let pumping = false
/** Agents asked for by `start` and not answered yet: a question of permission may stand in the way. */
let starting = 0
let ticking = false
let did: [number, number, number, number] = [0, 0, 0, 0]
let news: string[] = []
let woke = 0
/** The window in which Claude was asked, by a turn of its own, about what waited too long. */
let asked = -1
let gate: Promise<unknown> = Promise.resolve()
let warned = 0
/** The last weekly number this session was told, its reset maybe behind us. */
let weekly: ReturnType<typeof reading> = null
// how the computer keeps up
let ran: Ran[] = []
/** By task id. */
const away = new Map<string, Away>()
let fresh = 0
let worked: [number, number][] = []
let noted = 0
// manual
/** The advice, or what stands in its way. */
type Told = Advice | Hold | 'hung'
let last: Told = 'unknown'
let since = 0
let said: Told = 'fine'
let still: Flat | undefined
/** Since when there is room and nobody at work, or 0. */
let idle = 0
/** The reset of the last window this session saw running. */
let past = 0
/** The reminder last handed to Claude, until a turn begins with it. */
let nudged = ''
let spoke = 0

const minutes = async ($: EngineInterface) => (await $.clock.now()) / 60_000
/** Until somebody chooses, and when the choice is lost: only watch. */
const FIRST: Mode = 'log'
const settings = async ($: EngineInterface): Promise<Cfg> => (await load($, 'cfg', isCfg)) ?? { mode: FIRST }

async function mine($: EngineInterface): Promise<{ m: number; n: number; still: number; parked: number }> {
  const list = await $.agent.list()
  // A parent waiting for its own agent stands in no work of its own: that agent is counted instead.
  const live = new Set(list.filter(x => ['pending', 'running', 'waiting'].includes(x.status)).map(x => x.parentId))
  return {
    m: (await read($, me)).busy && !waiting ? 1 : 0,
    n: list.filter(x => x.status === 'running').length + flows.size,
    // They spend nothing now, and will again: the ceiling counts them.
    still: list.filter(x => x.status === 'pending' || x.status === 'waiting').length,
    // These wait, for background work of their own or an approval, and will spend again without being asked.
    parked: list.filter(x => x.status === 'waiting' && !live.has(x.id)).length,
  }
}

/** Says this session is alive, and adds up the ones that are. */
async function crew($: EngineInterface, now: number, own: { m: number; n: number }): Promise<Crew> {
  let { id } = await read($, me)
  if (id === '') id = (await update($, me, named)).id
  const active = own.m + own.n > 0
  if (own.m !== sent.m || own.n !== sent.n || (active && now - sent.t >= HEARTBEAT - 0.5)) {
    sent = { t: now, m: own.m, n: own.n }
    await $.store.set(`s:${id}`, { t: Math.round(now * 10) / 10, m: own.m, n: own.n })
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

/** The window of the five hours, if it is this account's. */
async function known($: EngineInterface, now: number): Promise<Win | undefined> {
  const win = await load($, 'win', isWin)
  await weekFull($, now)
  return win !== undefined && ours(win, weekly, now) ? win : undefined
}

async function verdict($: EngineInterface, now: number, n: number): Promise<Verdict> {
  return judge(await known($, now), await load($, 'cal', isCal), await load($, 'hist', isHist), now, n, set)
}

const plus = (a: typeof did, b: typeof did, by: number) => a.map((x, i) => x + by * b[i]!) as typeof did
const named = (x: Me): Me => (x.id === '' ? { ...x, id: Math.random().toString(36).slice(2, 10) } : x)

/** One look: count hours, take the numbers in, close the window that ended. */
async function look($: EngineInterface, limits: readonly Limit[], fresh: boolean, moved: boolean): Promise<void> {
  if (off) return
  const now = await minutes($)
  const seen = { five: reading(limits, 'five_hour', now), week: reading(limits, 'seven_day', now), fresh, moved }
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
    if (win !== undefined) {
      const mode = paused(how, now) ? MIXED : MODES.indexOf(how.mode)
      const v = judge(win, await load($, 'cal', isCal), undefined, now, all.n, set)
      const capped = v.know && v.can === set.agents && all.n >= set.agents && old?.r === win.r
      win = {
        ...win, mode: win.mode < 0 || win.mode === mode ? mode : MIXED,
        cap: win.cap + (capped ? Math.min(SILENT, win.t - old.t) : 0),
        did: plus(win.did, mark, 1),
      }
    }
    const done =
      win === undefined
        ? (await $.store.delete('win', { ifVersion: kept.version })).isDeleted
        : (await $.store.set('win', win, { ifVersion: kept.version })).isSet
    if (!done) continue
    if (win !== undefined) did = plus(did, mark, -1)
    await weekFull($, now)
    if (how.mode === 'auto' && !paused(how, now) && win !== undefined && ours(win, weekly, now) && win.p >= ALMOST && win.p < 100 && warned !== win.r && (await read($, me)).busy) {
      warned = win.r
      void $.prompt.submit({ text: almost(win.p, win.r - now), wait: false }).catch(() => undefined)
    }
    break
  }
  const own = await mine($)
  await weigh($, now, own.n)
  await show($, how, now, all.n, own)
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
    const log = x === undefined ? (old?.log ?? []) : note(old?.log ?? [], now, x)
    // Nothing is learned while the record says they crawl, down to where that ends.
    return { k: crawling(log, now) ? kinds : late.reduce((k, c) => teach(k, c.kind, c.s, now), kinds), log }
  })
}

/** What stands against the plain advice: a reason to add nobody, or an agent that may be stuck. */
async function doubts($: EngineInterface, mode: Mode, now: number, v: Verdict, n: number, parked: number) {
  const win = await known($, now)
  const price = win === undefined ? null : priceOf(await load($, 'cal', isCal), win)
  // Crawling commands are only named to a person: nothing is held for them until the record has been checked.
  const crawl = mode === 'manual' && crawling((await load($, 'cmd', isLoad))?.log, now)
  const hold = v.know && v.can > n ? holdBack(v.left, n, parked, crawl) : null
  return { win, hold, stuck: hung(still, price?.c ?? null, now) }
}

/** The plan's tasks as its file has them now; undefined when it cannot be read. */
async function readPlan($: EngineInterface, path: string): Promise<ReturnType<typeof tasks> | undefined> {
  // A read that never answers must hold neither the looks nor the command.
  const late = new Promise<undefined>(done => $.clock.after(2_000, () => done(undefined)))
  try {
    const text = await Promise.race([$.fs.read(path), late])
    return text === undefined ? undefined : tasks(text)
  } catch {
    return undefined
  }
}

/** A word when the session stands although the limit has room and the agreed plan has open tasks. It starts
 * nothing: the person is told, and in `auto` Claude inside a turn that runs anyway. */
async function remind($: EngineInterface, how: Cfg, now: number, free: boolean, reset: number): Promise<void> {
  const plan = await read($, agreed)
  if (!free || plan.path === '') {
    idle = 0
    return
  }
  if (idle === 0) idle = now
  if (now - idle < IDLE || (plan.at > 0 && now - plan.at < APART)) return
  const file = await readPlan($, plan.path)
  if (file === undefined) return
  if (file.hash !== plan.hash) {
    // Whether the new list is agreed to is the person's word, not ours.
    if (plan.asked) return
    await update($, agreed, x => ({ ...x, asked: true, at: now }))
    return $.ui.toast(w.planChanged)
  }
  if (file.open === 0) return
  // The same plan, as far done, in the same window: nothing new to say.
  const said = reset > 0 ? `after ${reset} ${file.open}` : `${file.open} ${past}`
  if (said === plan.said) return
  // The word given after the reset, before any reading, was the new window's word, for as many open tasks.
  const first = reset === 0 && plan.said.startsWith('after ') && plan.said.endsWith(` ${file.open}`)
  await update($, agreed, x => ({ ...x, asked: false, said, at: first ? x.at : now }))
  if (first) return
  if (reset > 0) return $.ui.toast(w.planReset(file.open))
  $.ui.toast(w.planWaits(file.open))
  if (how.mode === 'auto' && (await read($, me)).busy) {
    // In the last step of a turn it may begin the next one: `turn.start` tells.
    nudged = nudge(file.open, plan.path)
    void $.prompt.submit({ text: nudged, wait: false }).catch(() => undefined)
  }
}

/** `/rubato plan [<file> | off]`: the person names the plan they agreed to. */
async function name($: EngineInterface, path: string): Promise<string> {
  if (path === 'off') {
    await update($, agreed, () => NONE)
    return w.planOff
  }
  if (path === '') return (await told($)) ?? w.planNone
  // Once and for all: the session may change its directory, and the plan is this file.
  const full = /^([a-z]:)?[\\/]/i.test(path) ? path : `${await $.session.cwd()}/${path}`
  const x = await readPlan($, full)
  if (x === undefined) return w.planUnread
  if (x.items === 0) return w.planEmpty
  // The half hour since the last word is kept.
  await update($, agreed, old => ({ path: full, hash: x.hash, asked: false, said: '', at: old.at }))
  return w.planAgreed(x.open, x.items)
}

/** The plan in one line, if one was named. */
async function told($: EngineInterface): Promise<string | undefined> {
  const plan = await read($, agreed)
  if (plan.path === '') return undefined
  const x = await readPlan($, plan.path)
  return x === undefined ? w.planUnread : x.hash !== plan.hash ? w.planChanged : w.planAgreed(x.open, x.items)
}

/** The line under the prompt, and a word when the advice changes and stays: in `auto` only of a stuck agent. */
async function show($: EngineInterface, how: Cfg, now: number, n: number, own: { n: number; still: number; parked: number }): Promise<void> {
  if (how.mode === 'log') {
    idle = 0
    return $.ui.status(undefined)
  }
  const { parked } = own
  const v = await verdict($, now, n)
  const win = await known($, now)
  still = flat(still, win, n, now)
  const running = win !== undefined && now < win.r
  if (running) past = win.r
  const { hold, stuck } = await doubts($, how.mode, now, v, n, parked)
  const why = hold === null ? '' : reason(hold, parked, w)
  const text = line(v, n, held.length, w)
  const extra = [why, stuck > 0 ? w.hung(span(stuck, w)) : ''].filter(x => x !== '').join(' ')
  $.ui.status(extra === '' ? text : text === undefined ? `Rubato: ${extra}` : `${text}. ${extra}`)
  const kind: Told = stuck > 0 ? 'hung' : (hold ?? advise(v, n))
  if (kind !== last) since = now
  // The same for a minute, and not again within a quarter of an hour: a number between two values does not flicker.
  if ((v.know || kind === 'hung') && now - since >= 1 && kind !== said && now - spoke >= 15) {
    const shown = how.mode === 'manual' || kind === 'hung'
    // What was not shown is not said: a change to `manual` brings it.
    said = shown ? kind : 'fine'
    if (shown) {
      if (kind !== 'fine') spoke = now
      if (v.know && kind === 'more') $.ui.toast(w.more(v.can - n))
      if (v.know && kind === 'fewer') $.ui.toast(w.fewer(n - v.can))
      if (hold !== null && kind === hold) $.ui.toast(why)
      if (kind === 'hung') $.ui.toast(w.hung(span(stuck, w)))
    }
  }
  last = kind
  // Nobody is reminded over a question they have not answered.
  const nobody = own.n === 0 && own.still === 0 && held.length === 0 && !paused(how, now) && !waiting
  const room = v.know && v.can > n && hold === null && stuck === 0
  // Past the reset with no reading of the new window yet, the limit is free unless the week is spent.
  const reset = !running && past > 0 && now >= past && !(await weekFull($, now)) ? past : 0
  await remind($, how, now, nobody && (room || reset > 0), reset)
}

/** Looks run one after another; a failed one is dropped, and the next starts clean. */
function queue($: EngineInterface, limits?: readonly Limit[], moved = false): Promise<unknown> {
  tail = tail
    .then(async () => look($, limits ?? (await $.session.usage()).rateLimits, limits !== undefined, moved))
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

/** Whether the weekly stop is reached. Asked of the engine, not of `win`: between two five-hour windows there is
 * none, and the week goes on. What is recorded does not count: it may be another account's. */
async function weekFull($: EngineInterface, now: number): Promise<boolean> {
  const limits = (await $.session.usage()).rateLimits
  // Limits without a week are an account that has none; no limits at all may only be a gap between two answers.
  if (limits.length > 0) weekly = reading(limits, 'seven_day', 0)
  return weekly !== null && now < weekly.r && weekly.p >= set.week
}

/** Takes a place for one more agent: true when it may start. The ceiling and the weekly stop are the person's own
 * word and need no prices; what fits the five-hour limit counts once it is known. */
function admit($: EngineInterface, now: number): Promise<boolean> {
  // One after another: ten calls in one message would all lose the race for a place, and all start.
  const one = gate.then(() => place($, now))
  gate = one.catch(() => undefined)
  return one
}
async function place($: EngineInterface, now: number): Promise<boolean> {
  if (await weekFull($, now)) return false
  const own = await mine($)
  const { n } = await crew($, now, own)
  const v = await verdict($, now, n)
  const room = Math.min(v.know ? v.can - n : Infinity, set.agents - n - own.still) - starting
  const { id } = await read($, me)
  let full = false
  await swap($, 'slot', isPlaces, old => {
    const next = take(old, id, now, room)
    full = next === undefined
    return next
  })
  return !full
}

/** The agent is counted from here on, so its place goes back. */
async function seat($: EngineInterface): Promise<void> {
  await crew($, await minutes($), await mine($))
  const { id } = await read($, me)
  await swap($, 'slot', isPlaces, old => give(old, id))
}

/** Whether this call waits. */
async function hold($: EngineInterface, e: Record<string, unknown>): Promise<string | false> {
  const now = await minutes($)
  if (free(await settings($), now) || !(await $.agent.limits()).isBackgroundEnabled) return false
  // A `-p` run ends with its turn: what waits there would never start.
  if (headless && (await $.session.surfaces()).length === 0) return false
  // The very same call waits once, and Claude is told so: it must not wait for two reports.
  if (held.some(x => JSON.stringify(x.input) === JSON.stringify(bare(e)))) return TWIN
  // Whoever came first goes first.
  if (held.length === 0 && (await admit($, now))) return false
  const what = String(e.description ?? '')
  const one = { what, t: now, input: bare(e) }
  $.ui.toast(w.held(what))
  poke($)
  // Last: if anything above failed, the agent starts, and must not wait here as well.
  held.push(one)
  did[0] += 1
  await keep($)
  return QUEUED
}

/** Starts a waiting agent as Claude's own call: the same rules and questions of permission apply. */
async function start($: EngineInterface, x: Held): Promise<void> {
  starting += 1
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
  } finally {
    starting -= 1
  }
  did[3] += 1
  $.ui.toast(w.failed(x.what))
}

/** Starts what fits, in order; asks about what waited too long; `all` lets everything go. */
async function pump($: EngineInterface, all = false): Promise<number> {
  let gone = 0
  if (pumping) return gone
  pumping = true
  try {
    if (held.length > 0) {
      const now = await minutes($)
      const late = held.filter(x => now - x.t >= PATIENCE)
      if (late.length > 0) {
        held = held.filter(x => now - x.t < PATIENCE)
        did[3] += late.length
        await ask($, now, tooLong(late))
      }
      const go = all || free(await settings($), now)
      // One at a time: the next look counts it before the next one goes.
      for (let first = true; held.length > 0 && (go || (first && (await admit($, now)))); first = false) {
        const x = held.shift()
        if (x === undefined) break
        gone += 1
        // Not waited for: a question of permission must not stop the looks.
        void start($, x).then(() => tell($)).catch(() => undefined)
      }
      if (gone + late.length > 0) await keep($)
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
  return gone
}

/** Asks Claude whether the tasks are still wanted. A turn for it once a window at most, and none on a spent week:
 * there Claude would only queue them again, hour after hour. Else it is read with the next request. */
async function ask($: EngineInterface, now: number, text: string): Promise<void> {
  const win = await load($, 'win', isWin)
  const spent = await weekFull($, now)
  if (!spent && asked !== (win?.r ?? 0)) {
    asked = win?.r ?? 0
    news.push(text)
  } else await $.session.append({ message: { type: 'user', content: [{ type: 'text', text }] } }).catch(() => undefined)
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
    headless = !e.isInteractive
    await update($, me, named)
    held = [...(await read($, queued))]
    await $.command.register({ name: 'rubato', description: w.about, argumentHint: '[auto|manual|log|plan|pause|run|drop|chart|forget]', immediate: true })
    $.clock.every(HEARTBEAT * 60_000, () => {
      void queue($)
    })
    poke($)
    const lost = await load($, 'lost', isCount)
    if (lost !== undefined) {
      await $.store.delete('lost')
      $.ui.toast(w.lost(lost))
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('session.end', async ($, e, next) => {
    // The conversation that asked for them is gone, and nobody else may read them.
    if (held.length > 0) {
      const gone = held.length
      held = []
      await keep($)
      if (e.reason === 'clear') {
        did[3] += gone
        $.ui.toast(w.lost(gone))
      } else {
        await swap($, 'win', isWin, x => x && { ...x, did: plus(x.did, [0, 0, 0, gone], 1) })
        await swap($, 'lost', isCount, x => (x ?? 0) + gone)
      }
    }
    news = []
    if (e.reason !== 'clear') await $.store.delete(`s:${(await read($, me)).id}`)
    return next(e)
  }).catch(($, e, next) => next(e))

  let seen = 0
  let had: string | undefined
  on('session.measure', async ($, e, next) => {
    // A number said again counts too, but once a minute is enough.
    const now = await minutes($)
    if (e.changed.includes('rateLimits') || now - seen >= 1) {
      seen = now
      if (e.changed.includes('rateLimits')) weekly = reading(e.rateLimits, 'seven_day', 0)
      const told = JSON.stringify(e.rateLimits)
      const moved = e.changed.includes('rateLimits') && had !== undefined && had !== told
      had = told
      void queue($, e.rateLimits, moved)
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('session.state', ($, e, next) => {
    // Nothing runs, so no agent of a workflow does: one that broke off never says so.
    if (e.status === 'idle') flows.clear()
    const now = e.status === 'waiting'
    if (now !== waiting) {
      waiting = now
      poke($)
    }
    return next(e)
  }).catch(($, e, next) => next(e))

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      if (nudged !== '' && e.text.includes(nudged)) {
        nudged = ''
        did[2] += 1
        woke = await minutes($)
      }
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
    // A resumed agent took no place: the one kept is for an agent still on its way.
    if (!off && e.workflow === undefined && e.resume === undefined) void seat($).catch(() => undefined)
    return ran
  }).catch(($, e, next) => next(e))

  on('tool.call', { tool: 'Agent' }, async ($, e, next) => {
    // Only the conversation's own new background agents wait; a plugin's call, Rubato's too, passes.
    const own = e.agentId === undefined && next.origin.plugin === 'engine' && plain(e)
    const why = own ? await hold($, e).catch(() => false as const) : false
    if (why !== false) return { deny: why }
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
        if (!agent && away.size < 100) away.set(id, { t: await minutes($), kind, agent })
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
    if (word === 'plan') return { text: await name($, e.args.trim().slice(word.length).trim()) }
    if (word === 'forget') {
      off = true
      await update($, agreed, () => NONE)
      ran = []
      fresh = 0
      away.clear()
      await tail
      const all = await pump($, true)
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
      await swap($, 'cfg', isCfg, old => ({ mode: old?.mode ?? FIRST, until: now + long }))
      void queue($)
      return { text: w.setPause(span(long, w)) }
    }
    if (word === 'run' || word === 'drop') {
      const i = word === 'run' && more === '' ? 0 : Number(more) - 1
      const x = held[i]
      if (x === undefined) return { text: held.length === 0 ? w.empty : w.help }
      held.splice(i, 1)
      await keep($)
      if (word === 'run') {
        void start($, x).then(() => tell($))
        return { text: w.started(x.what) }
      }
      did[3] += 1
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
    const v = await verdict($, now, all.n)
    const { win, hold, stuck } = await doubts($, how.mode, now, v, all.n, own.parked)
    const hist = await load($, 'hist', isHist)
    const row = hist?.rows.at(-1)
    const planned = how.mode === 'log' ? undefined : await told($)
    return {
      text: status({
        now, mode: how.mode, until: how.until ?? 0, win, spent: await weekFull($, now), hist,
        verdict: v, mine: own.n, total: all.n, top: set.agents, sessions: all.sessions, waiting: held,
        hold: hold === null ? '' : reason(hold, own.parked, w), stuck,
        short: row && shortfall(row, (await load($, 'cmd', isLoad))?.log),
      }, w) + (planned === undefined ? '' : `\n${planned}`),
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
