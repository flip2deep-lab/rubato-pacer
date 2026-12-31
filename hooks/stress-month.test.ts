// A month of windows: the longest test of the full set, alone in its file (stress-common.ts).
import { describe, test } from 'claude-code/testing'

import { LONG, SEED, isFull, later, plugin } from './stress-common'
import { month, need } from './stress'

declare const console: { log: (...x: unknown[]) => void }

describe('stress', () => {
  describe('6: long runs', () => {
    test('a month of windows: the store stays small and a look short', LONG, async () => {
      const x = await month(plugin, SEED, later(), isFull ? 144 : 1)
      if (isFull) console.log(`a month: ${x.windows.length} windows, ${x.bytes} bytes, ${x.look.toFixed(1)} ms for the looks of a minute`)
      need(x.bytes <= 64 * 1024, `${x.bytes} bytes in the store`, SEED)
      need(x.look <= 50, `the looks of one minute took ${x.look.toFixed(1)} ms`, SEED)
      need(x.twice.length + x.lost.length === 0, `ran twice ${x.twice.join()}, lost ${x.lost.join()}`, SEED)
    })
  })
})
