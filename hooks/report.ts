// What the record holds, told in a few lines. No `$` here.
import { nameOf, tally } from './about'
import { prices } from './pace'
import { EARLY, MIXED, MODES, QUIET, STALE, WEEK } from './shape'
import type { Cal, Hist, Mode, Row } from './shape'
import { ending, pct, span } from './text'
import type { Words } from './words'
import { shortfall } from './why'
import type { Short } from './why'

/** Fewer windows than this say nothing on average. */
const FEW = 3
/** A window watched for less, in minutes, or marked, stays out of the averages. */
const WATCHED = 240

const total = (rows: readonly Row[], of: (r: Row) => number) => rows.reduce((s, r) => s + of(r), 0)
const fair = (r: Row) => !(r[10] & (EARLY | QUIET | STALE)) && r[19] >= WATCHED

/** Hours of agents by model; what a row names no model for is not recorded. */
function hours(rows: readonly Row[], w: Words): string {
  const all = rows.flatMap(r => {
    const tail = r.slice(29, r.length - ((r.length - 29) % 3))
    const named = tail.flatMap((code, i) => (i % 3 === 0 ? [[code, 0, tail[i + 2]!] as const] : []))
    return [...named, [0, 0, Math.max(0, r[7] - named.reduce((s, q) => s + q[2], 0))] as const]
  })
  return tally(all)
    .filter(q => q[2] >= 0.5)
    .sort((a, b) => b[2] - a[2])
    .map(q => `${nameOf(q[0]) || (q[0] === 0 ? w.unrecorded : w.other)} ${Math.round(q[2])}`)
    .join(', ')
}

function ofMode(mode: number, all: readonly Row[], w: Words): string[] {
  const rows = all.filter(fair)
  const enough = rows.length >= FEW
  const lines = [w.windows(mode === MIXED ? w.mixed : MODES[mode]!, rows.length) + (enough ? '' : w.few)]
  if (enough) {
    const out = rows.filter(r => r[5] > 0 || r[1] >= 100)
    const short = rows.filter(r => r[11] > 0 && r[11] - r[1] > 5)
    lines.push(w.stats(pct(total(rows, r => r[1]) / rows.length), out.length, span(total(out, r => r[5]), w), short.length))
    const told = rows.filter(r => r[13] >= 1)
    if (told.length > 0) lines.push(w.error((total(told, r => Math.abs(r[12])) / told.length).toFixed(1), told.length))
  }
  // Counts of what was done, not averages: every window of the mode.
  if (mode === MODES.indexOf('auto')) {
    lines.push(w.queues(total(all, r => r[15]), total(all, r => r[16]), total(all, r => r[18]), total(all, r => r[17])))
  }
  const by = hours(rows, w)
  return by === '' ? lines : [...lines, w.hours(by)]
}

function missed(s: Short, w: Words): string {
  const seen = [
    s.watched < WATCHED ? w.sWatched(s.watched) : '',
    s.cap > 0 ? w.sCap(span(s.cap, w)) : '',
    s.quiet ? w.sQuiet : '',
    w.sAgents(s.agents, s.top),
  ]
  return w.short(s.short, seen.filter(x => x !== '').join('; '))
}

/** Both prices, where they are learnt, and what is advised now with its reason. */
function today(cal: Cal | undefined, advice: readonly string[], w: Words): string[] {
  if (cal === undefined) return [...advice]
  const { b, c } = prices(cal)
  return [w.prices(b.toFixed(1), c.toFixed(1)), ...advice]
}

export function report(hist: Hist | undefined, mode: Mode, w: Words, cal?: Cal, advice: readonly string[] = []): string {
  const rows = hist?.rows ?? []
  const old = hist?.weeks ?? []
  const folded = old.reduce((s, x) => s + x[1], 0)
  if (rows.length + folded === 0) return [w.none, ...today(cal, advice, w)].join('\n')
  const weeks = new Set([...rows.map(r => Math.floor(r[0] / WEEK)), ...old.map(x => x[0])])
  const lines = [w.rows(rows.length + folded, weeks.size)]
  if (folded > 0) {
    const sum = (i: 2 | 3) => old.reduce((s, x) => s + x[i], 0)
    lines.push(w.folded(folded, pct(sum(2) / folded), span(sum(3), w)))
  }
  for (const m of [0, 1, 2, MIXED]) {
    const of = rows.filter(r => r[4] === m)
    if (of.length > 0) lines.push(...ofMode(m, of, w))
  }
  const apart = rows.length - rows.filter(fair).length
  if (apart > 0) lines.push(w.apart(apart))
  const latest = rows.slice(-8)
  if (latest.length > 0) {
    lines.push(w.latest, latest.map(r => ending(r, w)).join(', '))
    if (latest.some(r => r[10] & (EARLY | QUIET | STALE))) lines.push(w.star)
    const short = mode === 'log' ? undefined : shortfall(latest.at(-1)!)
    if (short !== undefined) lines.push(missed(short, w))
  }
  const held = total(rows, r => (r.length > 29 && (r.length - 29) % 3 === 1 ? r.at(-1)! : 0))
  if (held > 0) lines.push(w.waited(span(held, w)))
  lines.push(w.proof, ...today(cal, advice, w))
  return lines.join('\n')
}
