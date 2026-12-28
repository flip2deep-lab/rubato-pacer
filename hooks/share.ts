// `/rubaduck share`: a short table of numbers a person may attach to a report. Nothing is sent. No `$`.
// A white list: every value is named here and made anew from a number within its bounds; anything else is
// left out. Nothing kept is copied whole, and no time of the epoch comes out.
import { prices } from './pace'
import { EARLY, MIXED, MODES, num, r2 } from './shape'

/** Raised when a column or a line changes what it means. */
const FORMAT = 1
const SHOWN = 40
/** Characters, all of them ASCII; the oldest rows go when the rows are too long. */
const LIMIT = 6000
const SYSTEMS = ['-', 'mac', 'windows', 'linux', 'linux']
const LETTERS = ['O', 'S', 'H', 'F']
const COLUMNS = 'n mode used goal idle week+ f4 f3 f2 f1 miss queued started never turns stood rung why marks watched tests hours'
const LEGEND = [
  'used, goal: % of the 5h limit; week+: points of the weekly limit; idle, stood, watched, tests: minutes',
  'f4..f1: % forecast 4..1 h before the reset; miss: points off the 1 h forecast',
  'hours: model:conversation/agent; O Opus, S Sonnet, H Haiku, F Fable, x other, ? not recorded',
  'why, not counted: 1 early, 2 not auto, 4 watched short, 8 room unused, 16 old; marks: 1 early, 2 quiet, 4 old, 8 fell',
]

export type Shared = {
  hist: unknown; aux: unknown; cal: unknown; mode: unknown
  set: { target?: unknown; agents?: unknown; week?: unknown }
  /** Versions of Rubaduck and Claude Code, and the system, as `stamp` gives them. */
  stamp: readonly unknown[]
}

const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : [])
const obj = (x: unknown) => (typeof x === 'object' && x !== null ? x : {}) as Record<string, unknown>
const within = (x: unknown, low: number, high: number): x is number => num(x) && x >= low && x <= high
const cell = (x: unknown, low: number, high: number) => (within(x, low, high) ? String(r2(x)) : '-')
const whole = (x: unknown, high: number) => Number.isInteger(x) && within(x, 0, high)

/** `2.1.358` from 2001358. */
function version(x: unknown): string {
  if (!whole(x, 99_999_999) || x === 0) return '-'
  const n = x as number
  return `${Math.floor(n / 1e6)}.${Math.floor(n / 1e3) % 1000}.${n % 1000}`
}

/** `O5.6` from 10506: a letter of the four known, or none of the name at all. */
function model(code: unknown): string {
  if (code === 0) return '?'
  const letter = whole(code, 49_999) ? LETTERS[Math.floor((code as number) / 10000) - 1] : undefined
  if (letter === undefined) return 'x'
  const [major, minor] = [Math.floor((code as number) / 100) % 100, (code as number) % 100]
  return letter + (major === 0 ? '' : minor === 0 ? `${major}` : `${major}.${minor}`)
}

/** Hours by model from a row's tail; what no model is named for is not recorded. */
function hours(row: unknown[]): string {
  const sums = new Map<string, [number, number]>()
  const add = (name: string, h: unknown, a: unknown) => {
    const [was, at] = sums.get(name) ?? [0, 0]
    sums.set(name, [was + (within(h, 0, 2000) ? h : 0), at + (within(a, 0, 2000) ? a : 0)])
  }
  let [h, a] = [0, 0]
  for (let i = 29; i + 2 < row.length; i += 3) {
    add(model(row[i]), row[i + 1], row[i + 2])
    h += within(row[i + 1], 0, 2000) ? (row[i + 1] as number) : 0
    a += within(row[i + 2], 0, 2000) ? (row[i + 2] as number) : 0
  }
  add('?', within(row[6], 0, 2000) ? Math.max(0, row[6] - h) : 0, within(row[7], 0, 2000) ? Math.max(0, row[7] - a) : 0)
  const all = [...sums].filter(q => r2(q[1][0]) > 0 || r2(q[1][1]) > 0).map(q => `${q[0]}:${r2(q[1][0])}/${r2(q[1][1])}`)
  return all.join(',') || '-'
}

/** The entry of `aux` kept of this row; of windows closed early under one reset, the one watched as long. */
function beside(row: unknown[], aux: unknown[]): unknown[] {
  const early = (x: unknown) => (num(x) ? x & EARLY : 0)
  const found = aux.map(list).find(e =>
    num(e[0]) && e[0] === row[0] && (num(e[15]) ? e[15] & 1 : 0) === early(row[10]) &&
    (!early(row[10]) || !num(e[16]) || !num(row[19]) || Math.abs(Math.round(e[0] - e[16]) - row[19]) <= 1))
  return found ?? []
}

function line(n: number, row: unknown[], e: unknown[]): string {
  const mode = row[4] === MIXED ? 'mixed' : (MODES[row[4] as number] ?? '-')
  const tail = row.length > 29 && (row.length - 29) % 3 === 1 ? row.at(-1) : undefined
  return [
    n, mode, cell(row[1], 0, 200), cell(row[11], 0, 100), cell(row[5], 0, 600), cell(row[3], 0, 200),
    // -1: nothing was forecast then.
    ...[1, 2, 3, 4].map(i => cell(e[i], 0, 999)),
    within(row[13], 1, 999) ? cell(row[12], -999, 999) : '-',
    ...[15, 16, 18, 17].map(i => cell(row[i], 0, 9999)),
    cell(e[7], 0, 600), cell(e[8], 0, 3), cell(e[15], 0, 31), cell(row[10], 0, 15), cell(row[19], 0, 600),
    cell(tail, 0, 600), hours(row),
  ].join(' ')
}

/** The two prices, only from a record that is numbers all through. */
function price(cal: unknown): [string, string] {
  const { b0, s } = obj(cal)
  if (!num(b0) || !Array.isArray(s) || s.length !== 5 || !s.every(num)) return ['-', '-']
  const p = prices({ r: 0, b0, s: s as [number, number, number, number, number] })
  const told = (x: number) => (within(x, 0, 100) ? x.toFixed(1) : '-')
  return [told(p.b), told(p.c)]
}

export function share(x: Shared): string {
  const rows = list(obj(x.hist).rows).filter(Array.isArray) as unknown[][]
  const folded = list(obj(x.hist).weeks).reduce<number>((s, w) => s + (whole(list(w)[1], 9999) ? (list(w)[1] as number) : 0), 0)
  const aux = list(x.aux)
  const last = rows.slice(-SHOWN).map(row => [row, beside(row, aux)] as const)
  const mode = MODES.find(m => m === x.mode) ?? '-'
  const [b, c] = price(x.cal)
  const text = (from: number) => [
    `rubaduck-share ${FORMAT}`,
    `rubaduck ${version(x.stamp[0])} | claude-code ${version(x.stamp[1])} | os ${SYSTEMS[x.stamp[2] as number] ?? '-'}`,
    `mode ${mode} | target ${cell(x.set.target, 0, 100)} | agents ${cell(x.set.agents, 0, 64)} | week-stop ${cell(x.set.week, 0, 100)}`,
    `price per hour, % of the 5h limit: conversation ${b} | agent ${c}`,
    `windows recorded ${rows.length + folded}, shown ${last.length - from}, oldest first`,
    ...LEGEND,
    COLUMNS,
    ...last.slice(from).map(([row, e], i) => line(i + 1, row, e)),
  ].join('\n')
  let from = 0
  let out = text(from)
  while (out.length > LIMIT && from < last.length) out = text(++from)
  return out
}
