// R30-15: stress tests of the arithmetic and the queue: windows with noisy numbers (sections 1 and 2 of the plan).
// The world they run in is stress.ts, what the files share is stress-common.ts; every number is made up.
import { describe, test } from 'claude-code/testing'

import { LONG, SEED, isFull, later, many, percent, plugin, say, share } from './stress-common'
import { broken, crowd, need, whole } from './stress'
import type { Work } from './stress'

declare const console: { log: (...x: unknown[]) => void }

describe('stress', () => {
  test('a world leaves nothing to the next: the same seed gives the same after others', LONG, async () => {
    const one = async () => JSON.stringify(await crowd([plugin], { seed: 3 * SEED, top: 5, hours: 2, others: 5, start: later() }))
    const first = await one()
    // Cut off in the midst of the most: a slow engine, sessions asleep, calls that fail.
    await crowd([plugin], { seed: SEED, top: 5, hours: 1, others: 5, sleepers: true, slow: 700, start: later() })
    for (const name of ['agent.limits', 'agent.list', 'store.get']) await broken(plugin, SEED, later(), name, 'throw', 0, 1, 17)
    const again = await one()
    need(again === first, `not the same: ${first} and ${again}`, 3 * SEED)
  })

  describe('1 and 2: noisy windows', () => {
    // The last of a case: the least windows in the band, the most share full, runs of ten windows in the full set.
    // The goal of 92 has none: its windows are counted in stress-goal92.test.ts.
    const cases: [string, Omit<Work, 'seed' | 'count'>, [number, number], [number, number, number]?][] = [
      // The plan's norms (90, 70 and 75 % in the band) are judged by 600 windows and more outside the kit: it ends a file
      // after ten minutes, so the full set here has 40 or 50. Its thresholds are counts that code within the norm falls
      // under in at most one run in a hundred.
      ['goal 50, ceiling 5, numbers 5 min old', { target: 50, top: 5, lag: 5 }, [43, 53], [43, 0, 5]],
      ['goal 50, ceiling 5, numbers 10 min old', { target: 50, top: 5, lag: 10 }, [43, 53], [22, 0, 4]],
      ['goal 92, ceiling 7, numbers 5 min old', { target: 92, top: 7, lag: 5 }, [85, 95]],
    ]
    for (const [name, work, [low, high], counted] of cases) {
      // One window says nothing of a share: in the quick set each is held to the limits the plan has for a single one,
      // 38 to 58 for a goal of 50 (section 1), and by the same measure for 92.
      if (!isFull) {
        if (work.lag === 5) test(`${name}: one window`, LONG, async () => {
          const ran = await many(1, { ...work, count: 1, skip: 1 })
          const far = ran.all.filter(x => x.used < low - 5 || x.used > high + 5 || x.full !== null)
          need(far.length === 0, `ended at ${far.map(x => x.used.toFixed(1)).join(' ')}, not in ${low - 5} to ${high + 5}`, ran.seeds)
          whole(ran.outs[0]!, SEED)
        })
        continue
      }
      if (!counted) continue
      const [least, full, runs] = counted
      test(name, LONG, async () => {
        const ran = await many(runs, { ...work, count: 10, skip: 3 })
        say(name, ran)
        const inside = ran.all.filter(x => x.used >= low && x.used <= high).length
        const got = `${inside} of ${ran.all.length} windows ended in ${low} to ${high}`
        console.log(`${name}: ${got}`)
        need(inside >= least, `${got}, not ${least}: ${ran.all.map(x => x.used.toFixed(0)).join(' ')}`, ran.seeds)
        const gone = share(ran.all, x => x.full !== null)
        need(gone <= full, `${percent(gone)} of windows reached 100 %, not ${percent(full)}`, ran.seeds)
        ran.outs.forEach((x, i) => whole(x, ran.seeds[i]!))
      })
    }
  })
})
