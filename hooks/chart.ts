// What was left at each reset: a drawing for the surfaces that have one, lines of text for the terminal.
import { EARLY, QUIET } from './shape'
import type { Hist, Row } from './shape'

/** Windows drawn: a week round the clock and a little. */
const SHOWN = 40
const WEEKS = 12
const two = (x: number) => String(x).padStart(2, '0')
export function when(min: number): string {
  const d = new Date(min * 60_000)
  return `${two(d.getMonth() + 1)}-${two(d.getDate())} ${two(d.getHours())}:${two(d.getMinutes())}`
}
const left = (used: number) => Math.max(0, Math.round(100 - used))
const quiet = (x: Row) => (x[10] & (EARLY | QUIET)) !== 0
function words(x: Row): string {
  const note =
    x[5] > 0 ? `, ran out ${x[5]} min early` : x[10] & EARLY ? ', closed early' : x[10] & QUIET ? ', nobody at work' : ''
  return `${left(x[1])}% left${note}`
}

/** Colors stand on a light and on a dark background alike, so nothing has to know the theme. */
const STYLE =
  '<style>text{font:11px system-ui,sans-serif;fill:#7a7a7a}.w,.k{fill:#3580dd}.log{fill-opacity:.4}' +
  '.off{fill:none;stroke:#7a7a7a;stroke-opacity:.6}.out{fill:#dc3c3d}.band{fill:#7a7a7a;fill-opacity:.22}' +
  '.line{stroke:#7a7a7a;stroke-opacity:.45}</style>'
const W = 640
const LEFT = 34
const TOP = 12

/** One row of columns on its own scale, from the baseline up. */
function plot(at: number, height: number, slots: number, tall: number, draw: (x: number, y: (v: number) => number, wide: number) => string, name: string): string {
  const y = (v: number) => at + height - (Math.min(v, tall) / tall) * height
  const step = (W - LEFT) / slots
  const wide = Math.min(20, step - 3)
  return (
    `<text x="0" y="${at - 14}">${name}</text>` +
    `<rect class="band" x="${LEFT}" y="${y(10)}" width="${W - LEFT}" height="${y(5) - y(10)}"/>` +
    [0, tall].map(v => `<line class="line" x1="${LEFT}" x2="${W}" y1="${y(v)}" y2="${y(v)}"/><text x="${LEFT - 6}" y="${y(v) + 4}" text-anchor="end">${v}%</text>`).join('') +
    draw(step, y, wide)
  )
}
/** A column with its top corners rounded; at nothing left, none. */
function column(kind: string, x: number, wide: number, top: number, base: number, says: string): string {
  const r = Math.min(3, Math.max(0, base - top))
  const d = `M${x.toFixed(1)} ${base}V${(top + r).toFixed(1)}q0-${r} ${r}-${r}h${(wide - 2 * r).toFixed(1)}q${r} 0 ${r} ${r}V${base}z`
  return `<path class="${kind}" d="${d}"><title>${says}</title></path>`
}
const roof = (all: number[]) => Math.max(20, Math.ceil(Math.max(0, ...all) / 10) * 10)

export function columns(hist: Hist, now: number): string {
  const rows = hist.rows.slice(-SHOWN)
  const weeks = hist.resets.filter(x => x[0] <= now).slice(-WEEKS)
  const H = 110
  const first = TOP + 16
  const second = first + H + 66
  const windows = plot(first, H, Math.max(20, rows.length), roof(rows.filter(x => !quiet(x)).map(x => left(x[1]))), (step, y, wide) =>
    rows.map((x, i) => {
      const from = LEFT + step * i + (step - wide) / 2
      const kind = quiet(x) ? 'w off' : x[4] === 2 ? 'w' : 'w log'
      const says = `${when(x[0])}: ${words(x)}`
      const out = x[5] > 0 ? `<circle class="out" cx="${(from + wide / 2).toFixed(1)}" cy="${y(0) - 5}" r="4"><title>${says}</title></circle>` : ''
      return column(kind, from, wide, y(left(x[1])), y(0), says) + out
    }).join('') +
    (rows.length > 0 ? `<text x="${LEFT}" y="${y(0) + 16}">${when(rows[0]![0])}</text>` : '') +
    (rows.length > 5 ? `<text x="${(LEFT + step * rows.length).toFixed(1)}" y="${y(0) + 16}" text-anchor="end">${when(rows.at(-1)![0])}</text>` : ''),
  'Left at each five-hour reset; the gray band is the goal, 5 to 10%')
  const weekly = weeks.length === 0 ? '' : plot(second, 50, WEEKS, roof(weeks.map(x => left(x[1]))), (step, y, wide) =>
    weeks.map((x, i) => {
      const from = LEFT + step * i + (step - wide) / 2
      const mid = (from + wide / 2).toFixed(1)
      return column('k', from, wide, y(left(x[1])), y(0), `${when(x[0])}: ${left(x[1])}% left`) +
        `<text x="${mid}" y="${y(0) + 16}" text-anchor="middle">${when(x[0]).slice(0, 5)}</text>`
    }).join(''), 'Left at each weekly reset').replace(/<rect class="band"[^>]*>/, '')
  const tall = weeks.length === 0 ? first + H + 24 : second + 50 + 24
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${tall}">${STYLE}${windows}${weekly}</svg>`
}

export function bars(hist: Hist | undefined, wide: number): string[] {
  return (hist?.rows ?? []).slice(-16).map(x => {
    const bar = '█'.repeat(Math.round(left(x[1]) / 10))
    return `${when(x[0])} ${String(left(x[1])).padStart(3)}% ${x[5] > 0 ? words(x).split(', ')[1] : quiet(x) ? '(no work)' : bar}`.slice(0, wide)
  })
}
