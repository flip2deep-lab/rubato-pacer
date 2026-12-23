// The journal: plain data in, plain data out, no `$`. Times are minutes since the epoch.

export const WINDOW = 300
export const WEEK = 7 * 24 * 60
export const HEARTBEAT = 5
export const SILENT = 12
export const MAX_POINTS = 120
export const KEEP = 8 * WEEK
export const MAX_WEEKS = 104
/** Two readings of one reset may differ by a little; further apart they are two windows. */
const SAME = 10
/** A fresh reading this far below the highest one is a new allowance, not a late answer. */
const DROP = 5

export type Limit = { kind: string; percentUsed: number; resetsAt?: string }
export type Reading = { r: number; p: number }
export type Mode = 'log' | 'manual' | 'auto'
export const MODES: readonly Mode[] = ['log', 'manual', 'auto']

/** minute, percent used, conversation-hours and agent-hours so far */
export type Point = [number, number, number, number]
export type Win = {
  r: number // when it resets
  t: number // hours are counted up to here
  p: number // the highest percent seen
  at: number // when a reading last came
  m: number // conversations working
  n: number // agents running
  H: number
  A: number
  pts: Point[]
  full: number // when it reached 100 %, or 0
  hour: Point | null // where it stood an hour before the reset
  w: Reading | null // the weekly window
  w0: number // weekly percent at the first reading
  top: number // most agents at once
  ss: number // most sessions at once
}
export const EARLY = 1 // closed before its reset: another account or plan
export const QUIET = 2 // nobody worked in the last hour
export const STALE = 4 // the last reading came over 15 minutes before the reset
/** reset, used, weekly %, weekly points spent, mode, idle minutes, H, A, most agents, most sessions, marks */
export type Row = [number, number, number, number, number, number, number, number, number, number, number]
/** week number, windows, sum of used, sum of idle minutes */
export type Week = [number, number, number, number]
export type Hist = { rows: Row[]; weeks: Week[]; resets: [number, number][] }
export type Beat = { t: number; m: number; n: number }

const num = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x)
const nums = (x: unknown, size: number): boolean => Array.isArray(x) && x.length === size && x.every(num)
const obj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x)
const r2 = (x: number) => Math.round(x * 100) / 100

export function isWin(x: unknown): x is Win {
  return (
    obj(x) &&
    ['r', 't', 'p', 'at', 'm', 'n', 'H', 'A', 'full', 'w0', 'top', 'ss'].every(k => num(x[k])) &&
    Array.isArray(x.pts) && x.pts.every(q => nums(q, 4)) &&
    (x.hour === null || nums(x.hour, 4)) &&
    (x.w === null || (obj(x.w) && num(x.w.r) && num(x.w.p)))
  )
}
export function isHist(x: unknown): x is Hist {
  return (
    obj(x) &&
    Array.isArray(x.rows) && x.rows.every(q => nums(q, 11)) &&
    Array.isArray(x.weeks) && x.weeks.every(q => nums(q, 4)) &&
    Array.isArray(x.resets) && x.resets.every(q => nums(q, 2))
  )
}
export const isBeat = (x: unknown): x is Beat => obj(x) && num(x.t) && num(x.m) && num(x.n)

export function reading(limits: readonly Limit[], kind: string, now: number): Reading | null {
  const one = limits.find(x => x.kind === kind)
  const r = one?.resetsAt === undefined ? NaN : Date.parse(one.resetsAt) / 60_000
  // A session idle since the last window still reports that window.
  return one !== undefined && num(one.percentUsed) && num(r) && r > now ? { r: Math.round(r), p: one.percentUsed } : null
}

/** Counts the hours since the last look, by who was at work then. */
export function advance(win: Win, now: number): Win {
  const end = Math.min(now, win.r)
  if (end <= win.t) return win
  // Work sends a heartbeat; a longer silence is a sleeping computer or a closed session.
  const gap = end - win.t
  const h = (gap > SILENT ? HEARTBEAT : gap) / 60
  const next = { ...win, t: end, H: win.H + win.m * h, A: win.A + win.n * h }
  const mark = win.r - 60
  // Only a look near the mark can say where the window stood an hour before the reset.
  if (win.hour === null && end >= mark && end <= mark + 15) next.hour = [end, win.p, next.H, next.A]
  return next
}

function thin(pts: Point[]): Point[] {
  return pts.length <= MAX_POINTS ? pts : pts.filter((_, i) => i % 2 === 0 || i === pts.length - 1)
}

export type Seen = { five: Reading | null; week: Reading | null; fresh: boolean }
export type Crew = { m: number; n: number; sessions: number }

/** The next state of the window, and the window to close, if one ended. */
export function step(old: Win | undefined, now: number, crew: Crew, seen: Seen): { win?: Win; ended?: { win: Win; early: boolean } } {
  const { five, week, fresh } = seen
  let ended: { win: Win; early: boolean } | undefined
  let win = old === undefined ? undefined : advance(old, now)
  if (win !== undefined) {
    const other = five !== null && Math.abs(five.r - win.r) > SAME
    const fell = five !== null && !other && five.p < win.p - DROP
    if (now >= win.r) ended = { win, early: false }
    else if (fresh && (other || fell)) ended = { win, early: true }
    else if (other) return { win: { ...win, ...crewOf(win, crew) } } // an old number from a session that slept
    if (ended) win = undefined
  }
  if (win === undefined) {
    if (five === null) return { ended }
    win = {
      r: five.r, t: now, p: five.p, at: now, m: 0, n: 0, H: 0, A: 0, pts: [[r2(now), five.p, 0, 0]],
      full: 0, hour: null, w: week, w0: week?.p ?? 0, top: 0, ss: 0,
    }
  }
  win = { ...win, ...crewOf(win, crew) }
  if (five !== null) {
    if (five.p > win.p) win = { ...win, p: five.p, pts: thin([...win.pts, [r2(now), five.p, r2(win.H), r2(win.A)]]) }
    if (fresh) win = { ...win, at: now }
    if (win.p >= 100 && win.full === 0) win = { ...win, full: now }
  }
  if (week !== null) {
    const same = win.w !== null && Math.abs(week.r - win.w.r) <= SAME
    if (!same && (win.w === null || week.r > win.w.r || fresh)) win = { ...win, w: week, w0: week.p }
    else if (same && week.p > win.w!.p) win = { ...win, w: week }
  }
  return { win, ended }
}
const crewOf = (win: Win, crew: Crew) => ({
  m: crew.m, n: crew.n, top: Math.max(win.top, crew.n), ss: Math.max(win.ss, crew.sessions),
})

export function rowOf({ win, early }: { win: Win; early: boolean }, mode: Mode): Row {
  const worked = win.hour === null || win.H + win.A > win.hour[2] + win.hour[3]
  const marks = (early ? EARLY : 0) | (worked ? 0 : QUIET) | (win.r - win.at > 15 && win.full === 0 ? STALE : 0)
  return [
    win.r, win.p, win.w?.p ?? 0, Math.max(0, (win.w?.p ?? 0) - win.w0), MODES.indexOf(mode),
    win.full === 0 ? 0 : Math.round(win.r - win.full), r2(win.H), r2(win.A), win.top, win.ss, marks,
  ]
}

/** Adds a closed window once, whoever comes first, and folds what is over eight weeks old into weeks. */
export function record(hist: Hist | undefined, row: Row, now: number): Hist | undefined {
  const h = hist ?? { rows: [], weeks: [], resets: [] }
  if (h.rows.some(x => x[0] === row[0])) return undefined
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
