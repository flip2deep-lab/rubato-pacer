// The journal: plain data in, plain data out, no `$`.
import {
  EARLY, HEARTBEAT, KEEP, MAX_WEEKS, MODES, QUIET, SILENT, STALE, STRETCH, TARGET, WEEK, WINDOW,
} from './shape'
import type { Cal, Limit, Mode, Hist, Reading, Row, Week, Win } from './shape'
import { ZERO, add, pace, priceOf } from './pace'
import { counted, more, seen as about } from './about'
import type { Mark } from './load'

const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const r2 = (x: number) => Math.round(x * 100) / 100
/** Two readings of one reset may differ by a little; further apart they are two windows. */
const SAME = 10
/** A fresh reading this far below the highest one is a new allowance, not a late answer. */
const DROP = 5

export function reading(limits: readonly Limit[], kind: string, now: number): Reading | null {
  const one = limits.find(x => x.kind === kind)
  const r = one?.resetsAt === undefined ? NaN : Date.parse(one.resetsAt) / 60_000
  // A session idle since the last window still reports that window.
  return one !== undefined && num(one.percentUsed) && num(r) && r > now ? { r: Math.round(r), p: one.percentUsed } : null
}

/** Sessions share the storage and their accounts may differ: without the same week a window is nobody's. */
export function ours(win: Win, week: Reading | null, now: number): boolean {
  if (win.w === null) return week === null
  if (now >= win.w.r) return true
  if (week === null) return false
  // A session that slept over its reset knows when the next one comes.
  const next = week.r + WEEK * Math.max(0, Math.ceil((now - week.r) / WEEK))
  return Math.abs(win.w.r - next) <= SAME
}

/** Counts the hours since the last look, by who was at work then. */
export function advance(win: Win, now: number): Win {
  const end = Math.min(now, win.r)
  if (end <= win.t) return win
  // Work sends a heartbeat; a longer silence is a sleeping computer or a closed session.
  const gap = end - win.t
  const h = (gap > SILENT ? HEARTBEAT : gap) / 60
  const busy = win.m + win.n === 0 ? win.busy : gap > SILENT ? win.t : end
  return { ...win, t: end, H: win.H + win.m * h, A: win.A + win.n * h, busy, x: win.x && counted(win.x, h) }
}

/** `fresh`: from a request just made; `moved`: and not an old number said again. */
export type Seen = { five: Reading | null; week: Reading | null; fresh: boolean; moved?: boolean }
export type Crew = {
  m: number; n: number; sessions: number
  by?: [number, number, number][]
  stamp?: number[]
  plan?: { hash: number; open: number; changed: boolean }
}

/** The next state of the window, and the window to close, if one ended. */
export function step(old: Win | undefined, now: number, crew: Crew, seen: Seen, cal?: Cal): { win?: Win; ended?: { win: Win; early: boolean } } {
  const { five, week, fresh, moved = fresh } = seen
  let ended: { win: Win; early: boolean } | undefined
  let win = old === undefined ? undefined : advance(old, now)
  if (win !== undefined) {
    // Another week while this one runs is another account's, window and all.
    const strange = week !== null && (win.w === null ? five === null : now < win.w.r - SAME && Math.abs(week.r - win.w.r) > SAME)
    const other = strange || (five !== null && Math.abs(five.r - win.r) > SAME)
    const fell = five !== null && !other && five.p < win.p - DROP
    // The next window may be told of a moment before this one's rounded reset: it began no sooner than this one ended.
    const next = !strange && five !== null && five.r - WINDOW >= win.r - SAME
    // Two sessions, answers crossed: the window told of was over when this one began.
    const past = !strange && five !== null && five.r <= win.r - WINDOW + SAME
    if (now >= win.r) ended = { win, early: false }
    else if (moved && five !== null && !past && (other || fell)) ended = { win, early: !next }
    else if (other) return { win: { ...win, ...crewOf(win, crew) } } // an old number from a session that slept, or not this account
    if (ended) win = undefined
  }
  if (win === undefined) {
    if (five === null) return { ended }
    win = {
      r: five.r, from: now, p0: five.p, t: now, p: five.p, at: now, m: 0, n: 0, H: 0, A: 0, Ha: 0, Aa: 0,
      seg: [now, five.p, 0, 0], s: ZERO, alone: [0, 0], goal: -1,
      full: 0, hour: null, w: week, ws: 0, top: 0, ss: 0, did: [0, 0, 0, 0],
      busy: 0, mode: -1, cap: 0,
    }
  }
  win = { ...win, ...crewOf(win, crew) }
  if (five !== null && (five.p > win.p || (fresh && five.p === win.p))) win = take(win, five.p, now)
  if (week !== null) {
    const same = win.w !== null && Math.abs(week.r - win.w.r) <= SAME
    if (same && week.p > win.w!.p) win = { ...win, w: week, ws: win.ws + week.p - win.w!.p }
    // A new week, or the first word of one: what this window may take has to be found again.
    else if (!same && (win.w === null || week.r > win.w.r || fresh)) {
      win = { ...win, w: week, ws: win.ws + (win.w === null ? 0 : week.p), goal: -1 }
    }
  }
  if (win.hour === null && win.full === 0 && now >= win.r - 60 && now <= win.r - 45) {
    // Only a look near the mark can say where the window stood an hour before the reset.
    const cost = priceOf(cal, win)
    const x = pace({ ...sight(win), b: cost?.b ?? 0, c: cost?.c ?? 0, m: 0, n: 0, left: 1, goal: 0, top: 0 })
    win = { ...win, hour: [now, x.used, win.H, win.A, x.s * (cost?.b ?? 0), x.s * (cost?.c ?? 0)] }
  }
  return { win, ended }
}
/** What the arithmetic needs to know of a window. */
export const sight = (win: Win) => ({
  used: win.p, p0: win.p0, h: win.Ha, a: win.Aa, dh: win.H - win.Ha, da: win.A - win.Aa,
})

/** The hours up to a reading are paid by it; none past 100 %. */
function take(win: Win, p: number, now: number): Win {
  if (win.full !== 0) return { ...win, at: now }
  const next = { ...win, p, at: now, Ha: win.H, Aa: win.A, full: p >= 100 ? now : 0 }
  const [t0, p0, h0, a0] = win.seg
  if (p >= 100 || now - t0 < STRETCH) return next
  const t = (now - t0) / 60
  const [h, a, d] = [win.H - h0, win.A - a0, p - p0]
  return {
    ...next,
    seg: [now, p, win.H, win.A],
    s: add(win.s, t, h, a, d),
    alone: a === 0 ? [win.alone[0] + t, win.alone[1] + d] : win.alone,
  }
}

const crewOf = (win: Win, crew: Crew) => ({
  m: crew.m, n: crew.n, top: Math.max(win.top, crew.n), ss: Math.max(win.ss, crew.sessions),
  x: crew.by === undefined && win.x === undefined ? undefined : about(win.x, crew),
})

export function rowOf({ win, early }: { win: Win; early: boolean }, mode: Mode, log?: readonly Mark[]): Row {
  const worked = early || win.full !== 0 || win.busy > win.r - 60
  const marks = (early ? EARLY : 0) | (worked ? 0 : QUIET) | (win.r - win.at > 15 && win.full === 0 ? STALE : 0)
  let [off, f] = [0, 0]
  if (win.hour !== null && !early) {
    const [, stood, h, a, b, c] = win.hour
    // By the hours that were worked, so a change of crew is not taken for a wrong price.
    f = Math.max(0, b * (win.Ha - h) + c * (win.Aa - a))
    off = win.p - stood - f
    // At the limit nobody knows by how much it would have gone over.
    if (win.full !== 0 && off < 0) [off, f] = [0, 0]
  }
  return [
    win.r, win.p, win.w?.p ?? 0, win.ws, win.mode < 0 ? MODES.indexOf(mode) : win.mode,
    win.full === 0 ? 0 : Math.round(win.r - win.full), r2(win.H), r2(win.A), win.top, win.ss, marks,
    r2(win.goal < 0 ? TARGET : win.goal), r2(off), r2(f), win.p0, ...win.did,
    Math.round(win.r - win.from), Math.max(0, Math.round(win.r - win.at)), Math.round(win.cap),
    ...more(win, log),
  ]
}

/** Adds a closed window once, whoever comes first, and folds what is over eight weeks old into weeks. */
export function record(hist: Hist | undefined, row: Row, now: number): Hist | undefined {
  const h = hist ?? { rows: [], weeks: [], resets: [] }
  // A limit given anew before its reset leaves two windows with one reset: the first is marked early.
  if (h.rows.some(x => x[0] === row[0] && (x[10] & EARLY) === (row[10] & EARLY))) return undefined
  const all = [...h.rows, row].sort((a, b) => a[0] - b[0])
  const weeks = h.weeks.map(x => [...x] as Week)
  for (const old of all.filter(x => x[0] < now - KEEP)) {
    const k = Math.floor(old[0] / WEEK)
    let to = weeks.find(x => x[0] === k)
    if (to === undefined) weeks.push((to = [k, 0, 0, 0]))
    to[1] += 1
    to[2] = r2(to[2] + old[1])
    to[3] += old[5]
  }
  return { ...h, rows: all.filter(x => x[0] >= now - KEEP), weeks: weeks.sort((a, b) => a[0] - b[0]).slice(-MAX_WEEKS) }
}

/** The weekly percent, kept by its reset: the last value written is what the reset found. */
export function recordWeek(hist: Hist | undefined, w: Reading): Hist | undefined {
  const h = hist ?? { rows: [], weeks: [], resets: [] }
  const held = h.resets.find(x => Math.abs(x[0] - w.r) <= SAME)
  if (held !== undefined && held[1] >= w.p) return undefined
  const rest = h.resets.filter(x => x !== held)
  return { ...h, resets: [...rest, [held?.[0] ?? w.r, w.p] as [number, number]].sort((a, b) => a[0] - b[0]).slice(-MAX_WEEKS) }
}
