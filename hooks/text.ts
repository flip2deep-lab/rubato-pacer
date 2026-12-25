import { EARLY, QUIET, STALE } from './shape'
import type { Mode, Row, Win } from './shape'
import type { Verdict } from './judge'
import { words } from './words'
import type { Words } from './words'

export const pct = (x: number) => `${Math.round(x)}%`
export function span(min: number, w: Words): string {
  const all = Math.max(0, Math.round(min))
  return all < 60 ? `${all} ${w.min}` : `${Math.floor(all / 60)} ${w.h} ${String(all % 60).padStart(2, '0')} ${w.min}`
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
  waiting: { what: string; t: number }[]
  hold: string
  ready: boolean // only recording, though the prices are known
  stuck: number // minutes, or 0
}

export function status(v: View, w: Words): string {
  const note = v.mode === 'log' ? w.records : v.until > v.now ? w.paused(span(v.until - v.now, w)) : ''
  const lines = [`Rubato: ${v.mode}${note === '' ? '' : ` (${note})`}`]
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
      if (x.goal > 0) lines.push(x.end > 100 ? w.full(span(x.full * 60, w)) : w.end(pct(x.end), String(Math.round(x.sure)), pct(x.goal)))
      if (x.by === 'week' && (x.goal > 0 || v.mode === 'auto')) lines.push(x.goal > 0 ? w.low : w.spent)
      if (x.by === 'talk' && v.mode !== 'log') lines.push(w.talk)
    }
  }
  if (v.ready) lines.push(w.ready)
  lines.push(w.agents(v.mine, v.total, v.sessions))
  if (x.know && v.mode !== 'log') lines.push(w.fit(x.can))
  if (v.mode !== 'log' && v.hold !== '') lines.push(v.hold)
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

/** The status line, always English; the app puts the plugin's name before it. */
export function line(x: Verdict, n: number, queued: number, win: Win | undefined, now: number): string | undefined {
  if (win === undefined || now >= win.r) return undefined
  // The percent is Claude Code's, unless work since its reading was added to it.
  const used = !x.know || pct(x.used) === pct(win.p) ? pct(win.p) + aged(win, now, words('en')) : `≈${pct(x.used)}`
  const end = x.know ? ` → ${x.end > 100 ? '>100%' : pct(x.end)} at reset` : ''
  return `${used}${end} · ${n} agent${n === 1 ? '' : 's'}${queued > 0 ? ` · ${queued} queued` : ''}`
}
