// Calls of the engine that stay silent or answer late for half an hour (stress-common.ts).
import { describe, test } from 'claude-code/testing'

import { LONG, NAMES, SEED, later, plugin } from './stress-common'
import { need, silent } from './stress'

describe('stress', () => {
  // СТ-6 of the plan: a look or a start that waits for an answer must not wait for good. `agent.call` may rightly
  // take long, a permission being asked: it is only answered late.
  for (const fault of ['hang', 'late'] as const) {
    test(`each call of the engine ${fault === 'hang' ? 'silent' : 'answering late'} for 30 minutes: the queue goes on within 5, no task twice or lost`, LONG, async () => {
      const wrong: string[] = []
      for (const name of NAMES) for (const isReloaded of [false, true]) {
        if (name === 'agent.call' && fault === 'hang') continue
        const x = await silent(plugin, SEED, later(), name, fault, isReloaded)
        const at = `${name}${isReloaded ? ', reloaded' : ''}`
        if (x.moved > 5) wrong.push(`${at}: moved after ${x.moved.toFixed(1)} min`)
        if (x.twice.length > 0) wrong.push(`${at}: ran twice ${x.twice.join()}`)
        if (x.lost.length > 0) wrong.push(`${at}: lost ${x.lost.join()}`)
        // While looks fail the queue goes one a minute whatever the ceiling, as with calls that throw: the last wait
        // ends within 4 minutes of the engine being well, and the agents begun by then run 3 more. An `auto` that has
        // gone back to `log` by itself holds no ceiling: its queue goes one a minute.
        const over = x.isAuto ? x.over.filter(q => Number(/minute ([\d.]+)/.exec(q)![1]) >= 41) : []
        if (over.length > 0) wrong.push(`${at}: over the ceiling, ${over[0]}`)
      }
      need(wrong.length === 0, wrong.join('; '), SEED)
    })
  }
})
