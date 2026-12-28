import { expect, test } from 'claude-code/testing'

import { isAux, kindOfSpawn, note } from './aux'
import type { Aux } from './aux'

const one = (r: number, early = 0): Aux => [r, 100, 100, 100, 100, 300, 300, 300, 3, 3, 999, 999, 999, 999, 999, 31 - 1 + early]

test('aux keeps at most 100 windows within 9 KB, each once', () => {
  let all: Aux[] | undefined
  for (let i = 0; i < 200; i++) all = note(all, one(29_000_000 + i * 300)) ?? all
  expect(all!.length <= 100).toBe(true)
  expect(JSON.stringify(all).length <= 9000).toBe(true)
  expect(all!.at(-1)![0]).toBe(29_000_000 + 199 * 300)
  expect(note(all, one(29_000_000 + 199 * 300))).toBe(undefined)
  // A window closed early and the one given anew share their reset.
  expect(note(all, one(29_000_000 + 199 * 300, 1)) === undefined).toBe(false)
  expect(isAux(all)).toBe(true)
  expect(isAux([[1, 2]])).toBe(false)
  expect(isAux({})).toBe(false)
})

test('agents are told apart by how they came', () => {
  expect([
    kindOfSpawn({ background: true }), kindOfSpawn({ background: false }), kindOfSpawn({ fork: true, background: true }),
    kindOfSpawn({ parentAgentId: 'p', background: true }), kindOfSpawn({ workflow: {}, parentAgentId: 'p' }),
  ]).toEqual([0, 1, 2, 3, 4])
})
