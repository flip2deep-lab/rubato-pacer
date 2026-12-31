// Calls of the engine that throw or never answer (stress-common.ts). Answers that are only late, or silent for
// half an hour, are in stress-silent.test.ts.
import { describe, test } from 'claude-code/testing'

import { LONG, NAMES, SEED, isFull, later, plugin } from './stress-common'
import { broken, need, reloaded } from './stress'

describe('stress', () => {
  describe('4: failures', () => {
    for (const [often, odds] of [['each time', 1], ['every other time', 0.5]] as const) {
      if (!isFull && odds < 1) continue
      test(`each call of the engine throws ${often}: the agent of Claude's goes or waits, the queue moves within 5 minutes`, LONG, async () => {
        for (const name of NAMES) for (const from of [0, 3]) for (let i = 1; i <= (isFull ? 3 : 1); i++) {
          const x = await broken(plugin, i * SEED, later(), name, 'throw', from, odds, isFull ? 180 : 17)
          const at = `${name} from minute ${from}`
          // These two are asked once a load, by the first world of this file.
          const isOnce = name === 'session.info' || name === 'session.version'
          need(x.met > 0 || from > 0 || odds < 1 || isOnce, `${at}: never called, so nothing was tried`, i * SEED)
          need(x.passed, `${at}: the call was not answered`, i * SEED)
          need(x.moved <= 5, `${at}: the queue moved after ${x.moved.toFixed(1)} min`, i * SEED)
          // The words of t4 and t5 to Claude are the next test.
          const lost = x.lost.filter(id => id !== 't4' && id !== 't5')
          need(lost.length === 0, `${at}: lost ${lost.join(', ')}`, i * SEED)
          // The person sees that a command of theirs failed.
          const failed = x.errors.filter(q => !q.startsWith('command.run'))
          need(failed.length === 0, `${at}: a hook failed: ${failed[0]}`, i * SEED)
          need(x.starts <= 1, `${at}: a task ran ${x.starts} times`, i * SEED)
        }
      })
    }
    // Found by these tests, red on 3a60da2 and on the merge 0d896d2: a word that fails once is not said again (command.ts, `drop`;
    // auto.ts, `ask` and `start`).
    test('a task taken off the queue or refused is named to Claude, though the word fails at first', LONG, async () => {
      const wrong: string[] = []
      for (const name of ['session.append', 'prompt.submit', 'state.set']) for (const odds of [1, 0.5]) for (let i = 1; i <= (isFull ? 3 : 1); i++) {
        const x = await broken(plugin, i * SEED, later(), name, 'throw', 3, odds, 90)
        for (const id of x.lost) wrong.push(`${id} ${id === 't5' ? 'dropped' : 'refused'}, ${name} failing ${odds === 1 ? 'each' : 'every other'} time, seed ${i * SEED}`)
      }
      need(wrong.length === 0, `never named to Claude: ${wrong.join('; ')}`, SEED)
    })
    // Found by these tests, red on 3a60da2 and on the merge 0d896d2: `keep` in pump() of auto.ts is not reached, or fails unseen, so
    // the queue kept for a reload still holds what has begun.
    test('a reload after a failure starts nothing a second time', LONG, async () => {
      const wrong: string[] = []
      for (const name of ['agent.list', 'clock.now', 'state.get', 'state.set', 'store.get', 'store.set', 'store.keys']) {
        const { twice, leaks } = await reloaded(plugin, SEED, later(), name)
        if (twice.length > 0) wrong.push(`${name}: ${twice.join(', ')}`)
        if (leaks.length > 0) wrong.push(`${name}: a prompt in the store under ${leaks.join(', ')}`)
      }
      need(wrong.length === 0, `ran twice, or a prompt on disk, after a call failed for 30 minutes and the plugin was reloaded: ${wrong.join('; ')}`, SEED)
    })
  })

  test('a task taken off the queue or refused is named to Claude, though the word gets no answer', LONG, async () => {
    const wrong: string[] = []
    for (const name of ['session.append', 'prompt.submit', 'state.set', 'state.get', 'store.get']) {
      // A word for Claude is not sent again while the engine has not answered: here it answers when it is well.
      const isWord = name === 'session.append' || name === 'prompt.submit'
      const x = await broken(plugin, SEED, later(), name, isWord ? 'late' : 'hang', 3, 1, 90)
      for (const id of x.lost) wrong.push(`${id} ${id === 't5' ? 'dropped' : 'refused'}, ${name} silent`)
      if (x.starts > 1) wrong.push(`${name}: a task ran ${x.starts} times`)
    }
    need(wrong.length === 0, `never named to Claude: ${wrong.join('; ')}`, SEED)
  })

  // Last: what never answers leaves the queue of this copy waiting for good.
  test('each call of the engine never answers: a new agent of Claude\'s goes or waits within a minute', LONG, async () => {
    const stuck: string[] = []
    for (const name of NAMES) for (const from of [0, 3]) {
      const x = await broken(plugin, SEED, later(), name, 'hang', from, 1, 17)
      if (!x.passed) stuck.push(`${name} from minute ${from}`)
      need(x.starts <= 1, `${name}: a task ran ${x.starts} times`, SEED)
    }
    need(stuck.length === 0, `a call of Agent was not answered: ${stuck.join('; ')}`, SEED)
  })
})
