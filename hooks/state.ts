// What every part shares: the settings, the store, the limits, who is at work and which commands they wait for.
import { atom, read, update } from 'claude-code'
import type { EngineInterface } from 'claude-code'

import type { Held, Me, Plan } from '../types'
import { codeOf, systemOf, tally, versionOf } from './about'
import { SAME, ours, reading } from './journal'
import type { Crew } from './journal'
import { judge } from './judge'
import type { Verdict } from './judge'
import { SPAN, ended, endless, isLoad, isTest, kindOf, life, met, slept, waits, worth } from './load'
import type { Away, Ran, Wait } from './load'
import { tasks } from './plan'
import { AHEAD, FRESH, GONE, HEARTBEAT, MODES, SILENT, TARGET, WEEK, fnv, isBeat, isCal, isHist, isWin } from './shape'
import { LAUNCH, PLACE } from './queue'
import type { Beat, Mode, Reading, Settings, Win } from './shape'
import { heard, load, swap, waited, within, NO_ANSWER } from './store'
import { words } from './words'

const me = atom({ plugin: 'rubaduck', key: 'me' } as const, { id: '', busy: false } as Me, { shape: 'me-1' })
const queued = atom({ plugin: 'rubaduck', key: 'held' } as const, [] as Held[], { shape: 'held-1' })
/** Kept in the session's memory only. */
export const NONE: Plan = { path: '', hash: 0, asked: false, said: '', at: 0 }
/** The queue has met a spent five-hour limit: what is left of it goes one a minute. */
const metSpent = atom({ plugin: 'rubaduck', key: 'slow' } as const, false, { shape: 'slow-1' })
const agreed = atom({ plugin: 'rubaduck', key: 'plan' } as const, NONE, { shape: 'plan-1' })

/** `back`: the mode returned to `log` by itself; the queue goes one a minute, and none before this minute. */
export type Cfg = { mode: Mode; until?: number; back?: number }
export const isCfg = (x: unknown): x is Cfg => typeof x === 'object' && x !== null && MODES.includes((x as Cfg).mode)
/** Looks failed in a row after which Rubaduck holds nobody. */
export const BLIND = 3
export const isCount = (x: unknown): x is number => typeof x === 'number' && x > 0
export const isId = (key: string) => key.startsWith('s:')
export const between = (x: unknown, low: number, high: number, or: number) =>
  typeof x === 'number' && Number.isFinite(x) ? Math.min(high, Math.max(low, x)) : or

/** What more than one part changes; the rest stays in its own file. */
export const S = {
  set: { target: TARGET, agents: 5, week: 98 } as Settings,
  w: words('en'),
  waiting: false,
  off: false,
  headless: false,
  /** Who has drawn the session: the app, a terminal. */
  app: false,
  terminal: false,
  held: [] as Held[],
  slow: false,
  /** `slow` as the state of the session holds it. */
  slowKept: false,
  /** This session's id, for what the store keeps of it when its state takes no word. */
  id: '',
  /** Tasks off the queue that the state may still hold: a reload must not bring them back. */
  taken: [] as string[],
  /** Words for Claude not said yet: ones the news would not take, and ones for `session.append`. */
  unsaid: [] as string[],
  notes: [] as string[],
  /** What has no answer yet, and is not sent again till it has one: words of the news, notes, kinds of letters. */
  flying: [] as string[],
  appending: [] as string[],
  letters: new Set<string>(),
  /** A turn of the news is asked for and not answered. */
  turning: false,
  /** Agents of the queue asked for and not answered yet. */
  starting: 0,
  /** Calls let through and not answered yet, by their minute. */
  asking: [] as { t: number }[],
  did: [0, 0, 0, 0] as [number, number, number, number],
  /** Agents started since the last look, by `kindOfSpawn`. */
  kinds: [0, 0, 0, 0, 0],
  /** Looks failed in a row. */
  bad: 0,
  woke: 0,
  /** The reminder no turn has begun with yet. */
  nudged: '',
  /** The last weekly reading told. */
  weekly: null as ReturnType<typeof reading>,
  /** The last five-hour reading told. */
  five: null as ReturnType<typeof reading>,
  hadFive: false,
  /** The last choice read, for looks that fail. */
  how: null as Cfg | null,
  /** The other local sessions Claude Code listed, when, and for which fresh marks. */
  open: { n: null as number | null, t: -Infinity, marks: '', late: '' },
}
/** Agents of workflows, which `$.agent.list()` leaves out: their models' codes. */
export const flows = new Map<string, number>()
let stamped: number[] | undefined
let sent = { t: 0, m: -1, n: -1, by: '', every: 0 }
// commands
let ran: Ran[] = []
/** By task id. */
const away = new Map<string, Away>()
/** An agent's command left in the background. */
type Mark = { who: string; t: number; test: boolean; kind: number; told: number; stood: boolean }
/** By task id. It holds while the agent stands `waiting`, till its end is told or its time is out. */
const left = new Map<string, Mark>()
let fresh = 0
let noted = 0

// The engine wants an atom read and written in the file that names it, and past an import follows `$` only into a
// declared function.
export async function getMe($: EngineInterface): Promise<Me> {
  return waited($, read($, me))
}
export async function setMe($: EngineInterface, change: (x: Me) => Me): Promise<Me> {
  return waited($, update($, me, change))
}
export async function getPlan($: EngineInterface): Promise<Plan> {
  return waited($, read($, agreed))
}
export async function setPlan($: EngineInterface, change: (x: Plan) => Plan): Promise<void> {
  await waited($, update($, agreed, change))
}
export async function getHeld($: EngineInterface): Promise<Held[]> {
  return [...(await waited($, read($, queued)))]
}
const keyOf = (x: Held) => `${x.t} ${fnv(JSON.stringify(x.input)).toString(36)}`
/** These leave the queue: said before the queue is written, which may fail. */
export function taking(xs: readonly Held[]): void {
  S.taken.push(...xs.map(keyOf))
}
/** Writes the queue down. False: nothing holds what left it, so none of that may start. */
export async function keep($: EngineInterface): Promise<boolean> {
  if (S.held.length === 0) S.slow = false
  let isKept = true
  try {
    await waited($, update($, queued, () => [...S.held]))
    if (S.taken.length > 0) {
      S.taken = []
      // Not waited for: the task already off the queue must start while its place is still kept.
      void waited($, $.store.delete(`off:${S.id}`)).catch(() => undefined)
    }
  } catch {
    // The store remembers then what the state still holds.
    const write = $.store.set(`off:${S.id}`, S.taken)
    isKept = await waited($, write).then(() => true, () => {
      // It may land yet, when its task is back in the queue: what is off by then is written over it.
      void write.then(() => $.store.set(`off:${S.id}`, S.taken)).catch(() => undefined)
      return false
    })
  }
  // Written when it changes: a start must not wait for more writes than it needs.
  const slow = S.slow
  if (slow !== S.slowKept) await waited($, update($, metSpent, () => slow)).then(() => void (S.slowKept = slow), () => undefined)
  return isKept
}
/** The queue of the load before, without what had left it. */
export async function restore($: EngineInterface): Promise<void> {
  S.id = (await setMe($, named)).id
  const off = await waited($, $.store.get(`off:${S.id}`)).then(x => (Array.isArray(x) ? (x as string[]) : []), () => [] as string[])
  S.taken = off
  S.held = (await getHeld($)).filter(x => !off.includes(keyOf(x)))
  S.slow = S.slowKept = await getSlow($)
  if (off.length > 0) await keep($)
}

export async function getSlow($: EngineInterface): Promise<boolean> {
  return waited($, read($, metSpent))
}
export async function minutes($: EngineInterface): Promise<number> {
  const now = await waited($, $.clock.now())
  heard.at = now
  return now / 60_000
}
/** Until somebody chooses, and when the choice is lost: only watch. */
export const FIRST: Mode = 'log'
export async function settings($: EngineInterface): Promise<Cfg> {
  return (S.how = (await load($, 'cfg', isCfg)) ?? { mode: FIRST })
}
export const paused = (how: Cfg, now: number) => (how.until ?? 0) > now
export const free = (how: Cfg, now: number) => S.off || how.mode !== 'auto' || paused(how, now)

export async function mine($: EngineInterface) {
  // Before the list: one that starts between the two is counted twice, and not left out.
  const way = { starting: S.starting, asking: [...S.asking] }
  const list = await waited($, $.agent.list())
  // A parent waiting for its agent does not work: the agent is counted.
  const live = new Set(list.filter(x => ['pending', 'running', 'waiting'].includes(x.status)).map(x => x.parentId))
  const m = (await getMe($)).busy && !S.waiting ? 1 : 0
  const running = list.filter(x => x.status === 'running')
  // A mark goes once the agent is at work again after standing, or has ended.
  for (const [id, mark] of left) {
    const status = list.find(x => x.id === mark.who)?.status
    if (status === 'waiting') mark.stood = true
    else if (mark.stood || (status !== 'pending' && status !== 'running')) left.delete(id)
  }
  const by = tally([
    ...(m ? [[codeOf(await waited($, $.session.model()).catch(() => undefined)), 1, 0] as const] : []),
    ...[...running.map(x => codeOf(x.model)), ...flows.values()].map(code => [code, 0, 1] as const),
  ])
  return {
    m, by, way,
    ids: [...running.map(x => x.id), ...flows.keys()],
    // Not one that waits for an agent of its own: that one is counted.
    marks: [...left.values()].filter(mark => mark.stood && !live.has(mark.who)),
    n: running.length + flows.size,
    // For the ceiling.
    still: list.filter(x => x.status === 'pending' || x.status === 'waiting').length,
    // Waiting for background work or an approval.
    parked: list.filter(x => x.status === 'waiting' && !live.has(x.id)).length,
  }
}

/** All sessions: `n` agents running, `still` live but not running, `here` this session's live ones, `unseen` sessions
 * whose mark is old and `away` the agents they had, `held` those of them whose session Claude Code still lists and
 * whose places are therefore taken, `coming` those the others have asked for and not been answered. `fresh`: the keys
 * of the marks counted as they stand. */
export type All = Crew & { wait: Wait | null; still: number; here: number; unseen: number; away: number; held: number; coming: number; fresh: string[] }

/** The session is over, or goes on under another id. */
export async function unmark($: EngineInterface): Promise<void> {
  sent.t = 0
  await waited($, $.store.delete(`s:${(await getMe($)).id}`))
}

/** How many other local sessions are open, or null when Claude Code cannot tell. A call of the plugin's own: no model
 * turn, and no dialog. */
async function listPeers($: EngineInterface): Promise<number | null> {
  const late = new Promise<undefined>(done => $.clock.after(5_000, () => done(undefined)))
  const ran: any = await Promise.race([waited($, $.tool.call({ tool: 'ListAgents' })), late])
  const out = ran === undefined || ran.deny !== undefined || ran.isError ? undefined : ran.result
  const theirs = (Array.isArray(out?.sections) ? out.sections : []).filter((x: any) => x?.kind === 'sessions' && x.source === 'peers')
  if (theirs.length === 0) return typeof out?.nobodyListed === 'string' ? 0 : null
  // `total` counts the rows a long listing left for its next pages too.
  return theirs.every((x: any) => Number.isInteger(x.total)) ? theirs.reduce((n: number, x: any) => n + x.total, 0) : null
}

/** Asked every few minutes, when a fresh mark comes or goes and when one is found late; between, the last answer. A
 * look waits for the answer only when a mark is no longer fresh or has grown late, to close its session at once; else
 * the answer serves the next minute. */
async function peers($: EngineInterface, now: number, marks: string, late: string): Promise<number | null> {
  const changed = marks !== S.open.marks
  const gone = S.open.marks.split(',').some(x => x !== '' && !marks.split(',').includes(x))
  const grown = late.split(',').some(x => x !== '' && !S.open.late.split(',').includes(x))
  if (changed || grown || now - S.open.t >= HEARTBEAT - 0.1) {
    S.open = { n: S.open.n, t: now, marks, late }
    const asked = listPeers($).catch(() => null).then(n => void (S.open.n = n))
    if (gone || grown) await asked
  }
  return S.open.n
}

/** A mark stamped ahead of the clock: the clock was set back since. */
const ahead = (beat: Beat, now: number) => beat.t - now > AHEAD
/** By key: a mark seen ahead of the clock, its stamp and the minute it was first seen so. */
const seenAhead = new Map<string, { t: number; at: number }>()
/** The minute a mark's age runs from: its stamp, or for one from ahead the minute it was first seen. */
function since(key: string, beat: Beat, now: number): number {
  const first = seenAhead.get(key)
  if (first?.t === beat.t) return first.at
  if (!ahead(beat, now)) return beat.t
  seenAhead.set(key, { t: beat.t, at: now })
  return now
}
/** Past two of its own periods and a minute a mark is late: its session is gone, if Claude Code lists fewer. A mark
 * that does not say its period tells it by what it holds; 0.2.0 marks neither. */
function late(beat: Beat, now: number): boolean {
  const busy = beat.m + beat.n + (beat.still ?? 0) + (beat.q ?? 0) + (beat.c ?? 0) > 0 || !!beat.wait
  const allowed = beat.still === undefined ? SILENT : 2 * (beat.e ?? (busy ? 1 : HEARTBEAT)) + 1
  return ahead(beat, now) || now - beat.t > allowed
}
/** The same for a mark under its key: one from ahead stays late after the clock has caught up with it. */
const isLate = (key: string, beat: Beat, now: number) => ahead(beat, now) || late({ ...beat, t: since(key, beat, now) }, now)

/** Agents asked for and not answered yet. A call let through is one only once its minute's place has lapsed: the
 * places count it until then. */
export const onWay = (now: number, way: Way = S) => way.starting + way.asking.filter(x => now - x.t >= PLACE && now - x.t < LAUNCH).length
type Way = { starting: number; asking: { t: number }[] }

/** Writes this session's mark, when it is due, and counts all of them. */
export async function crew($: EngineInterface, now: number, own: { m: number; n: number; still: number; ids: string[]; marks: Mark[]; by: [number, number, number][]; way: Way }): Promise<All> {
  let { id } = await getMe($)
  if (id === '') id = (await setMe($, named)).id
  const kinds = away.size === 0 && own.marks.length === 0 ? [] : ((await load($, 'cmd', isLoad))?.k ?? [])
  // The conversation and every agent on its own. One that works while its command is in the background does not wait.
  const waitOf = (who: string) => {
    const mine = (x: { who: string; bg?: boolean }) => x.who === who && !(who === '' && own.m > 0 && x.bg)
    return waits(ran.filter(mine), [...away.values()].filter(mine), kinds, now)
  }
  const talk = waitOf('')
  const idle = own.m === 0 && (talk === null || ![...away.values()].some(a => a.who === ''))
  // A minute, as for any command. One wait to an agent, for tests if any of its commands is one.
  const going = own.marks.filter(x => now - x.t >= 1 && now - x.t < life(x.told, x.kind, kinds))
  const marked = [...new Set(going.map(x => x.who))].map(who => (going.some(x => x.who === who && x.test) ? 'tests' as const : 'long' as const))
  const each = [...(idle ? [] : [talk]), ...own.ids.map(waitOf), ...marked]
  // 0: someone here does other things; 1: all of them wait; 2: all for tests.
  const wait = each.length === 0 || each.includes(null) ? 0 : each.every(x => x === 'tests') ? 2 : 1
  const active = own.m + own.n > 0 || away.size > 0 || wait > 0
  const q = S.held.length
  // For the others from the first moment: their places forget it in a minute, a mark does not.
  const coming = own.way.starting + own.way.asking.filter(x => now - x.t < LAUNCH).length
  const by = JSON.stringify([own.by, wait, q, own.still, coming])
  // Every open session marks: each minute with agents or a queue, else every five.
  const every = active || own.still > 0 || q > 0 || S.starting > 0 || S.asking.length > 0 ? 1 : HEARTBEAT
  if (own.m !== sent.m || own.n !== sent.n || by !== sent.by || every !== sent.every || now - sent.t >= every - 0.1) {
    sent = { t: now, m: own.m, n: own.n, by, every }
    await waited($, $.store.set(`s:${id}`, { t: Math.round(now * 10) / 10, m: own.m, n: own.n, still: own.still, by: own.by, wait, e: every, ...(q > 0 && { q }), ...(coming > 0 && { c: coming }) }))
  }
  const reasons = wait > 0 ? [wait] : []
  // Whether nobody anywhere does other things than wait.
  let held = wait > 0 || own.m + own.n === 0
  const all = { m: own.m, n: own.n, q, sessions: 1, still: own.still, here: own.n + own.still, unseen: 0, away: 0, held: 0, coming: 0, fresh: [] as string[] }
  const models = [...own.by]
  const read = async () => {
    const found: [string, Beat | undefined][] = []
    const keys = await waited($, $.store.keys())
    for (const key of keys.filter(isId)) if (key !== `s:${id}`) found.push([key, await load($, key, isBeat)])
    return found
  }
  const before = await read()
  const keys = (those: boolean) => before.flatMap(([key, beat]) => (beat !== undefined && isLate(key, beat, now) === those ? [key] : [])).sort().join()
  const open = await peers($, now, keys(false), keys(true))
  // What the others wrote while the list was asked for counts too.
  const theirs = await read()
  // With no answer from Claude Code a mark holds as long as it always did.
  const isOld = (key: string, beat: Beat) => (open === null ? ahead(beat, now) || now - since(key, beat, now) > SILENT : isLate(key, beat, now))
  const fresh: [string, Beat][] = []
  const old: [string, Beat][] = []
  for (const [key, beat] of theirs) {
    // 0.2.0 marks only while at work: its old mark says nothing. An hour unseen is enough, either way of the clock.
    const stale = beat !== undefined && isOld(key, beat)
    if (beat === undefined || (stale && (beat.still === undefined || Math.abs(now - beat.t) > GONE || now - since(key, beat, now) > GONE))) await waited($, $.store.delete(key))
    else (stale ? old : fresh).push([key, beat])
  }
  // Of the old marks, those beyond what Claude Code lists as open are of closed sessions: the oldest go first.
  const over = open === null ? 0 : Math.max(0, Math.min(old.length, fresh.length + old.length - open))
  old.sort((a, b) => a[1].t - b[1].t)
  for (const [key] of old.splice(0, over)) await waited($, $.store.delete(key))
  // Sessions are those with a fresh mark and the unseen together, whether Claude Code answered or not.
  for (const [, beat] of old) {
    all.sessions += 1
    all.unseen += 1
    // One asked for and not answered when the session fell silent may be at work by now.
    all.away += beat.n + beat.still! + (beat.c ?? 0)
  }
  // With no answer a mark is old only past the time its places were given up before.
  if (open !== null) all.held = all.away
  for (const [key, beat] of fresh) {
    all.fresh.push(key)
    all.m += beat.m
    all.n += beat.n
    all.still += beat.still ?? 0
    if (now - beat.t < FRESH) all.q += beat.q ?? 0
    all.coming += beat.c ?? 0
    all.sessions += 1
    if (beat.wait) reasons.push(beat.wait)
    else if (beat.m + beat.n > 0) held = false
    // An older version says no models.
    models.push(...(Array.isArray(beat.by) ? beat.by : [[0, beat.m, beat.n] as [number, number, number]]))
  }
  // Claude Code's own list counts the sessions, those without a fresh mark, or without the plugin, too.
  if (open !== null) {
    all.unseen = Math.max(0, open - fresh.length)
    all.sessions = Math.max(open, fresh.length) + 1
  }
  const why = !held || reasons.length === 0 ? null : reasons.every(x => x === 2) ? 'tests' : 'long'
  return { ...all, by: tally(models), wait: why }
}

/** A session asleep since a weekly percent fell goes on saying the higher one: the window's own number counts. */
const fallen = (week: Reading, win: Win | undefined): Reading =>
  win?.wfell && win.w && Math.abs(win.w.r - week.r) <= SAME && win.w.p < week.p ? { r: week.r, p: win.w.p } : week

/** Asked of the engine, not of `win`: between windows there is none, and a recorded week may be
  * another account's. */
export async function weekFull($: EngineInterface, now: number): Promise<boolean> {
  const limits = (await waited($, $.session.usage())).rateLimits
  // No limits at all may be a gap between two answers.
  if (limits.length > 0) S.weekly = reading(limits, 'seven_day', 0)
  if (S.weekly !== null && S.weekly.p >= S.set.week) S.weekly = fallen(S.weekly, await load($, 'win', isWin).catch(() => undefined))
  return S.weekly !== null && now < S.weekly.r && S.weekly.p >= S.set.week
}

/** No limits heard yet, and the store holds a week at its stop that has not reset: it may be this account's, so
 * nobody new begins until a reading tells. The reset of that week. */
export async function weekGuess($: EngineInterface, now: number): Promise<number | null> {
  if (S.weekly !== null || (await waited($, $.session.usage())).rateLimits.length > 0) return null
  const w = (await load($, 'win', isWin))?.w
  return w && now < w.r && w.p >= S.set.week ? w.r : null
}

/** The last five-hour numbers known. */
async function lastFive($: EngineInterface, now: number, limits: readonly Parameters<typeof reading>[0][number][]) {
  let five = reading(limits, 'five_hour', now) ?? S.five
  // The window in the store, if it is this account's: for one that runs and nothing heard of, or another session's
  // higher number.
  const kept = await known($, now).catch(() => undefined)
  if (kept !== undefined && now < kept.r && (five === null || now >= five.r || (Math.abs(kept.r - five.r) <= SAME && kept.p > five.p))) five = { r: kept.r, p: kept.p }
  // After a percent fell inside its window, a session may still say the higher one: the window's own number counts.
  const win = await load($, 'win', isWin).catch(() => undefined)
  if (win?.fell && five !== null && Math.abs(win.r - five.r) <= SAME) five = { r: win.r, p: win.p }
  return five
}

/** The reset of a five-hour window used up, or 0: till then the queue goes by nobody's word but `run`. */
export async function spentTill($: EngineInterface, now: number): Promise<number> {
  const five = await lastFive($, now, await waited($, $.session.usage()).then(x => x.rateLimits, () => []))
  return five !== null && now < five.r && five.p >= 100 ? five.r : 0
}

/** For looks that fail: whether the last numbers known still hold the queue. They do with the five hours at the goal
 * or over, or the week at its stop, before the reset of that limit. `week`: the reset of a spent week. */
export async function stopped($: EngineInterface, now: number): Promise<{ week: number | null } | null> {
  const limits = await waited($, $.session.usage()).then(x => x.rateLimits, () => [])
  let week = reading(limits, 'seven_day', now) ?? S.weekly
  const five = await lastFive($, now, limits)
  if (week !== null) week = fallen(week, await load($, 'win', isWin).catch(() => undefined))
  if (week !== null && now < week.r && week.p >= S.set.week) return { week: week.r }
  return five !== null && now < five.r && five.p >= S.set.target ? { week: null } : null
}

/** Whether a five-hour window of this account left a weekly reset behind: it comes again a whole number of weeks
 * apart, give or take a few minutes. */
async function hadFive($: EngineInterface): Promise<boolean> {
  const week = S.weekly
  if (week === null) return false
  const hist = await load($, 'hist', isHist)
  return !!hist?.resets.some(([r]) => {
    const apart = Math.abs(week.r - r) % WEEK
    return Math.min(apart, WEEK - apart) <= SAME
  })
}

/** A week and never five hours, here or in a window of this account: a plan without that limit, so nobody
 * is held. No limits at all: not known yet. A spent week still holds: between two windows it looks the same.
 * Claude Code at times leaves out the five hours a plan has (anthropics/claude-code#115892): with a trace of them
 * the number is only not seen. */
export async function noFive($: EngineInterface, now: number): Promise<boolean> {
  const limits = (await waited($, $.session.usage())).rateLimits
  const week = limits.some(x => x.kind === 'seven_day') && !limits.some(x => x.kind === 'five_hour')
  return week && !S.hadFive && !(await weekFull($, now)) && (await known($, now)) === undefined && !(await hadFive($))
}

/** The window of the five hours, if it is this account's. */
export async function known($: EngineInterface, now: number): Promise<Win | undefined> {
  const win = await load($, 'win', isWin)
  await weekFull($, now)
  if (win === undefined) return undefined
  // A session that has heard no limits yet keeps a window at its limit until the reset. Short of it, nothing tells
  // whether the window is this account's.
  if (win.p >= 100 && now < win.r && S.weekly === null && (await waited($, $.session.usage())).rateLimits.length === 0) return win
  return ours(win, S.weekly, now) ? win : undefined
}

export async function verdict($: EngineInterface, now: number, n: number, win?: Win): Promise<Verdict> {
  return judge(win ?? (await known($, now)), await load($, 'cal', isCal), await load($, 'hist', isHist), now, n, S.set)
}

/** A word to this session's conversation: into the running turn when `busy`, else as a turn of its own. False: it
 * did not enter. */
export function submit($: EngineInterface, text: string, busy: boolean): Promise<boolean> {
  return $.prompt.submit(busy ? { text, wait: false } : { text }).then(x => x?.drop === undefined, () => false)
}

export const plus = (a: typeof S.did, b: typeof S.did, by: number) => a.map((x, i) => x + by * b[i]!) as typeof S.did
export const named = (x: Me): Me => (x.id === '' ? { ...x, id: Math.random().toString(36).slice(2, 10) } : x)

function finished(t: number, a: Away, kind: number): void {
  const s = (t - a.t) * 60
  if (!worth(s) || ran.length >= 500) return
  ran.push({ t, s, kind, test: a.test, who: a.who, bg: a.bg })
  fresh += 1
}

/** Every half hour with commands in it: which kinds have ended. */
export async function remember($: EngineInterface, now: number): Promise<void> {
  if (noted === 0) noted = now
  if ((fresh === 0 && away.size === 0) || now - noted < SPAN) return
  noted = now
  for (const [id, a] of away) if (now - a.t > 360) away.delete(id)
  const late = (fresh === 0 ? [] : ran.slice(-fresh)).filter(x => x.kind !== 0)
  fresh = 0
  ran = ran.filter(x => now - x.t < SPAN)
  if (late.length === 0) return
  await swap($, 'cmd', isLoad, old => ({ k: late.reduce((k, x) => met(k, x.kind, x.s, now), old?.k ?? []), log: [] }))
}

/** Runs a shell command and times it. Its text is not kept. */
export async function timed<R extends object>($: EngineInterface, e: object, run: () => R | Promise<R>): Promise<R> {
  const { command, tool_use_id: key, agentId = '', run_in_background } = e as { command?: unknown; tool_use_id: string; agentId?: string; run_in_background?: unknown }
  if (S.off || typeof command !== 'string' || endless(command)) return run()
  const clock = () => minutes($).catch(() => 0)
  const x: Away = { t: await clock(), kind: kindOf(command) ?? 0, test: isTest(command), bg: run_in_background === true, who: agentId, told: slept(command) }
  if (x.t === 0 || away.size >= 100) return run()
  away.set(key, x)
  try {
    const r = await run()
    const { result: out, deny, isError } = r as { result?: { backgroundTaskId?: unknown; interrupted?: unknown }; deny?: unknown; isError?: unknown }
    const id = out?.backgroundTaskId
    const now = await clock()
    if (typeof id === 'string') {
      if (x.who === '') away.set(id, { ...x, bg: true })
      else left.set(id, { who: x.who, t: x.t, test: x.test, kind: x.kind, told: x.told ?? 0, stood: false })
    } else if (deny === undefined) {
      // Of a failed or broken-off one the kind is not kept.
      finished(now, x, isError || out?.interrupted === true ? 0 : x.kind)
    }
    return r
  } finally {
    away.delete(key)
  }
}

/** A background command came back: `text` is its notification. True if an agent no longer waits for it. */
export async function back($: EngineInterface, text: string): Promise<boolean> {
  const done = away.size + left.size === 0 ? undefined : ended(text)
  if (done !== undefined && left.delete(done.id)) return true
  const a = done === undefined ? undefined : away.get(done.id)
  if (done === undefined || a === undefined) return false
  away.delete(done.id)
  finished(await minutes($), a, done.ok ? a.kind : 0)
  return false
}

export function forgetCommands(): void {
  ran = []
  fresh = 0
  away.clear()
  left.clear()
}

async function readText($: EngineInterface, path: string): Promise<string | undefined> {
  // A read that never answers holds nothing up.
  const late = new Promise<undefined>(done => $.clock.after(2_000, () => done(undefined)))
  return Promise.race([waited($, $.fs.read(path)), late]).catch(() => undefined)
}
export async function readPlan($: EngineInterface, path: string): Promise<ReturnType<typeof tasks> | undefined> {
  const text = await readText($, path)
  return text === undefined ? undefined : tasks(text)
}

/** Versions of Rubaduck and Claude Code, and the system; 0 for what cannot be had. */
export async function stamp($: EngineInterface): Promise<number[]> {
  const none = () => 0
  return (stamped ??= await Promise.all([
    readText($, `${$.plugin.root}/.claude-plugin/plugin.json`).then(x => versionOf(JSON.parse(x!).version)).catch(none),
    waited($, $.session.version()).then(x => versionOf(x.version), none),
    waited($, $.session.info()).then(x => systemOf(x.platform), none),
  ]))
}
