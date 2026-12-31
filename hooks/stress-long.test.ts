// Long runs: the week, and commands in the midst of a queue (stress-common.ts). The month is in a file of its own.
import { describe, test } from 'claude-code/testing'

import { LONG, SEED, isFull, later, plugin } from './stress-common'
import { Dice, commands, need, week, whole } from './stress'

describe('stress', () => {
  describe('6: long runs', () => {
    test('the week goes to its stop and begins anew', LONG, async () => {
      for (const [i, left] of (isFull ? [30, 72, 120] : [8]).entries()) {
        const seed = (i + 1) * SEED
        const x = await week(plugin, seed, later(), left, isFull ? 85 : 95)
        need(x.reached < left, 'the week never came to its stop', seed)
        need(x.spentStarts === 0, `${x.spentStarts} agents began at the weekly stop`, seed)
        need(x.letters === 1, `${x.letters} letters to save the week's work`, seed)
        need(x.after > 0, 'nothing began after the weekly reset', seed)
        whole(x, seed)
      }
    })
  })

  test('commands in the midst of a queue: every task runs once or is named to Claude', LONG, async () => {
    const words = ['pause 30', 'pause', 'run', 'run 2', 'drop 1', 'drop 3', 'manual', 'log', 'auto']
    let met = 0
    for (let i = 1; i <= (isFull ? 24 : 2); i++) {
      const seed = i * SEED
      const dice = new Dice(seed)
      // Every word, each time in another order. `forget` silences the session for good: in one run of two, somewhere.
      const typed = words.map(word => [dice.next(), word] as const).sort((a, b) => a[0] - b[0]).map(q => q[1])
      if (i % 2 === 0) typed.splice(Math.floor(dice.next() * 10), 0, 'forget')
      const x = await commands(plugin, seed, later(), typed)
      met += x.met
      need(x.waits === 0, `${x.waits} still wait after 8 hours: ${x.typed.join('; ')}`, seed)
      need(x.twice.length === 0, `ran twice ${x.twice.join(', ')}: ${x.typed.join('; ')}`, seed)
      need(x.lost.length === 0, `lost ${x.lost.join(', ')}: ${x.typed.join('; ')}`, seed)
      need(x.errors.length === 0, `a hook failed: ${x.errors[0]}`, seed)
    }
    need(met >= 4, `run and drop met a task only ${met} times`, SEED)
  })
})
