import { EARLY, QUIET, STALE } from './shape'
import type { Hist, Mode, Win } from './shape'
import type { Verdict } from './judge'
import type { Words } from './words'
import type { Short } from './why'

const pct = (x: number) => `${Math.round(x)}%`
export function span(min: number, w: Words): string {
  const all = Math.max(0, Math.round(min))
  return all < 60 ? `${all} ${w.min}` : `${Math.floor(all / 60)} ${w.h} ${String(all % 60).padStart(2, '0')} ${w.min}`
}

export type View = {
  now: number
  mode: Mode
  until: number // paused up to this minute, or 0
  win: Win | undefined
  spent: boolean // the weekly stop is reached
  hist: Hist | undefined
  verdict: Verdict
  mine: number
  total: number
  top: number // the ceiling
  sessions: number
  waiting: { what: string; t: number }[]
  hold: string // why nobody should be added, or nothing
  stuck: number // minutes the percent has stood under agents at work, or 0
  short: Short | undefined // of the last window recorded
}

export function status(v: View, w: Words): string {
  const note = v.mode === 'log' ? w.records : v.until > v.now ? w.paused(span(v.until - v.now, w)) : ''
  const lines = [`Rubato: ${v.mode}${note === '' ? '' : ` (${note})`}`]
  const x = v.verdict
  if (v.win === undefined || v.now >= v.win.r) {
    lines.push(w.nothing)
    if (v.spent && v.mode === 'auto') lines.push(w.spent)
  } else {
    lines.push(w.used(pct(v.win.p), span(v.win.r - v.now, w)))
    if (v.win.w !== null) lines.push(w.week(pct(v.win.w.p)))
    if (!x.know) lines.push(x.why === 'old' ? w.old : w.learning)
    else {
      if (x.goal > 0) lines.push(x.end > 100 ? w.full(span(x.full * 60, w)) : w.end(pct(x.end), String(Math.round(x.sure)), pct(x.goal)))
      if (x.by === 'week' && (x.goal > 0 || v.mode === 'auto')) lines.push(x.goal > 0 ? w.low : w.spent)
      if (x.by === 'talk' && v.mode !== 'log') lines.push(w.talk)
    }
  }
  lines.push(w.agents(v.mine, v.total, v.sessions))
  if (x.know && v.mode !== 'log') lines.push(w.fit(x.can))
  if (v.mode !== 'log' && v.hold !== '') lines.push(v.hold)
  if (v.mode !== 'log' && v.stuck > 0) lines.push(w.hung(span(v.stuck, w)))
  if (!x.know && v.mode === 'auto' && v.until <= v.now) lines.push(w.top(v.top))
  if (v.waiting.length > 0) {
    lines.push(w.waits(v.waiting.length))
    lines.push(...v.waiting.map((q, i) => `  ${i + 1}. ${q.what} (${w.since(span(v.now - q.t, w))})`))
  }
  const rows = v.hist?.rows ?? []
  const last = rows.slice(-8)
  if (rows.length > 0) {
    lines.push(w.rows(rows.length))
    lines.push(last.map(r => pct(r[1]) + (r[5] > 0 ? ` (${w.idle(span(r[5], w))})` : '') + (r[10] & (EARLY | QUIET | STALE) ? '*' : '')).join(', '))
    if (last.some(r => r[10] & (EARLY | QUIET | STALE))) lines.push(w.star)
  }
  if (v.mode !== 'log' && v.short !== undefined) lines.push(shortLine(v.short, w))
  const told = rows.filter(r => r[13] >= 1)
  if (told.length > 0) lines.push(w.error((told.reduce((s, r) => s + Math.abs(r[12]), 0) / told.length).toFixed(1), told.length))
  if (v.mode === 'auto' && v.win !== undefined) lines.push(w.own(v.win.did[2]))
  return lines.join('\n')
}

function shortLine(s: Short, w: Words): string {
  const seen = [
    s.watched < 240 ? w.sWatched(s.watched) : '',
    s.cap > 0 ? w.sCap(span(s.cap, w)) : '',
    s.crawled > 0 ? w.sSlow(s.crawled) : '',
    s.quiet ? w.sQuiet : '',
    w.sAgents(s.agents, s.top),
  ]
  return w.short(s.short, seen.filter(x => x !== '').join('; '))
}

/** The one line under the prompt; none while there is nothing to say. */
export function line(x: Verdict, n: number, waiting: number, w: Words): string | undefined {
  if (!x.know) return undefined
  const end = x.end > 100 ? '>100%' : `${pct(x.end)} ± ${Math.round(x.sure)}`
  return w.line(pct(x.used), end, n, x.can) + (waiting > 0 ? `; ${w.waits(waiting)}` : '')
}
