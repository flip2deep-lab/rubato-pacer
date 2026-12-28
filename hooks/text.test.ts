import { describe, expect, test } from 'claude-code/testing'

import { sentences } from './text'
import type { Why } from './text'
import { LANGS, words } from './words'

const v = (more: object = {}) => ({ know: true, can: 2, fits: 7, goal: 92, used: 40, talk: 2, each: 5, end: 88, sure: 1, left: 3, full: 9, by: 'goal', ...more }) as Why['v']
const why = (more: object): Why => ({ c: { act: 'hold', by: 'goal' }, v: v(), parked: 2, top: 5, wait: null, goal: 92, used: 40, week: null, ...more }) as Why

const CASES: [string, Why, string[]][] = [
  ['no number', why({ c: { act: 'none', by: 'nothing' }, v: { know: false, why: 'nothing' } }), ['No advice: waiting for a usage reading']],
  ['no prices', why({ c: { act: 'none', by: 'learning' }, v: { know: false, why: 'learning' } }), ['No advice: still learning what work costs here']],
  ['old number', why({ c: { act: 'none', by: 'old' }, v: { know: false, why: 'old' } }), ['No advice: the last reading is over 15 min old']],
  ['goal reached, old number', why({ v: { know: false, why: 'old' }, used: 100 }), ['Add no agents: 100% used, the goal of 92% is reached']],
  ['the forecast', why({ v: v({ end: 93 }) }), ['Add no agents: ≈93% at the reset, goal 92%']],
  ['one more would not fit', why({}), ['Add no agents: ≈88% at the reset, one more would pass the goal of 92%']],
  ['the week', why({ c: { act: 'hold', by: 'week' }, week: { p: 98, left: 3000 } }), ['Add no agents: week 98%, resets in 50 h 00 min']],
  ['the talk', why({ c: { act: 'hold', by: 'talk' } }), ['Add no agents: the conversation alone reaches the goal of 92%']],
  ['the ceiling', why({ c: { act: 'hold', by: 'top' } }), ['Add no agents: the ceiling is 5; the limit would take 7']],
  ['tests', why({ c: { act: 'hold', by: 'tests' }, wait: 'tests' }), ['waiting for tests; more agents won’t help']],
  ['tests beside another reason', why({ wait: 'tests' }), ['Add no agents: ≈88% at the reset, one more would pass the goal of 92%', 'waiting for tests; more agents won’t help']],
  ['late', why({ c: { act: 'hold', by: 'late' } }), [words('en').late]],
  ['fewer', why({ c: { act: 'fewer', count: 2, by: 'goal' }, v: v({ end: 106 }) }), [`${words('en').fewer(2)} (>100% at the reset, goal 92%)`]],
  ['more', why({ c: { act: 'more', count: 1, by: 'goal' }, v: v({ end: 76 }) }), [`${words('en').more(1)} (≈76% at the reset, goal 92%)`]],
]

describe('every advice says why', () => {
  test('the status line is told it short', () => {
    expect(sentences(why({ c: { act: 'fewer', count: 2, by: 'goal' }, v: v({ end: 106 }) }), words('en'), true)).toEqual(['2 too many: >100% at the reset, goal 92%'])
  })
  for (const [name, y, want] of CASES) {
    test(name, () => {
      expect(sentences(y, words('en'))).toEqual(want)
      const told = LANGS.map(l => sentences(y, words(l)).join(' '))
      expect(new Set(told).size).toBe(3)
      expect(told.every(t => t.length > 0 && !t.includes('undefined'))).toBe(true)
    })
  }
})
