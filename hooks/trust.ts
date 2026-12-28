// R30-10: whether to offer `auto`, and when to go back to `log`. Every number here is the plan's (5.8).
import type { EngineInterface } from 'claude-code'

import { isAux } from './aux'
import type { Aux } from './aux'
import { MIXED, MODES, isHist, isWin } from './shape'
import type { Hist, Mode, Row } from './shape'
import { load, swap } from './store'

/** Good windows in a row before the offer, and windows of silence after a no. */
const GOOD = 3
/** Points a window has to have spent for its forecasts to say anything; chosen by the project. Replayed over 20
 * recorded windows, a forecast that only repeats the percent of its minute is never offered with it, and is without. */
export const SPENT = 15
const QUIET = 10
/** Points a forecast may be off. */
const OFF = 10
/** Turns of its own and minutes of a queue standing for nothing, in one window. */
const TURNS = 3
const STOOD = 10
/** Bits of an entry's `why` that leave a window neither good nor bad: closed early (another account too), watched
 * too little, an old number. */
const UNCOUNTED = 1 | 4 | 16

/** `since`: the minute `auto` was last turned on; `no`, `back`: of the last refusal and return; `done`: the reset of
 * the window a return answered for; `lost`: tasks of the queue lost and not yet answered for. */
export type Trust = { since: number; no: number; back: number; done: number; lost: number }
const NONE: Trust = { since: 0, no: 0, back: 0, done: 0, lost: 0 }
export const isTrust = (x: unknown): x is Trust =>
  typeof x === 'object' && x !== null && Object.keys(NONE).every(k => typeof (x as never)[k] === 'number')

export type Back = 'full' | 'miss' | 'turns' | 'stood' | 'lost' | 'news'
/** Why the last closed window counts neither way. */
export type Skip = 'back' | 'early' | 'short' | 'stale' | 'blind' | 'little'
/** The window that is running. */
export type Running = { r: number; full: boolean; started: number; turns: number; stood: number }

const rowOf = (hist: Hist, e: Aux): Row | undefined => hist.rows.findLast(x => x[0] === e[0])
/** The percent a window stood at by its close, as reckoned where that was told, else as last read. */
const factOf = (e: Aux, row: Row) => e[17] ?? row[1]
/** What it gained while it was watched. */
const spentOf = (e: Aux, row: Row) => factOf(e, row) - row[14]!
function skip(e: Aux, row: Row, t: Trust): Skip | undefined {
  // The window a return came in is not a good one, whatever its forecasts.
  if (e[0] <= t.back || e[0] === t.done) return 'back'
  if (e[15] & 1) return 'early'
  if (e[15] & 4) return 'short'
  if (e[15] & 16) return 'stale'
  if (e[3] < 0 || e[4] < 0) return 'blind'
  // With little spent there was nothing to foretell.
  return spentOf(e, row) < SPENT ? 'little' : undefined
}
const off = (forecast: number, used: number) => Math.abs(Math.min(100, forecast) - used) > OFF

/** Offer `auto`? `left`: good windows still wanted; `quiet`: windows of silence still to pass after a no; `skip`:
 * why the last closed window was not counted. */
export function offer(hist: Hist, aux: readonly Aux[], t: Trust): { yes: boolean; left: number; quiet: number; skip?: Skip } {
  let good = 0
  let last: Skip | undefined
  for (const e of aux) {
    const row = rowOf(hist, e)
    if (row === undefined) continue
    last = skip(e, row, t)
    if (last === undefined) good = off(e[3], factOf(e, row)) || off(e[4], factOf(e, row)) ? 0 : good + 1
  }
  const quiet = t.no === 0 ? 0 : Math.max(0, QUIET - aux.filter(e => e[0] > t.no).length)
  const left = Math.max(0, GOOD - good)
  return { yes: left === 0 && quiet === 0, left, quiet, ...(last && { skip: last }) }
}

/** Why `auto` should go back to `log`, or null. Only windows that ran in `auto` since it was turned on speak. */
export function reason(hist: Hist, aux: readonly Aux[], running: Running | undefined, t: Trust): Back | null {
  const auto = MODES.indexOf('auto')
  const since = aux.flatMap(e => {
    const row = rowOf(hist, e)
    const ran = row !== undefined && (row[4] === auto || row[4] === MIXED)
    return ran && e[0] > t.since && e[0] !== t.done ? [{ e, row }] : []
  })
  const last = since.at(-1)
  const now = running !== undefined && running.r !== t.done ? running : undefined
  // An answer is for what is new: the running window, or the one that ended last.
  if (now?.full && now.started > 0) return 'full'
  if (last !== undefined && !(last.e[15] & 1) && last.row[1] >= 100 && last.row[16] > 0) return 'full'
  if (t.lost > 0) return 'lost'
  const counted = since.filter(x => !(x.e[15] & UNCOUNTED) && x.e[4] >= 0 && spentOf(x.e, x.row) >= SPENT).slice(-GOOD)
  if (counted.filter(x => off(x.e[4], factOf(x.e, x.row))).length >= 2) return 'miss'
  if ((now?.turns ?? 0) > TURNS || (last?.row[17] ?? 0) > TURNS) return 'turns'
  if ((now?.stood ?? 0) > STOOD || (last?.e[7] ?? 0) > STOOD) return 'stood'
  return null
}

async function change($: EngineInterface, next: (t: Trust) => Trust): Promise<void> {
  await swap($, 'trust', isTrust, t => next(t ?? NONE))
}
/** `auto` was turned on, by the button or by the command: what was before no longer speaks against it. */
export async function accept($: EngineInterface, now: number): Promise<void> {
  await change($, t => ({ ...t, since: now, no: 0, lost: 0 }))
}
/** The offer was refused. */
export async function refuse($: EngineInterface, now: number): Promise<void> {
  await change($, t => ({ ...t, no: now }))
}
/** Tasks of the queue are lost: nobody will run them. A person's own removal is not this. */
export async function lose($: EngineInterface, n: number): Promise<void> {
  await change($, t => ({ ...t, lost: t.lost + n }))
}

/** `auto` was turned back to `log` from outside `trust`, in the window of `r`. */
export async function returned($: EngineInterface, now: number, r: number): Promise<void> {
  await change($, t => ({ ...t, back: now, done: r, lost: 0 }))
}

export type Trusted = {
  /** Set once: turn to `log` and say why; `after`: hold the queue till this minute, else one a minute. */
  back: { why: Back; after: number | null } | null
  offer: boolean
  left: number
  quiet: number
  skip?: Skip
}

/** One look. In `auto` it may send back to `log` (the caller changes the mode); else it may offer `auto`. */
export async function trust($: EngineInterface, now: number, mode: Mode): Promise<Trusted> {
  const hist = (await load($, 'hist', isHist)) ?? { rows: [], weeks: [], resets: [] }
  const aux = (await load($, 'aux', isAux)) ?? []
  const t = (await load($, 'trust', isTrust)) ?? NONE
  const none: Trusted = { back: null, offer: false, left: 0, quiet: 0 }
  if (mode !== 'auto') {
    const o = offer(hist, aux, t)
    return { ...none, offer: o.yes, left: o.left, quiet: o.quiet, ...(o.skip && { skip: o.skip }) }
  }
  // Turned on by a hand this module did not see: count from here.
  if (t.since === 0) {
    await accept($, now)
    return none
  }
  const win = await load($, 'win', isWin)
  const running = win && { r: win.r, full: win.p >= 100, started: win.did[1], turns: win.did[2], stood: win.aux?.stood ?? 0 }
  const why = reason(hist, aux, running, t)
  if (why === null) return none
  // Who loses the race has nothing to say: the one who won did.
  let mine = false
  await swap($, 'trust', isTrust, x => {
    mine = (x ?? NONE).back === t.back
    return mine ? { ...(x ?? NONE), back: now, done: running?.r ?? aux.at(-1)?.[0] ?? 0, lost: 0 } : undefined
  })
  return mine ? { ...none, back: { why, after: why === 'full' && running && now < running.r ? running.r : null } } : none
}
