import { EARLY, QUIET, STALE } from './shape'
import type { Mode, Row, Win } from './shape'
import type { Verdict } from './judge'
import type { Wait } from './load'
import { held } from './words'
import type { Words } from './words'
import type { Counsel } from './why'

export const pct = (x: number) => `${Math.round(x)}%`
export function span(min: number, w: Words): string {
  const all = Math.max(0, Math.round(min))
  return all < 60 ? `${all} ${w.min}` : `${Math.floor(all / 60)} ${w.h} ${String(all % 60).padStart(2, '0')} ${w.min}`
}

/** What an advice was made from: `parked` waiting, `used` null while no window is known,
 * `week` when the week is at its stop, `left` in minutes. */
export type Why = {
  c: Counsel
  v: Verdict
  parked: number
  top: number
  wait: Wait | null
  /** The places a silent session holds, when for them no agent fits. */
  kept?: { unseen: number; places: number } | null
  goal: number
  used: number | null
  week: { p: number; left: number } | null
}

function because(y: Why, w: Words): string {
  const { c, v } = y
  if (c.act === 'none') return { nothing: w.noData, learning: w.learns, old: w.stale }[c.by]
  if (c.by === 'week') return y.week === null ? w.spent : w.weekOut(pct(y.week.p), span(y.week.left, w))
  if (c.by === 'talk') return w.talkAlone(pct(y.goal))
  if (c.by === 'top') return w.ceiling(y.top, v.know && Number.isFinite(v.fits) ? v.fits : y.top)
  if (c.by !== 'goal') return held(c.by, y.parked, w)
  if (!v.know || v.used >= y.goal) return w.reached(pct(v.know ? v.used : (y.used ?? y.goal)), pct(y.goal))
  const end = v.end > 100 ? '>100%' : `≈${pct(v.end)}`
  // Below the goal the forecast alone is no reason to add none: it is one more that would not fit.
  const tight = c.act === 'hold' && Math.round(v.end) < Math.round(y.goal)
  return (tight ? w.noRoom : w.ends)(end, pct(y.goal))
}

/** The advice with its reason, and beside it what else holds all the work. */
/** `short` is for the status line. */
export function sentences(y: Why, w: Words, short = false): string[] {
  const { c } = y
  if (y.kept && c.act !== 'fewer') return [w.addNone(w.keptBy(y.kept.unseen, y.kept.places))]
  const why = because(y, w)
  const waits = c.act === 'hold' && (c.by === 'late' || c.by === 'stands' || c.by === 'tests' || c.by === 'long')
  const first =
    c.act === 'none' ? w.noAdvice(why)
    : c.act === 'fewer' ? (short ? w.over(c.count, why) : `${w.fewer(c.count)} (${why})`)
    : c.act === 'more' ? `${w.more(c.count)} (${why})`
    : waits ? why
    : w.addNone(why)
  return y.wait !== null && !(c.act === 'hold' && c.by === y.wait) ? [first, held(y.wait, y.parked, w)] : [first]
}

export type View = {
  now: number
  none: boolean
  mode: Mode
  until: number // minute, or 0
  win: Win | undefined
  spent: boolean
  last: Row | undefined
  verdict: Verdict
  mine: number
  total: number
  top: number
  sessions: number
  unseen: number
  waiting: { what: string; t: number }[]
  why: Why
  ready: boolean // only recording, though the prices are known
  stuck: number // minutes, or 0
}

export function status(v: View, w: Words): string {
  const note = v.mode === 'log' ? w.records : v.until > v.now ? w.paused(span(v.until - v.now, w)) : ''
  const lines = [`Rubaduck: ${v.mode}${note === '' ? '' : ` (${note})`}`]
  const x = v.verdict
  if (v.none) lines.push(w.unused)
  else if (v.win === undefined || v.now >= v.win.r) {
    lines.push(w.nothing)
    if (v.spent && v.mode === 'auto') lines.push(w.spent)
  } else {
    lines.push(w.used(pct(v.win.p), span(v.win.r - v.now, w), aged(v.win, v.now, w)))
    if (v.win.w !== null) lines.push(w.week(pct(v.win.w.p)))
    if (!x.know) lines.push(x.why === 'old' ? w.old : w.learning)
    else {
      if (x.goal > 0 && !x.unpriced) lines.push(x.end > 100 ? w.full(span(x.full * 60, w)) : w.end(pct(x.end), String(Math.round(x.sure)), pct(x.goal)))
      // In `log` no advice names the reason there is no forecast.
      if (x.by === 'week' && (v.mode === 'auto' || (x.unpriced && v.mode === 'log'))) lines.push(w.spent)
      if (x.by === 'talk' && v.mode !== 'log') lines.push(w.talk)
    }
  }
  if (v.ready) lines.push(w.ready)
  lines.push(w.agents(w.crew(v.mine, v.total, v.sessions, v.unseen)))
  if (x.know && v.mode !== 'log') lines.push(w.fit(x.can))
  // With nothing to go by, the lines above have said so.
  if (v.mode !== 'log') {
    if (v.why.c.act !== 'none' || v.why.kept) lines.push(...sentences(v.why, w))
    else if (v.why.wait !== null) lines.push(held(v.why.wait, v.why.parked, w))
  }
  if (v.mode !== 'log' && v.stuck > 0) lines.push(w.hung(span(v.stuck, w)))
  if (!x.know && !v.none && v.mode === 'auto' && v.until <= v.now) lines.push(w.top(v.top))
  if (v.waiting.length > 0) {
    lines.push(w.waits(v.waiting.length))
    lines.push(...v.waiting.map((q, i) => `  ${i + 1}. ${q.what} (${w.since(span(v.now - q.t, w))})`))
  }
  if (v.last !== undefined) lines.push(w.last(ending(v.last, w)))
  if (v.mode === 'auto' && v.win !== undefined) lines.push(w.own(v.win.did[2]))
  return lines.join('\n')
}

/** What a window had used at its reset; a star marks one that says little. */
export const ending = (r: Row, w: Words) =>
  pct(r[1]) + (r[5] > 0 ? ` (${w.idle(span(r[5], w))})` : '') + (r[10] & (EARLY | QUIET | STALE) ? '*' : '')

/** Minutes after which a reading says how old it is. */
const AGE = 5
const aged = (win: Win, now: number, w: Words) => (now - win.at > AGE ? w.ago(span(now - win.at, w)) : '')

/** The status line; the app puts the plugin's name before it. Between windows the count stands alone. */
export function line(x: Verdict, crew: string, queued: number, win: Win | undefined, now: number, w: Words): string {
  const rest = `${crew}${queued > 0 ? ` · ${w.inLine(queued)}` : ''}`
  if (win === undefined || now >= win.r) return rest
  // The percent is Claude Code's, unless work since its reading was added to it.
  // On a spent week with no prices yet the forecast is made up, and so is what would be added to the percent.
  const priced = x.know && !x.unpriced
  const used = !priced || pct(x.used) === pct(win.p) ? pct(win.p) + aged(win, now, w) : `≈${pct(x.used)}`
  const end = priced ? w.ahead(x.end > 100 ? '>100%' : pct(x.end)) : ''
  return `${used}${end} · ${rest}`
}
