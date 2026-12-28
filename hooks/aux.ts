// What is kept of a window beside its row in `hist`, which takes no more numbers: 0.2.0 reads them as models. No `$`.
// Every threshold in this file is chosen by the project.
import { endWith } from './judge'
import type { Verdict } from './judge'
import { EARLY, MODES, SILENT, STALE, num, nums, r2 } from './shape'
import type { Row } from './shape'
import { rung } from './why'

/** reset; forecasts 4, 3, 2 and 1 h before it (-1: none); minutes of demand, of room nobody asked for, of a queue
 * standing with room; highest step; own turns; agents by how they came (see `kindOfSpawn`); why not counted:
 * 1 closed early, 2 not `auto` throughout, 4 watched under 240 min, 8 room over 45 min, 16 last number over 15 min old; the minute it began counting, which tells apart two windows of
 * one reset; percent used as reckoned for the minute it closed, where that is told (the two last are not in what
 * was saved before) */
export type Aux = [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number?, number?]
const MOST = 100
const BYTES = 9000

/** Gathered while the window runs; kept in `win`. `n` and `was` are of the last look, at minute `t`. */
export type Open = {
  t: number; n: number; was: number; ahead: number[]
  demand: number; free: number; stood: number; rung: number; kinds: number[]
}
const DEMAND = 1
const FREE = 2
const STOOD = 4

/** Background, foreground, fork, an agent's own, a workflow's. */
export function kindOfSpawn(e: { workflow?: unknown; parentAgentId?: unknown; fork?: unknown; background?: unknown }): number {
  return e.workflow !== undefined ? 4 : e.parentAgentId !== undefined ? 3 : e.fork === true ? 2 : e.background === false ? 1 : 0
}

export const isOpen = (x: unknown): x is Open => {
  const o = x as Open | undefined
  return !!o && [o.t, o.n, o.was, o.demand, o.free, o.stood, o.rung].every(num) && nums(o.ahead, 4) && nums(o.kinds, 5)
}

/** The minutes since the last look, as things stood then; a sleeping computer's are not counted. The queue stood only
 * if it stands at both ends. */
export function upTo(o: Open, t: number, is = o.was): Open {
  const dt = t - o.t
  if (!(dt > 0)) return o
  const d = dt > SILENT ? 0 : dt
  return {
    ...o, t,
    demand: o.demand + (o.was & DEMAND ? d : 0),
    free: o.free + (o.was & FREE ? d : 0),
    stood: o.stood + (o.was & is & STOOD ? d : 0),
  }
}

export type Seen = {
  n: number // agents at work, all sessions
  queued: number // and waiting
  place: number
  left: number // minutes to the reset
  under: boolean // used is more than 7 points below the goal
  v: Verdict
  kinds: readonly number[] // agents since the last look
}
export function tick(old: unknown, t: number, x: Seen): Open {
  const o: Open = isOpen(old) ? old : { t, n: x.n, was: 0, ahead: [-1, -1, -1, -1], demand: 0, free: 0, stood: 0, rung: 0, kinds: [0, 0, 0, 0, 0] }
  const room = x.place >= 1
  const is = (x.queued > 0 ? DEMAND | (room ? STOOD : 0) : 0) | (room && x.queued === 0 && x.left > 20 && x.under ? FREE : 0)
  // Only a look near the mark can say what was forecast there. A made up price forecasts nothing.
  const known = x.v.know && !x.v.unpriced ? x.v : undefined
  const ahead = o.ahead.map((was, i) => {
    const mark = (4 - i) * 60
    return was < 0 && known && x.left <= mark && x.left > mark - 15 ? Math.round(endWith(known, x.n)) : was
  })
  return {
    ...upTo(o, t, is), t, n: x.n, was: is, ahead,
    rung: Math.max(o.rung, known ? rung(known, x.n) : 0), kinds: o.kinds.map((k, i) => k + (x.kinds[i] ?? 0)),
  }
}

/** The entry of a closed window; `o` is already counted up to its end. */
export function entry(o: Open, row: Row, from: number, fact?: number): Aux {
  const why =
    (row[10] & EARLY ? 1 : 0) | (row[4] === MODES.indexOf('auto') ? 0 : 2) |
    (row[19] < 240 ? 4 : 0) | (o.free > 45 ? 8 : 0) | (row[10] & STALE ? 16 : 0)
  const [a4, a3, a2, a1] = o.ahead as [number, number, number, number]
  const [bg, fg, fork, child, flow] = o.kinds as [number, number, number, number, number]
  const e: Aux = [row[0], a4, a3, a2, a1, Math.round(o.demand), Math.round(o.free), Math.round(o.stood), o.rung, row[17], bg, fg, fork, child, flow, why, r2(from)]
  if (fact !== undefined) e.push(fact)
  return e
}

export const isAux = (x: unknown): x is Aux[] => Array.isArray(x) && x.every(q => nums(q, 16) || nums(q, 17) || nums(q, 18))

/** Adds a window once, whoever comes first; the oldest go when there is no more room. */
export function note(all: Aux[] | undefined, e: Aux): Aux[] | undefined {
  const old = all ?? []
  // A limit may be given anew more than once before one reset; those closed early differ by when they began.
  const twin = (x: Aux) => !(e[15] & 1) || x[16] === undefined || x[16] === e[16]
  if (old.some(x => x[0] === e[0] && (x[15] & 1) === (e[15] & 1) && twin(x))) return undefined
  const next = [...old, e].sort((a, b) => a[0] - b[0]).slice(-MOST)
  while (JSON.stringify(next).length > BYTES) next.shift()
  return next
}
