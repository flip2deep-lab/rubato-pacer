import { describe, expect, test } from 'claude-code/testing'
import { report } from './report'
import { EARLY, WEEK } from './shape'
import type { Hist, Row } from './shape'
import { words } from './words'

const T = 3000 * WEEK
type More = { mode?: number; used?: number; idle?: number; marks?: number; goal?: number; off?: number; f?: number; did?: number[]; watched?: number; models?: number[] }
const row = (i: number, x: More = {}): Row => [
  T + i * 300, x.used ?? 80, 30, 4, x.mode ?? 0, x.idle ?? 0, 5, 10, 3, 1, x.marks ?? 0, x.goal ?? 92, x.off ?? 0, x.f ?? 0, 0,
  ...(x.did ?? [0, 0, 0, 0]), x.watched ?? 300, 0, 0,
  2000, 2001355, 4, -1, -1, -1, -1, ...(x.models ?? [10506, 2, 8]),
] as unknown as Row
const hist = (rows: Row[], weeks: Hist['weeks'] = []): Hist => ({ rows, weeks, resets: [] })
const en = words('en')

describe('the report', () => {
  test('nothing recorded yet', () => {
    expect(report(undefined, undefined, 'manual', en)).toBe('No measurements yet.')
    expect(report(hist([]), undefined, 'log', en)).toBe('No measurements yet.')
  })
  test('windows and weeks, the folded ones too', () => {
    const told = report(hist([row(0), row(1)], [[2990, 10, 700, 50], [2991, 4, 300, 10]]), undefined, 'log', en)
    expect(told).toContain('Windows recorded: 16, over 3 weeks')
    expect(told).toContain('14 of them older than 8 weeks, mode not kept: 71% used on average, 1 h 00 min idle')
  })
  test('each mode by itself: used, the limit, short of the goal, the forecast, the models', () => {
    const told = report(hist([
      row(0, { used: 100, idle: 25, off: 4, f: 10 }),
      row(1, { used: 80, off: -2, f: 10, models: [10506, 1, 4, 0, 0, 1] }),
      row(2, { used: 87, models: [20500, 1, 6] }),
      row(3, { mode: 2, used: 90, did: [3, 2, 1, 1] }),
      row(4, { mode: 2, used: 90, did: [1, 1, 0, 0] }),
      row(5, { mode: 3 }),
    ]), undefined, 'auto', en)
    expect(told).toContain('log: 3 windows')
    expect(told).toContain('89% used on average; 1 ran out, 25 min idle; 1 ended over 5 points short of the goal')
    expect(told).toContain('forecast an hour before the reset off by 3.0 points (2 windows)')
    expect(told).toContain('agent-hours: Opus 5.6 12, not recorded 12, Sonnet 5 6')
    expect(told).toContain('auto: 2 windows, too few measurements for averages')
    expect(told).toContain('queued 4, started 3, never started 1, own turns 1')
    expect(told).toContain('mixed: 1 window, too few')
    expect(told.split('\n').at(-1)).toContain('does not show that the mode made the difference')
  })
  test('marked and barely watched windows stay out of the averages, and are counted', () => {
    const told = report(hist([
      row(0), row(1), row(2), row(3, { marks: EARLY, used: 10 }), row(4, { watched: 239, used: 10 }), row(5, { marks: 4, used: 10 }),
    ]), undefined, 'log', en)
    expect(told).toContain('log: 3 windows')
    expect(told).toContain('80% used on average')
    expect(told).toContain('Left out of the averages: 3')
    expect(told).toContain('80%, 80%, 80%, 10%*, 10%, 10%*')
  })
  test('what was missing in the last window is told outside log only', () => {
    const h = hist([row(0, { used: 64 })])
    expect(report(h, undefined, 'manual', en)).toContain('28 points short of its goal')
    expect(report(h, undefined, 'log', en)).not.toContain('short of its goal')
  })
})
