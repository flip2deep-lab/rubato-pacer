// The ceiling, whatever the sessions do, and a place that lapsed while its session slept (stress-common.ts).
import { describe, test } from 'claude-code/testing'

import { LONG, SEED, isFull, later, plugin } from './stress-common'
import { MIN, World, crowd, need, whole } from './stress'
import type { Crowd } from './stress'

describe('stress', () => {
  describe('3: the ceiling, whatever the sessions do', () => {
    const seen = async (work: Omit<Crowd, 'seed'>, runs = 1) => {
      for (let i = 1; i <= (isFull ? 4 * runs : runs); i++) {
        const x = await crowd([plugin], { top: 5, ...work, seed: i * SEED, start: later() })
        whole(x, i * SEED)
        // Events or no events, a place is taken within two minutes (R30-11). The neighbours wait for places too.
        need(x.stood <= 2, `a task waited ${x.stood.toFixed(1)} min beside a free place`, i * SEED)
      }
    }
    test('200 agents in one message', LONG, () => seen({ hours: isFull ? 7 : 1, first: 200, keep: 0 }))
    test('19 other sessions on the same store', LONG, () => seen({ hours: isFull ? 6 : 1, others: 19 }))
    // The mark of a session asleep is old, its agents are still at work (М3-С1).
    test('19 other sessions, some asleep for 4 to 30 minutes with agents at work', LONG, () => seen({ hours: isFull ? 6 : 1, others: 19, sleepers: true }))
    test('agents woken by a letter and agents of agents are not held but counted (А-2.8)', LONG, () => seen({ hours: isFull ? 6 : 1, others: 5, past: 0.03 }))
    for (const peers of ['right', 'silent', 'late', 'foreign'] as const) {
      test(`half the ends of agents never told, ListAgents ${peers}`, LONG, () => seen({ hours: isFull ? 6 : 1, others: 5, deaf: 0.5, peers }))
    }
  })

  // СТ-7: the session sleeps right after it has taken a place, and another session's agent takes the room meanwhile.
  test('a session that slept between its place and the start asks for no agent by it: the task stays queued', LONG, async () => {
    for (const isQueued of [false, true]) {
      const at = isQueued ? 'from the queue' : "of Claude's"
      const world = new World({ seed: SEED, start: later(), top: 1, slow: 1, talk: 0.1, each: 0.05, long: () => 20, launch: () => 500 })
      world.write('cfg', { mode: 'auto' })
      const other = world.open(null)
      const s = world.open(plugin)
      const mark = () => world.write('s:other', { t: world.now / MIN, m: 0, n: other.agents.length, still: 0, by: [], wait: 0, e: 1 })
      const busy = () => void other.launch({ description: 'theirs', prompt: 'p' }, 'letter').then(mark)
      mark()
      world.every(MIN / 2, mark, other)
      void s.start()
      world.every(MIN, () => void s.measure(), s)
      if (isQueued) busy()
      await world.run(1_000)
      void s.measure()
      await world.run(MIN)
      let isAsleep = false
      const write = world.write.bind(world)
      world.write = (key, value, only) => {
        const isSet = write(key, value, only)
        if (!isAsleep && isSet && key === 'slot' && (value as unknown[]).length > 0) {
          isAsleep = true
          s.wakes = world.now + 4 * MIN
          world.after(MIN, busy, other)
        }
        return isSet
      }
      void s.call('t1')
      await world.run(MIN)
      if (isQueued) other.over(other.agents[0]!)
      await world.run(7 * MIN)
      need(isAsleep, `${at}: no place was taken, so nothing was tried`, SEED)
      need(world.task('t1').starts === 0 && s.held().includes('t1'), `${at}: began ${world.task('t1').starts} times by a place lapsed, queued ${s.held().join()}`, SEED)
      await world.run(30 * MIN)
      need(world.task('t1').starts === 1 && s.held().length === 0, `${at}: began ${world.task('t1').starts} times once there was room`, SEED)
      need(world.over.length === 0, `${at}: beyond the ceiling`, SEED)
      await world.finish()
    }
  })
})
