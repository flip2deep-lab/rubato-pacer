import { EARLY, QUIET } from './journal'
import type { Hist, Mode, Win } from './journal'

const pct = (x: number) => `${Math.round(x)}%`
export function span(min: number): string {
  const all = Math.max(0, Math.round(min))
  return all < 60 ? `${all} min` : `${Math.floor(all / 60)} h ${String(all % 60).padStart(2, '0')} min`
}

export type View = {
  now: number
  mode: Mode
  win: Win | undefined
  hist: Hist | undefined
  mine: number
  total: number
  sessions: number
}

export function status(v: View): string {
  const lines = [`Rubato: ${v.mode}${v.mode === 'log' ? ' (records only)' : ''}`]
  if (v.win === undefined || v.now >= v.win.r) lines.push('No usage reading for the current five-hour window yet.')
  else {
    lines.push(`Five-hour window: ${pct(v.win.p)} used, resets in ${span(v.win.r - v.now)}`)
    if (v.win.w !== null) lines.push(`Week: ${pct(v.win.w.p)} used`)
  }
  lines.push(`Agents running: ${v.mine} here, ${v.total} in ${v.sessions} session${v.sessions === 1 ? '' : 's'} seen`)
  const rows = v.hist?.rows ?? []
  if (rows.length > 0) {
    lines.push(`Windows recorded: ${rows.length}. Used at the reset, latest last:`)
    lines.push(
      rows.slice(-8).map(x => pct(x[1]) + (x[5] > 0 ? ` (idle ${span(x[5])})` : '') + (x[10] & (EARLY | QUIET) ? '*' : '')).join(', '),
    )
    if (rows.slice(-8).some(x => x[10] & (EARLY | QUIET))) lines.push('* closed early, or nobody worked in its last hour')
  }
  return lines.join('\n')
}
