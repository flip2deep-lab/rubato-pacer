// The share of windows that end near a goal of 92 %, ceiling 7, numbers 5 min old: the full set only, in a file of
// its own (stress-common.ts).
//
// The plan's norm is 75 % of windows in 85 to 95. Over 2,400 windows the share is 83 %; 120 windows with 90 of them
// as the threshold fail by chance in under one run in a hundred, where 50 failed far more often.
import { describe, test } from 'claude-code/testing'

import { isFull, plugin } from './stress-common'
import { HOUR, need, whole, windows } from './stress'
import type { Outcome } from './stress'

declare const console: { log: (...x: unknown[]) => void }

describe('stress: goal 92, ceiling 7, numbers 5 min old', () => {
  // A file must declare a test: the quick set gets one that says where the share is counted.
  if (!isFull) return test('counted in the full set only', () => {})
  test('at least 90 of 120 windows end in 85 to 95', { timeoutMs: 600_000 }, async () => {
    const seeds = Array.from({ length: 12 }, (_, i) => (i + 1) * 7919)
    const outs: Outcome[] = []
    let start = Date.UTC(2030, 0, 7, 9)
    for (const seed of seeds) {
      // One copy of the plugin serves all worlds: each begins 200 days after the last.
      outs.push(await windows(plugin, { target: 92, top: 7, lag: 5, seed, count: 10, skip: 3, start: (start += 200 * 24 * HOUR) }))
    }
    const all = outs.flatMap(x => x.windows)
    const inside = all.filter(x => x.used >= 85 && x.used <= 95).length
    const full = all.filter(x => x.full !== null).length
    const got = `${inside} of ${all.length} windows ended in 85 to 95, ${full} reached 100 %`
    console.log(got)
    need(inside >= 90, `${got}; not 90: ${all.map(x => x.used.toFixed(0)).join(' ')}`, seeds)
    need(full <= all.length * 0.01, got, seeds)
    outs.forEach((x, i) => whole(x, seeds[i]!))
  })
})
