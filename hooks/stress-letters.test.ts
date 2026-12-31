// Letters before the limit (stress-common.ts).
import { describe, test } from 'claude-code/testing'

import { LONG, isFull, many, percent, say, share } from './stress-common'
import { need } from './stress'

describe('stress', () => {
  describe('5: letters before the limit', () => {
    test('nine agents past the queue: a letter 25 minutes before the end', LONG, async () => {
      const ran = await many(isFull ? 6 : 1, { target: 92, top: 5, lag: 5, share: 0.5, outside: 9, count: isFull ? 7 : 1, skip: isFull ? 2 : 1 })
      say('nine agents past the queue', ran)
      const ends = ran.all.filter(x => x.full !== null)
      const early = share(ends, x => x.save !== null && x.full! - x.save >= 25)
      need(ends.length > 0 && early >= 0.9, `${percent(early)} of the windows that filled had a letter 25 min before`, ran.seeds)
    })
    // With nine nearly every window fills, and no letter can be a false one.
    if (isFull) test('six agents past the queue: few letters in windows that did not fill', LONG, async () => {
      const ran = await many(3, { target: 92, top: 5, lag: 5, share: 0.5, outside: 6, count: 7, skip: 2 })
      say('six agents past the queue', ran)
      const written = ran.all.filter(x => x.save !== null || x.stop !== null)
      const wrong = share(written, x => x.used < 95)
      need(written.length > 0 && wrong <= 0.05, `${percent(wrong)} of the windows with a letter ended under 95 %`, ran.seeds)
    })
  })
})
